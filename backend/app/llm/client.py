"""The only path from the backend to an LLM.

Prompts live in prompts/<name>.md and use {{variable}} placeholders. Prompt
contents and model output are resume data: they are never logged and never
included in exception messages.
"""

import logging
import re
from functools import lru_cache
from pathlib import Path
from typing import Protocol, TypeVar

import openai
from pydantic import BaseModel, ValidationError

from app.config import Settings, get_settings

logger = logging.getLogger(__name__)

# The SDK logs full request and response bodies at DEBUG. Cap it at INFO, which carries
# only URLs and retry timing.
for _sdk_logger in ("openai", "httpx2"):
    logging.getLogger(_sdk_logger).setLevel(logging.INFO)

T = TypeVar("T", bound=BaseModel)

MAX_ATTEMPTS = 2  # first try + one retry on invalid output
MAX_TOKENS = 16000

PROMPT_NAME = re.compile(r"^[a-z0-9][a-z0-9_.-]*$")
PLACEHOLDER = re.compile(r"\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}")


class LLMError(Exception):
    """Base class. Messages never contain prompt text or model output."""


class PromptError(LLMError):
    pass


class LLMTimeoutError(LLMError):
    pass


class LLMRefusalError(LLMError):
    pass


class LLMUnavailableError(LLMError):
    pass


class LLMOutputError(LLMError):
    pass


class LLMTransport(Protocol):
    def complete(self, prompt: str, schema: type[BaseModel]) -> str:
        """Send one prompt and return the raw response text."""
        ...


def complete_json(
    prompt_name: str,
    variables: dict[str, str],
    schema: type[T],
    *,
    transport: LLMTransport | None = None,
    prompts_dir: Path | None = None,
) -> T:
    """Fill prompts/<prompt_name>.md, call the LLM, and return the validated response."""
    prompt = render_prompt(load_prompt(prompt_name, prompts_dir), variables)
    transport = transport or get_default_transport()

    problem = ""
    for attempt in range(1, MAX_ATTEMPTS + 1):
        parsed, problem = _parse(transport.complete(prompt, schema), schema)
        if parsed is not None:
            return parsed
        logger.warning("llm.invalid_output prompt=%s attempt=%d problem=%s", prompt_name, attempt, problem)

    raise LLMOutputError(f"{prompt_name}: invalid output after {MAX_ATTEMPTS} attempts ({problem})")


def load_prompt(prompt_name: str, prompts_dir: Path | None = None) -> str:
    if not PROMPT_NAME.match(prompt_name) or ".." in prompt_name:
        raise PromptError(f"invalid prompt name: {prompt_name!r}")
    path = (prompts_dir or get_settings().prompts_dir) / f"{prompt_name}.md"
    if not path.is_file():
        raise PromptError(f"prompt not found: {prompt_name}")
    return path.read_text(encoding="utf-8")


def render_prompt(template: str, variables: dict[str, str]) -> str:
    """Replace {{name}} placeholders. Every placeholder must be filled and every variable used."""
    names = set(PLACEHOLDER.findall(template))
    missing, unused = names - variables.keys(), variables.keys() - names
    if missing or unused:
        raise PromptError(f"prompt variables mismatch: missing={sorted(missing)} unused={sorted(unused)}")
    return PLACEHOLDER.sub(lambda m: variables[m.group(1)], template)


def _parse(raw: str, schema: type[T]) -> tuple[T | None, str]:
    """The validated object, or None and a problem description naming fields only (never values)."""
    try:
        return schema.model_validate_json(raw), ""
    except ValidationError as exc:
        errors = exc.errors(include_input=False, include_url=False)
        if errors and errors[0]["type"] == "json_invalid":
            return None, "not valid JSON"
        fields = sorted({".".join(str(p) for p in e["loc"]) or "<root>" for e in errors})
        return None, f"schema mismatch at {', '.join(fields)}"


class OpenRouterTransport:
    """Calls an LLM through OpenRouter's OpenAI-compatible API, using settings from the
    environment. `model` is an OpenRouter model id, e.g. "anthropic/claude-opus-5"."""

    def __init__(self, client: openai.OpenAI, model: str) -> None:
        self._client = client
        self._model = model

    def complete(self, prompt: str, schema: type[BaseModel]) -> str:
        try:
            response = self._client.chat.completions.parse(
                model=self._model,
                max_tokens=MAX_TOKENS,
                response_format=schema,
                messages=[{"role": "user", "content": prompt}],
            )
        except openai.APITimeoutError:
            raise LLMTimeoutError("LLM request timed out") from None
        except openai.APIStatusError as exc:
            if exc.status_code in (401, 402, 403):
                logger.warning("llm.api_error status=%d category=auth_or_billing", exc.status_code)
                raise LLMUnavailableError(
                    f"LLM API error (status {exc.status_code}): likely billing/auth - check OpenRouter credit"
                ) from None
            if exc.status_code == 429:
                logger.warning("llm.api_error status=%d category=rate_limited", exc.status_code)
                raise LLMUnavailableError(f"LLM API error (status {exc.status_code}): rate limited") from None
            logger.warning("llm.api_error status=%d category=other", exc.status_code)
            raise LLMUnavailableError(f"LLM API error (status {exc.status_code})") from None
        except openai.APIConnectionError:
            raise LLMUnavailableError("could not reach the LLM API") from None
        except openai.ContentFilterFinishReasonError:
            raise LLMRefusalError("LLM declined the request") from None
        except openai.LengthFinishReasonError as exc:
            # Same as any other truncated response: let it fail JSON validation and be
            # retried, rather than treating a long answer as a distinct kind of failure.
            return exc.completion.choices[0].message.content or ""
        except TypeError:
            # The SDK validates credentials client-side before any request and raises a
            # plain TypeError (not an APIError subclass) when none are configured at all.
            # Treated the same as any other "can't reach the LLM" failure rather than
            # falling through to a generic internal_error.
            raise LLMUnavailableError("no usable LLM credentials are configured") from None

        return response.choices[0].message.content or ""


def _build_client(settings: Settings) -> openai.OpenAI:
    api_key = settings.openrouter_api_key.get_secret_value() if settings.openrouter_api_key else None
    try:
        return openai.OpenAI(
            api_key=api_key,
            base_url=settings.openrouter_base_url,
            timeout=settings.llm_timeout_seconds,
            max_retries=settings.llm_max_retries,
        )
    except openai.OpenAIError:
        # Unlike a bad or stale key (which fails per-request as an APIStatusError, caught
        # in complete()), no key at all makes the SDK raise here, at construction time -
        # same "can't reach the LLM" failure, just one step earlier.
        raise LLMUnavailableError("no usable LLM credentials are configured") from None


@lru_cache
def get_default_transport() -> OpenRouterTransport:
    settings = get_settings()
    client = _build_client(settings)
    return OpenRouterTransport(client, settings.llm_model)

