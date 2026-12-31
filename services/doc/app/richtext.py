"""Parses the small subset of inline HTML the cover letter rich-text editor produces (PRD
M6-5) - <strong>/<b> and <em>/<i> around plain text, nothing else. The editor's toolbar is
deliberately limited to bold/italic (no lists/headings/etc.), so this never needs to handle
block-level tags.
"""

from dataclasses import dataclass
from html import unescape
from html.parser import HTMLParser

BOLD_TAGS = {"strong", "b"}
ITALIC_TAGS = {"em", "i"}


@dataclass
class Run:
    text: str
    bold: bool
    italic: bool


class _InlineHtmlParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.runs: list[Run] = []
        self._bold_depth = 0
        self._italic_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in BOLD_TAGS:
            self._bold_depth += 1
        elif tag in ITALIC_TAGS:
            self._italic_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag in BOLD_TAGS and self._bold_depth > 0:
            self._bold_depth -= 1
        elif tag in ITALIC_TAGS and self._italic_depth > 0:
            self._italic_depth -= 1

    def handle_data(self, data: str) -> None:
        if not data:
            return
        self.runs.append(Run(text=unescape(data), bold=self._bold_depth > 0, italic=self._italic_depth > 0))


def parse_inline_runs(html: str) -> list[Run]:
    """Returns one Run per contiguous text span - empty input (or a paragraph with no text)
    returns an empty list, which the caller treats as a blank paragraph."""
    parser = _InlineHtmlParser()
    parser.feed(html)
    parser.close()
    return parser.runs
