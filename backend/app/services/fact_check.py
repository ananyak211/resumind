"""Check that a rewritten bullet claims nothing its original does not support.

Layer 1 is deterministic and runs first; layer 2 asks the LLM and runs only if
layer 1 passes. Any failure, including an LLM error, fails the check.
"""

import re
from collections.abc import Callable, Sequence
from typing import Literal

from pydantic import BaseModel

from app.llm.client import LLMError, LLMTransport, complete_json
from app.schemas.tailoring import FactCheckResult

PROMPT_NAME = "fact_check"

CURRENCY = re.compile(
    r"[$€£¥]\s?\d[\d,.]*(?:\s?(?:k|m|bn|b|million|billion|thousand)\b)?"
    r"|\b\d[\d,.]*\s?(?:usd|eur|gbp|dollars|euros|pounds)\b",
    re.IGNORECASE,
)
PERCENT = re.compile(r"\d[\d,.]*\s?(?:%|percent\b)", re.IGNORECASE)
NUMBER = re.compile(r"\d+(?:[.,]\d+)*")
NUMBER_WORDS = frozenset(
    "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
    "sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety "
    "hundred hundreds thousand thousands million millions billion billions dozen dozens "
    "double doubled triple tripled quadrupled half twice".split()
)

# Lower-case technology terms that may appear without capitals. Ambiguous English
# words ("go", "rest", "spring", "excel") are left out; capitalised forms are caught
# by the capitalised-name check.
TECH_TERMS = frozenset(
    """python java javascript typescript golang rust ruby php scala kotlin swift c++ c# .net
    sql nosql postgres postgresql mysql sqlite mongodb redis kafka rabbitmq spark hadoop airflow
    dbt snowflake bigquery redshift tableau looker powerbi aws azure gcp docker kubernetes k8s
    terraform ansible jenkins git github gitlab linux react angular vue node.js django flask
    fastapi rails graphql grpc restful html css sass figma jira confluence salesforce hubspot
    pandas numpy pytorch tensorflow scikit-learn llm llms ml ai microservices serverless
    elasticsearch datadog grafana prometheus splunk s3 ec2 matlab ci/cd""".split()
) | {"machine learning", "deep learning", "power bi", "google cloud", "data warehouse"}

# Words that claim more ownership or seniority than "helped" or "worked on".
CLAIM_WORDS: dict[str, str] = {
    form: lemma
    for lemma, forms in {
        "lead": "lead leads led leading",
        "manage": "manage manages managed managing",
        "own": "own owns owned owning",
        "direct": "directed directs directing",
        "head": "headed",
        "spearhead": "spearhead spearheads spearheaded spearheading",
        "oversee": "oversee oversees oversaw overseen overseeing",
        "supervise": "supervise supervises supervised supervising",
        "mentor": "mentor mentors mentored mentoring",
        "architect": "architected architecting",
        "found": "founded",
        "drive": "drive drives drove driven driving",
        "champion": "championed championing",
        "pioneer": "pioneered pioneering",
        "orchestrate": "orchestrated orchestrating",
        "sole": "sole solely single-handedly independently",
    }.items()
    for form in forms.split()
}

WORD = re.compile(r"[A-Za-z][A-Za-z0-9+#./&-]*")


class _LLMVerdict(BaseModel):
    verdict: Literal["pass", "fail"]
    offending_phrase: str | None
    reason: str


def fact_check(
    original: str,
    rewritten: str,
    context: Sequence[str] = (),
    *,
    transport: LLMTransport | None = None,
) -> FactCheckResult:
    deterministic = check_deterministic(original, rewritten, context)
    if not deterministic.passed:
        return deterministic
    return _check_with_llm(original, rewritten, context, transport)


def check_deterministic(original: str, rewritten: str, context: Sequence[str] = ()) -> FactCheckResult:
    source = "\n".join([original, *context])
    checks: list[tuple[str, Callable[[str], list[str]], Callable[[str], str]]] = [
        ("currency amount", _currencies, _key),
        ("percentage", _percentages, _key),
        ("number", _numbers, _key),
        ("number word", _number_words, _key),
        ("tool or technology", _tech_terms, _key),
        ("name", _capitalised_names, _key),
        ("stronger claim of ownership", _claim_words, _claim_key),  # by lemma: "leading" allows "led"
    ]
    for label, extract, key in checks:
        known = {key(item) for item in extract(source)}
        for item in extract(rewritten):
            if key(item) not in known:
                return _fail("deterministic", item, f"The rewrite adds a {label} not in the original.")
    return FactCheckResult(passed=True, layer=None, offending_phrase=None, reason="No unsupported claims found.")


def _check_with_llm(
    original: str, rewritten: str, context: Sequence[str], transport: LLMTransport | None
) -> FactCheckResult:
    variables = {"original": original, "context": "\n".join(context), "rewrite": rewritten}
    try:
        verdict = complete_json(PROMPT_NAME, variables, _LLMVerdict, transport=transport)
    except LLMError:
        return _fail("llm", None, "The LLM fact check could not be completed, so the rewrite is not trusted.")
    reason = " ".join(verdict.reason.split())
    if verdict.verdict == "pass":
        return FactCheckResult(passed=True, layer=None, offending_phrase=None, reason=reason)
    phrase = verdict.offending_phrase
    return _fail("llm", phrase if phrase and phrase in rewritten else None, reason)


def _fail(layer: Literal["deterministic", "llm"], phrase: str | None, reason: str) -> FactCheckResult:
    return FactCheckResult(passed=False, layer=layer, offending_phrase=phrase, reason=reason)


def _key(item: str) -> str:
    return re.sub(r"\s+", "", item.casefold()).rstrip(".")


# --- Extractors --------------------------------------------------------------


def _currencies(text: str) -> list[str]:
    return CURRENCY.findall(text)


def _percentages(text: str) -> list[str]:
    return PERCENT.findall(text)


def _numbers(text: str) -> list[str]:
    return NUMBER.findall(text)


def _number_words(text: str) -> list[str]:
    return [w for w in _words(text) if w.casefold() in NUMBER_WORDS]


def _tech_terms(text: str) -> list[str]:
    """Technology terms as spelled in the text (matching ignores case)."""
    found = []
    for term in sorted(TECH_TERMS):
        match = re.search(rf"(?<![\w+#.]){re.escape(term)}(?![\w+#])", text, re.IGNORECASE)
        if match:
            found.append(match.group(0))
    return found


def _capitalised_names(text: str) -> list[str]:
    """Capitalised words that do not start a sentence (proper nouns, products, acronyms)."""
    names = []
    for sentence in re.split(r"(?<=[.!?;:])\s+|\n", text):
        names.extend(w for w in _words(sentence)[1:] if w[0].isupper())
    return names


def _claim_words(text: str) -> list[str]:
    return [w for w in _words(text) if w.casefold() in CLAIM_WORDS]


def _words(text: str) -> list[str]:
    return [w.rstrip(".,;:") for w in WORD.findall(text)]


def _claim_key(word: str) -> str:
    return CLAIM_WORDS.get(word.casefold(), word.casefold())

