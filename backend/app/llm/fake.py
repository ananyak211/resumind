"""A stand-in LLMTransport for tests and offline evals: replays scripted responses."""

import threading
from collections.abc import Callable, Iterable
from pathlib import Path

from pydantic import BaseModel

Responder = Callable[[str, type[BaseModel]], str]


class FakeLLMClient:
    """Returns each scripted response in turn; an Exception in the script is raised instead.

    For calls made in parallel, pass a responder instead: it receives the prompt and
    schema and returns the response, so answers do not depend on call order.
    """

    def __init__(self, responses: Iterable[str | Exception] = (), *, responder: Responder | None = None) -> None:
        self._responses = list(responses)
        self._responder = responder
        self._lock = threading.Lock()
        self.prompts: list[str] = []

    @classmethod
    def from_fixtures(cls, fixtures_dir: Path, *names: str) -> "FakeLLMClient":
        """Load responses from <fixtures_dir>/<name>.json, in order."""
        return cls((fixtures_dir / f"{name}.json").read_text(encoding="utf-8") for name in names)

    @property
    def calls(self) -> int:
        return len(self.prompts)

    def complete(self, prompt: str, schema: type[BaseModel]) -> str:
        with self._lock:
            self.prompts.append(prompt)
            if self._responder is None:
                if not self._responses:
                    raise AssertionError("FakeLLMClient ran out of scripted responses")
                response = self._responses.pop(0)
        if self._responder is not None:
            response = self._responder(prompt, schema)
        if isinstance(response, Exception):
            raise response
        return response
