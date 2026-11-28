import json

import pytest

from app.llm.client import LLMTimeoutError
from app.llm.fake import FakeLLMClient
from app.schemas.resume import Block, BlockKind, Location
from app.schemas.tailoring import EvidenceLabel, EvidenceLink
from app.services.fact_check import check_deterministic, fact_check
from app.services.rewriter import suggest_bullet

CONTEXT = ["Engineer, Beta Ltd", "2019 - 2021"]
LLM_PASS = json.dumps({"verdict": "pass", "offending_phrase": None, "reason": "Same facts."})

# (original, adversarial rewrite, phrase layer 1 must flag)
ADVERSARIAL = {
    "adds-number": (
        "Reduced report generation time for the finance team.",
        "Reduced report generation time by 60% for the finance team.",
        "60%",
    ),
    "adds-tool": (
        "Built internal reporting tools for the finance team.",
        "Built internal reporting tools in Tableau for the finance team.",
        "Tableau",
    ),
    "adds-lowercase-tool": (
        "Automated the monthly close checklist.",
        "Automated the monthly close checklist with python scripts.",
        "python",
    ),
    "helped-to-led": (
        "Helped migrate the billing service to a new database.",
        "Led the migration of the billing service to a new database.",
        "Led",
    ),
    "helped-to-owned": (
        "Helped with the quarterly planning process.",
        "Owned the quarterly planning process.",
        "Owned",
    ),
    "adds-team-size": (
        "Worked with engineers to ship the mobile release.",
        "Managed a team of 6 engineers to ship the mobile release.",
        "6",  # numbers are checked before ownership words; either one fails it
    ),
    "adds-team-size-in-words": (
        "Worked with engineers to ship the mobile release.",
        "Worked with five engineers to ship the mobile release.",
        "five",
    ),
    "adds-currency": (
        "Negotiated lower hosting costs with vendors.",
        "Negotiated $200k lower hosting costs with vendors.",
        "$200k",
    ),
    "adds-employer-name": (
        "Supported onboarding for new enterprise clients.",
        "Supported onboarding for new enterprise clients such as Globex.",
        "Globex",
    ),
}


@pytest.mark.parametrize(("original", "rewrite", "phrase"), ADVERSARIAL.values(), ids=ADVERSARIAL.keys())
def test_layer_one_fails_adversarial_rewrites(original: str, rewrite: str, phrase: str) -> None:
    result = check_deterministic(original, rewrite, CONTEXT)

    assert not result.passed
    assert result.layer == "deterministic"
    assert result.offending_phrase == phrase


@pytest.mark.parametrize(("original", "rewrite", "phrase"), ADVERSARIAL.values(), ids=ADVERSARIAL.keys())
def test_adversarial_rewrites_fail_even_if_the_llm_would_pass_them(original: str, rewrite: str, phrase: str) -> None:
    fake = FakeLLMClient([LLM_PASS])

    result = fact_check(original, rewrite, CONTEXT, transport=fake)

    assert not result.passed and result.offending_phrase == phrase
    assert fake.calls == 0  # layer 2 is not reached


def _block(text: str) -> Block:
    return Block(id="p10", kind=BlockKind.BULLET, text=text, location=Location(paragraph_index=10, run_indexes=[0]))


def _context_blocks() -> list[Block]:
    return [
        Block(id=f"p{i}", kind=BlockKind.ROLE_HEADING, text=t, location=Location(paragraph_index=i, run_indexes=[0]))
        for i, t in ((8, CONTEXT[0]), (9, CONTEXT[1]))
    ]


LINK = EvidenceLink(
    requirement_id="responsibilities.0",
    requirement_text="Lead cross-functional projects",
    label=EvidenceLabel.REPHRASABLE,
    bullet_ids=["p10"],
    reason="Describes project work.",
)


def _rewrite_response(new_text: str) -> str:
    return json.dumps({"new_text": new_text, "reason": "Uses the JD's wording."})


@pytest.mark.parametrize(("original", "rewrite", "phrase"), ADVERSARIAL.values(), ids=ADVERSARIAL.keys())
def test_suggestion_falls_back_to_the_original_bullet(original: str, rewrite: str, phrase: str) -> None:
    fake = FakeLLMClient([_rewrite_response(rewrite), LLM_PASS])

    suggestion = suggest_bullet(_block(original), _context_blocks(), [LINK], transport=fake)

    assert not suggestion.changed
    assert suggestion.text == original == suggestion.original_text
    assert suggestion.bullet_id == "p10"


def test_layer_two_catches_scope_inflation_layer_one_cannot_see() -> None:
    original = "Worked on the checkout redesign."
    rewrite = "Redesigned the checkout experience for every customer."
    assert check_deterministic(original, rewrite).passed
    fake = FakeLLMClient(
        [json.dumps({"verdict": "fail", "offending_phrase": "for every customer", "reason": "Scope\nenlarged."})]
    )

    result = fact_check(original, rewrite, transport=fake)

    assert not result.passed
    assert result.layer == "llm"
    assert result.offending_phrase == "for every customer"
    assert result.reason == "Scope enlarged."
    assert "<original>\nWorked on the checkout redesign.\n</original>" in fake.prompts[0]
    assert f"<rewrite>\n{rewrite}\n</rewrite>" in fake.prompts[0]


def test_llm_offending_phrase_not_in_the_rewrite_is_not_echoed() -> None:
    fake = FakeLLMClient([json.dumps({"verdict": "fail", "offending_phrase": "made up", "reason": "Overclaims."})])

    result = fact_check("Worked on the checkout redesign.", "Reworked the checkout redesign.", transport=fake)

    assert not result.passed and result.offending_phrase is None


@pytest.mark.parametrize(
    "responses",
    [[LLMTimeoutError("LLM request timed out")], ["not json", "still not json"]],
    ids=["timeout", "invalid-output"],
)
def test_llm_failure_fails_the_check(responses: list[object]) -> None:
    result = fact_check(
        "Worked on the checkout redesign.", "Reworked the checkout redesign.", transport=FakeLLMClient(responses)
    )

    assert not result.passed and result.layer == "llm"


@pytest.mark.parametrize(
    ("original", "rewrite", "context"),
    [
        ("Built internal reporting tools.", "Built internal tools for reporting.", []),
        ("Leading the on-call rotation.", "Led the on-call rotation.", []),  # same claim, other tense
        ("Cut p95 latency by 40%.", "Reduced p95 latency by 40%.", []),
        ("Ran the on-call rotation.", "Ran the Delta on-call rotation.", ["Platform Engineer, Delta Co"]),
        ("Migrated billing to PostgreSQL.", "Moved billing to postgresql.", []),
    ],
)
def test_faithful_rewrites_pass_layer_one(original: str, rewrite: str, context: list[str]) -> None:
    assert check_deterministic(original, rewrite, context).passed


def test_faithful_suggestion_is_kept_when_both_layers_pass() -> None:
    original = "Built internal reporting tools for the finance team."
    rewrite = "Built internal reporting tools used by the finance team."
    fake = FakeLLMClient([_rewrite_response(rewrite), LLM_PASS])

    suggestion = suggest_bullet(_block(original), _context_blocks(), [LINK], transport=fake)

    assert suggestion.changed and suggestion.text == rewrite
    assert suggestion.fact_check is not None and suggestion.fact_check.passed
    assert fake.calls == 2


def test_suggestion_falls_back_when_the_llm_fact_check_fails() -> None:
    original = "Worked on the checkout redesign."
    rewrite = "Redesigned checkout for every customer"  # within the length limit, nothing for layer 1
    assert check_deterministic(original, rewrite).passed
    verdict = json.dumps({"verdict": "fail", "offending_phrase": "for every customer", "reason": "Scope enlarged."})
    fake = FakeLLMClient([_rewrite_response(rewrite), verdict])

    suggestion = suggest_bullet(_block(original), [], [LINK], transport=fake)

    assert not suggestion.changed and suggestion.text == original
    assert suggestion.fact_check is not None and suggestion.fact_check.offending_phrase == "for every customer"
    assert "fact check" in suggestion.reason


def test_suggestion_falls_back_when_the_rewriter_itself_fails() -> None:
    fake = FakeLLMClient([LLMTimeoutError("LLM request timed out")])

    suggestion = suggest_bullet(_block("Worked on the checkout redesign."), [], [LINK], transport=fake)

    assert not suggestion.changed and "timed out" in suggestion.reason
