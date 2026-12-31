"""Unit tests for the resume-bullet-style guard in app/services/experience_chat.py.

Drafts from the chat assistant must never carry a first-person subject - no "I" / "my" / "I've" -
since no real resume bullet is phrased that way. The prompt asks for this style directly, but the
guard here enforces it mechanically rather than trusting the model to comply.
"""

import pytest

from app.services.experience_chat import _resume_bullet_style


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("I collaborated with the engineering team.", "Collaborated with the engineering team."),
        ("I've collaborated with the engineering team.", "Collaborated with the engineering team."),
        ("I'm responsible for the Ruloans rollout.", "Responsible for the Ruloans rollout."),
        ("I'd led the stakeholder sessions.", "Led the stakeholder sessions."),
        ("I have deployed services with Kubernetes.", "Deployed services with Kubernetes."),
        ("I had deployed services with Kubernetes.", "Deployed services with Kubernetes."),
        ("I was responsible for the rollout.", "Responsible for the rollout."),
        ("I am responsible for the rollout.", "Responsible for the rollout."),
        ("My contributions included the rollout plan.", "Contributions included the rollout plan."),
        ("Collaborated with the engineering team.", "Collaborated with the engineering team."),
    ],
)
def test_strips_a_leading_first_person_subject(raw: str, expected: str) -> None:
    result = _resume_bullet_style(raw)
    assert result == expected


@pytest.mark.parametrize(
    "raw",
    [
        "Worked with my team to deploy a service.",
        "Collaborated with engineering, which made me more confident.",
        "My team and I shipped the feature.",  # "I" remains after the leading "My " is stripped
        "Helped mine the requirements from stakeholders myself.",
    ],
)
def test_drops_a_draft_that_still_reads_first_person_after_stripping(raw: str) -> None:
    assert _resume_bullet_style(raw) is None


def test_does_not_false_positive_on_words_that_merely_contain_a_pronoun_substring() -> None:
    # "mine", "myself", "I" as a substring of a larger word must not trigger the guard -
    # only the whole word "mine"/"myself" does (covered above); plain substrings must not.
    result = _resume_bullet_style("Administered the mining operations dashboard.")
    assert result == "Administered the mining operations dashboard."
