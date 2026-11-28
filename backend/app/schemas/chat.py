"""A conversation that helps the user articulate real experience for a job's requirements
their resume doesn't show evidence for yet, and draft their own statement for each one.

A draft is a starting point, not a final answer: nothing here is saved as the user's
statement until they explicitly accept it (PUT .../statements, unchanged by this feature).
"""

from typing import Literal

from pydantic import BaseModel

MAX_CHAT_MESSAGE_CHARACTERS = 2000


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    text: str


class ChatDraft(BaseModel):
    """What the assistant proposes you say, in your own described experience - not saved
    anywhere until you accept it as your statement for this requirement."""

    requirement_id: str
    requirement_text: str
    text: str


class ChatSession(BaseModel):
    messages: list[ChatMessage] = []
    drafts: dict[str, ChatDraft] = {}  # requirement id -> the latest draft proposed for it


class ChatMessageIn(BaseModel):
    message: str
