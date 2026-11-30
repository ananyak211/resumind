import json
import logging
from collections.abc import Callable
from pathlib import Path

import httpx2
import openai
import pytest
from pydantic import BaseModel

from app.config import Settings
from app.llm.client import (
    LLMOutputError,
    LLMRefusalError,
    LLMTimeoutError,
    LLMUnavailableError,
    OpenRouterTransport,
    PromptError,
    _build_client,
    complete_json,
)
from app.llm.fake import FakeLLMClient

FIXTURES = Path(__file__).parent / "fixtures" / "llm"
SECRET = "ZEBRA-7731"  # stands in for resume text; must never reach logs or errors

PROMPT = """Rewrite the bullet for the job.

Bullet: {{bullet}}
Job: {{ job }}

Answer like {"bullet_id": "...", "new_text": "..."}.
"""


class Rewrite(BaseModel):
    bullet_id: str
    new_text: str


@pytest.fixture
def prompts_dir(tmp_path: Path) -> Path:
    (tmp_path / "rewrite_bullet.v1.md").write_text(PROMPT, encoding="utf-8")
    return tmp_path


def _call(transport: object, prompts_dir: Path, bullet: str = "Cut latency 40%") -> Rewrite:
    return complete_json(
        "rewrite_bullet.v1",
        {"bullet": bullet, "job": "Backend engineer"},
        Rewrite,
        transport=transport,  # type: ignore[arg-type]
        prompts_dir=prompts_dir,
    )


# --- complete_json with the fake client --------------------------------------


def test_valid_output_is_parsed_and_prompt_is_filled(prompts_dir: Path) -> None:
    fake = FakeLLMClient.from_fixtures(FIXTURES, "rewrite_valid")

    result = _call(fake, prompts_dir)

    assert result == Rewrite(bullet_id="p7", new_text="Reduced p95 latency by 40%.")
    assert fake.calls == 1
    assert "Bullet: Cut latency 40%\nJob: Backend engineer" in fake.prompts[0]
    assert '{"bullet_id": "...", "new_text": "..."}' in fake.prompts[0]  # literal braces untouched


@pytest.mark.parametrize("bad_fixture", ["rewrite_not_json", "rewrite_wrong_shape"])
def test_invalid_output_is_retried_once(prompts_dir: Path, bad_fixture: str) -> None:
    fake = FakeLLMClient.from_fixtures(FIXTURES, bad_fixture, "rewrite_valid")

    result = _call(fake, prompts_dir)

    assert result.bullet_id == "p7"
    assert fake.calls == 2
    assert fake.prompts[0] == fake.prompts[1]


def test_invalid_output_twice_raises(prompts_dir: Path) -> None:
    fake = FakeLLMClient.from_fixtures(FIXTURES, "rewrite_wrong_shape", "rewrite_not_json", "rewrite_valid")

    with pytest.raises(LLMOutputError, match="after 2 attempts") as excinfo:
        _call(fake, prompts_dir)

    assert fake.calls == 2  # no third attempt
    assert "not valid JSON" in str(excinfo.value)


def test_timeout_is_raised_without_an_extra_retry(prompts_dir: Path) -> None:
    fake = FakeLLMClient([LLMTimeoutError("LLM request timed out"), '{"bullet_id": "p7", "new_text": "x"}'])

    with pytest.raises(LLMTimeoutError):
        _call(fake, prompts_dir)

    assert fake.calls == 1


@pytest.mark.parametrize(
    ("name", "variables", "message"),
    [
        ("rewrite_bullet.v1", {"bullet": "x"}, "missing=['job']"),
        ("rewrite_bullet.v1", {"bullet": "x", "job": "y", "extra": "z"}, "unused=['extra']"),
        ("../etc/passwd", {}, "invalid prompt name"),
        ("does_not_exist", {}, "prompt not found"),
    ],
)
def test_prompt_problems_fail_before_calling_the_llm(
    prompts_dir: Path, name: str, variables: dict[str, str], message: str
) -> None:
    fake = FakeLLMClient([])

    with pytest.raises(PromptError, match=message.replace("[", r"\[").replace("]", r"\]")):
        complete_json(name, variables, Rewrite, transport=fake, prompts_dir=prompts_dir)

    assert fake.calls == 0


def test_prompt_and_output_never_reach_logs_or_errors(
    prompts_dir: Path, caplog: pytest.LogCaptureFixture
) -> None:
    leaked_output = json.dumps({"bullet_id": "p7", "new_text": 123, "note": SECRET})
    fake = FakeLLMClient([f"not json {SECRET}", leaked_output])
    caplog.set_level(logging.DEBUG)

    with pytest.raises(LLMOutputError) as excinfo:
        _call(fake, prompts_dir, bullet=SECRET)

    assert SECRET in fake.prompts[0]  # it really was sent
    assert caplog.records, "expected a retry warning"
    assert SECRET not in caplog.text
    assert SECRET not in str(excinfo.value)
    assert excinfo.value.__cause__ is None and excinfo.value.__context__ is None
    assert "new_text" in str(excinfo.value)  # field names are fine


# --- OpenRouterTransport against a mocked HTTP layer -------------------------


def _transport(handler: Callable[[httpx2.Request], httpx2.Response]) -> OpenRouterTransport:
    client = openai.OpenAI(
        api_key="test-key",
        max_retries=0,
        http_client=openai.DefaultHttpxClient(transport=httpx2.MockTransport(handler)),
    )
    return OpenRouterTransport(client, "anthropic/claude-opus-5")


def _message(text: str, finish_reason: str = "stop") -> dict[str, object]:
    return {
        "id": "chatcmpl_test",
        "object": "chat.completion",
        "created": 0,
        "model": "anthropic/claude-opus-5",
        "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": finish_reason}],
    }


def test_openrouter_transport_requests_structured_json(prompts_dir: Path) -> None:
    requests: list[httpx2.Request] = []

    def handler(request: httpx2.Request) -> httpx2.Response:
        requests.append(request)
        return httpx2.Response(200, json=_message('{"bullet_id": "p7", "new_text": "Reworded."}'))

    result = _call(_transport(handler), prompts_dir)

    assert result == Rewrite(bullet_id="p7", new_text="Reworded.")
    body = json.loads(requests[0].content)
    assert body["model"] == "anthropic/claude-opus-5"
    assert body["response_format"]["type"] == "json_schema"
    assert set(body["response_format"]["json_schema"]["schema"]["properties"]) == {"bullet_id", "new_text"}
    assert body["response_format"]["json_schema"]["strict"] is True


def test_openrouter_transport_maps_timeouts(prompts_dir: Path, caplog: pytest.LogCaptureFixture) -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ReadTimeout("timed out", request=request)

    caplog.set_level(logging.DEBUG)
    with pytest.raises(LLMTimeoutError) as excinfo:
        _call(_transport(handler), prompts_dir, bullet=SECRET)

    assert excinfo.value.__cause__ is None
    assert SECRET not in str(excinfo.value) and SECRET not in caplog.text


def test_missing_credentials_are_mapped_at_client_construction(prompts_dir: Path) -> None:
    """With no key configured at all, the SDK raises openai.OpenAIError the moment the
    client is built, before any request - this must not fall through to a generic
    internal_error, same as any other unreachable-LLM case."""
    settings = Settings(openrouter_api_key=None, llm_timeout_seconds=1.0, llm_max_retries=0)

    with pytest.raises(LLMUnavailableError):
        _build_client(settings)


@pytest.mark.parametrize(
    ("response", "error"),
    [
        (httpx2.Response(200, json=_message("", finish_reason="content_filter")), LLMRefusalError),
        (httpx2.Response(500, json={"error": {"type": "api_error", "message": "x"}}), LLMUnavailableError),
    ],
)
def test_openrouter_transport_maps_refusals_and_api_errors(
    prompts_dir: Path, response: httpx2.Response, error: type[Exception]
) -> None:
    with pytest.raises(error):
        _call(_transport(lambda request: response), prompts_dir)


@pytest.mark.parametrize(
    ("status_code", "expected_fragment"),
    [
        (401, "billing/auth"),
        (402, "billing/auth"),
        (403, "billing/auth"),
        (429, "rate limited"),
    ],
)
def test_openrouter_transport_distinguishes_terminal_from_rate_limited_api_errors(
    prompts_dir: Path, status_code: int, expected_fragment: str
) -> None:
    response = httpx2.Response(status_code, json={"error": {"type": "api_error", "message": "x"}})

    with pytest.raises(LLMUnavailableError) as excinfo:
        _call(_transport(lambda request: response), prompts_dir)

    assert str(status_code) in str(excinfo.value)
    assert expected_fragment in str(excinfo.value)


def test_openrouter_transport_keeps_a_generic_message_for_other_api_errors(prompts_dir: Path) -> None:
    response = httpx2.Response(400, json={"error": {"type": "api_error", "message": "x"}})

    with pytest.raises(LLMUnavailableError) as excinfo:
        _call(_transport(lambda request: response), prompts_dir)

    assert "billing/auth" not in str(excinfo.value)
    assert "rate limited" not in str(excinfo.value)
    assert "400" in str(excinfo.value)


def test_openrouter_transport_treats_a_truncated_response_like_any_other_invalid_output(
    prompts_dir: Path,
) -> None:
    """finish_reason="length" makes .parse() raise LengthFinishReasonError instead of just
    returning the partial text - recovered here so truncation still just fails JSON
    validation and gets one retry, the same as any other malformed output."""
    responses = [
        httpx2.Response(200, json=_message('{"bullet_id": "p7", "new_t', finish_reason="length")),
        httpx2.Response(200, json=_message('{"bullet_id": "p7", "new_text": "Reworded."}')),
    ]

    def handler(request: httpx2.Request) -> httpx2.Response:
        return responses.pop(0)

    result = _call(_transport(handler), prompts_dir)

    assert result == Rewrite(bullet_id="p7", new_text="Reworded.")
