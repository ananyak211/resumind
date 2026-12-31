"""Shared, deterministic classification heuristics (PRD 17.1 step 1: "Code (DOCX/PDF reader)").
No LLM involvement here - only the fact ledger (P1, called from the Next.js app) uses a model.
"""

import re

EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s.-]?)?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}")
URL_RE = re.compile(r"https?://\S+|(?:www\.)?linkedin\.com/\S+", re.IGNORECASE)

MONTH = r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?"
DATE_RANGE_RE = re.compile(
    rf"(?:{MONTH}\s+\d{{4}}|\d{{4}})\s*[-–—to]+\s*(?:{MONTH}\s+\d{{4}}|\d{{4}}|[Pp]resent|[Cc]urrent)",
    re.IGNORECASE,
)
SINGLE_DATE_RE = re.compile(rf"(?:{MONTH}\s+\d{{4}}|\d{{4}})", re.IGNORECASE)

BULLET_GLYPH_RE = re.compile(r"^\s*[•●▪○◦\-–*]\s+")

# Headings this app expects, in roughly the order a resume lists them - used only to order
# sections sensibly if an upload doesn't make its own order obvious to detect (PRD M1-5 otherwise
# keeps the original order exactly as written).
KNOWN_SECTION_WORDS = {
    "summary": "summary",
    "profile": "summary",
    "objective": "summary",
    "experience": "experience",
    "employment": "experience",
    "work history": "experience",
    "education": "education",
    "skills": "skills",
    "technical skills": "skills",
    "projects": "projects",
    "certifications": "other",
    "achievements": "other",
}


def looks_like_bullet_text(text: str) -> bool:
    return bool(BULLET_GLYPH_RE.match(text))


def strip_bullet_glyph(text: str) -> str:
    return BULLET_GLYPH_RE.sub("", text).strip()


def classify_section_kind(heading_text: str) -> str:
    lowered = heading_text.strip().lower()
    for word, kind in KNOWN_SECTION_WORDS.items():
        if word in lowered:
            return kind
    return "other"


def extract_date_range(text: str) -> tuple[str | None, str | None, str | None]:
    """Returns (start, end, matched_substring), or (None, None, None) if no date range is found
    on this line. Deliberately permissive - the parse review screen (M1-7) is where a human
    confirms or corrects whatever this guesses. Falls back to a single date (common for
    short/current roles, e.g. "May 2024") with an empty `end`, rather than only recognising a
    full range."""
    match = DATE_RANGE_RE.search(text)
    if match:
        parts = re.split(r"[-–—]|\bto\b", match.group(0), maxsplit=1, flags=re.IGNORECASE)
        if len(parts) == 2:
            start, end = parts[0].strip(), parts[1].strip()
            if end.lower() in ("present", "current"):
                end = "present"
            return start, end, match.group(0)

    single = SINGLE_DATE_RE.search(text)
    if single:
        return single.group(0).strip(), "", single.group(0)

    return None, None, None


def contains_date(text: str) -> bool:
    return bool(SINGLE_DATE_RE.search(text))


def split_entry_header(text: str) -> tuple[str, str, str, str, str]:
    """Best-effort split of a role/entry header line into (title, org, location, start, end).
    The date range is pulled out first and the leftover separator cleaned up, so it never leaks
    into `org`/`location` the way a single greedy delimiter split would (e.g. "Title, Org —
    Location | Jan 2023 – Present" naively split on the first delimiter dumps "Location |
    Jan 2023 – Present" into `org`)."""
    start, end, matched = extract_date_range(text)
    remainder = text.replace(matched, "", 1) if matched else text
    remainder = re.sub(r"[\s|,–—-]+$", "", remainder).strip()

    title = remainder
    rest = ""
    if "," in remainder:
        title, _, rest = remainder.partition(",")
        title, rest = title.strip(), rest.strip()

    org = rest
    location = ""
    for delimiter in (" — ", " – ", " | "):
        if delimiter in rest:
            org, _, location = rest.partition(delimiter)
            org, location = org.strip(), location.strip()
            break

    return title, org, location, start or "", end or ""
