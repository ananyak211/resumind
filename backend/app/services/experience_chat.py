"""A chat that helps the user work out, in their own words, whether and how their real
experience covers a job's requirements their resume doesn't show evidence for yet.

The assistant never asserts the user has experience they haven't described: every draft
statement it proposes must be grounded in an id from the real not-supported list, the same
discipline every other AI-authored text in this app follows (see prompts/experience_chat.md).
"""

from pydantic import BaseModel

from app.llm.client import LLMTransport, complete_json
from app.schemas.chat import ChatDraft, ChatMessage
from app.schemas.tailoring import Requirement

PROMPT_NAME = "experience_chat"
MAX_STATEMENT_CHARACTERS = 500  # mirrors the limit saving a statement enforces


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
        text = draft.text.strip()[:MAX_STATEMENT_CHARACTERS]
        if text:
            drafts.append(ChatDraft(requirement_id=draft.requirement_id, requirement_text=by_id[draft.requirement_id], text=text))
    return output.reply.strip(), drafts
