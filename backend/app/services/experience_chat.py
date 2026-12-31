"""A chat that helps the user work out, in their own words, whether and how their real
experience covers a job's requirements their resume doesn't show evidence for yet.

The assistant never asserts the user has experience they haven't described: every draft
statement it proposes must be grounded in an id from the real not-supported list, the same
discipline every other AI-authored text in this app follows (see prompts/experience_chat.md).
"""

import re

from pydantic import BaseModel

from app.llm.client import LLMTransport, complete_json
from app.schemas.chat import ChatDraft, ChatMessage
from app.schemas.tailoring import Requirement

PROMPT_NAME = "experience_chat"
MAX_STATEMENT_CHARACTERS = 500  # mirrors the limit saving a statement enforces

# Resume bullets never carry a subject pronoun ("Collaborated with...", not "I collaborated
# with..."). The prompt asks the model for this style directly, but models don't always comply,
# so this is enforced mechanically rather than trusted: strip a leading first-person subject,
# then drop the whole draft if a first-person pronoun still appears anywhere in it.
_LEADING_FIRST_PERSON = re.compile(
    r"^(i(?:'ve|'m|'d|\s+have|\s+had|\s+was|\s+am)?|my)\s+",
    re.IGNORECASE,
)
_FIRST_PERSON_WORD = re.compile(r"\b(i|me|my|mine|myself)\b", re.IGNORECASE)


def _resume_bullet_style(text: str) -> str | None:
    """Strips a leading first-person subject; returns None if a pronoun remains anywhere else."""
    cleaned = _LEADING_FIRST_PERSON.sub("", text, count=1)
    if cleaned != text and cleaned:
        cleaned = cleaned[0].upper() + cleaned[1:]
    if _FIRST_PERSON_WORD.search(cleaned):
        return None
    return cleaned


class _Draft(BaseModel):
    requirement_id: str
    text: str


class _ChatOutput(BaseModel):
    reply: str
    drafts: list[_Draft]


def chat_turn(
    messages: list[ChatMessage],
    not_supported: list[Requirement],
    resume_lines: dict[str, str],
    *,
    transport: LLMTransport | None = None,
) -> tuple[str, list[ChatDraft]]:
    """`messages` ends with the user's newest message. Returns the assistant's reply and any
    drafts it proposed, grounded against real requirement ids - nothing else can come back."""
    by_id = {r.id: r.text for r in not_supported}
    variables = {
        "requirements": "\n".join(f"[{rid}] {text}" for rid, text in by_id.items()),
        "resume_lines": "\n".join(f"[{bid}] {text}" for bid, text in resume_lines.items()),
        "history": "\n".join(f"{m.role}: {m.text}" for m in messages[:-1]) or "(nothing yet)",
        "message": messages[-1].text,
    }
    output = complete_json(PROMPT_NAME, variables, _ChatOutput, transport=transport)

    drafts: list[ChatDraft] = []
    for draft in output.drafts:
        if draft.requirement_id not in by_id:
            continue  # not a real requirement id: dropped, not trusted
        text = _resume_bullet_style(draft.text.strip())
        if text:
            text = text[:MAX_STATEMENT_CHARACTERS]
            drafts.append(ChatDraft(requirement_id=draft.requirement_id, requirement_text=by_id[draft.requirement_id], text=text))
    return output.reply.strip(), drafts
