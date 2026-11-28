"""A schema-routed fake LLM for pipeline and API tests (safe for parallel calls)."""

import json
import re
import threading
import time
from collections import Counter
from pathlib import Path

from pydantic import BaseModel

from app.llm.fake import FakeLLMClient

FIXTURES = Path(__file__).parent / "fixtures"
JD_TEXT = (FIXTURES / "jd" / "backend_engineer.txt").read_text(encoding="utf-8")
JD_RESPONSE = (FIXTURES / "llm" / "jd_analysis_backend.json").read_text(encoding="utf-8")

# Styled resume: p7 "Led migration of billing service to Python 3.11.", p10 "Built internal
# reporting tools.", p14 "Python, FastAPI, PostgreSQL".
MAPPING = {
    "links": [
        {"requirement_id": "required_skills.1", "label": "matched", "bullet_ids": ["p7", "p14"], "reason": "Python."},
        {"requirement_id": "required_skills.3", "label": "rephrasable", "bullet_ids": ["p10"], "reason": "Tools."},
        {"requirement_id": "tools.1", "label": "matched", "bullet_ids": ["p14"], "reason": "PostgreSQL."},
        {"requirement_id": "preferred_skills.0", "label": "not_supported", "bullet_ids": [], "reason": "Absent."},
    ]
}
REWRITES = {
    "Led migration of billing service to Python 3.11.": "Led the migration of the billing service to Python 3.11.",
    "Python, FastAPI, PostgreSQL": "Python, FastAPI, Kubernetes",  # adds a tool
    "Built internal reporting tools.": "Built internal REST reporting APIs.",  # adds a technology
}
VERDICT_PASS = json.dumps({"verdict": "pass", "offending_phrase": None, "reason": "Same facts."})
TITLES = json.dumps(
    {
        "titles": [
            {
                "title": "Senior Backend Engineer",
                "band": "Strong",
                "stretch": False,
                "supporting_ids": ["p7", "p14"],
                "gaps": ["Kubernetes"],
            },
            {
                "title": "Platform Engineer",
                "band": "Good",
                "stretch": False,
                "supporting_ids": ["p8", "p10"],
                "gaps": ["Infrastructure as code"],
            },
            {
                "title": "Engineering Manager",
                "band": "Explore",
                "stretch": True,
                "supporting_ids": ["p7", "p16"],  # p5 is a role heading, not an evidence line — would be dropped
                "gaps": ["People management experience"],
            },
        ]
    }
)


class ScriptedLLM:
    """Answers by schema so parallel calls get the right response; tracks rewrite concurrency."""

    def __init__(self) -> None:
        self.calls: Counter[str] = Counter()
        self.active = 0
        self.max_active = 0
        self._lock = threading.Lock()
        self.client = FakeLLMClient(responder=self.respond)

    def respond(self, prompt: str, schema: type[BaseModel]) -> str:
        with self._lock:
            self.calls[schema.__name__] += 1
        if schema.__name__ == "JDExtraction":
            return JD_RESPONSE
        if schema.__name__ == "_MappingOutput":
            return json.dumps(MAPPING)
        if schema.__name__ == "_LLMVerdict":
            return VERDICT_PASS
        if schema.__name__ == "_RecommendOutput":
            return TITLES
        bullet = re.search(r"<bullet>\n(.*)\n</bullet>", prompt).group(1)  # type: ignore[union-attr]
        with self._lock:
            self.active += 1
            self.max_active = max(self.max_active, self.active)
        time.sleep(0.1)
        with self._lock:
            self.active -= 1
        return json.dumps({"new_text": REWRITES[bullet], "reason": "Uses the JD's wording."})
