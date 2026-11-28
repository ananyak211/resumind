"""Apply an approved change set to a copy of the original DOCX, editing text in place."""

import re
from pathlib import Path

from docx import Document
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
from docx.text.run import Run
from lxml import etree

from app.schemas.resume import Block, ChangeWarning
from app.services.parsing import DASH_BULLETS, GLYPH_BULLETS, parse_docx, resolve_paragraph

# Run children that run.text round-trips safely; anything else (fields, images,
# footnote references, ...) would be destroyed by replacing the run's text.
SAFE_RUN_CHILDREN = {qn("w:rPr"), qn("w:t"), qn("w:tab"), qn("w:br"), qn("w:cr")}
# Paragraph children that carry no text of their own and survive run edits.
SAFE_PARAGRAPH_CHILDREN = {
    qn("w:pPr"),
    qn("w:r"),
    qn("w:bookmarkStart"),
    qn("w:bookmarkEnd"),
    qn("w:proofErr"),
}

TYPED_BULLET = re.compile(
    rf"^\s*(?:[{re.escape(''.join(GLYPH_BULLETS))}]|[{re.escape(''.join(DASH_BULLETS))}](?=\s))\s*"
)


def apply_changes(
    original_path: str | Path,
    change_set: dict[str, str],
    output_path: str | Path,
) -> list[ChangeWarning]:
    """Write a tailored copy to output_path and return warnings for changes not fully preserved.

    Changes that cannot be applied safely are skipped (the original text is kept)
    and reported. The original file is never written to.
    """
    original_path, output_path = Path(original_path), Path(output_path)
    if output_path.resolve() == original_path.resolve():
        raise ValueError("output_path must differ from original_path; the master resume is never modified")

    blocks = {block.id: block for block in parse_docx(original_path).iter_blocks()}
    document = Document(str(original_path))
    warnings: list[ChangeWarning] = []

    for block_id, new_text in change_set.items():
        block = blocks.get(block_id)
        if block is None:
            warnings.append(_skipped(block_id, "no such block in the original resume"))
            continue
        paragraph = resolve_paragraph(document, block.location)
        problem = _blocking_problem(block, paragraph, new_text)
        if problem is not None:
            warnings.append(_skipped(block_id, problem))
            continue
        if _has_mixed_formatting(paragraph, block.location.run_indexes):
            message = "inline formatting after the first run was replaced by the first run's"
            warnings.append(ChangeWarning(block_id=block_id, applied=True, message=message))
        _replace_text(paragraph, block.location.run_indexes, _keep_typed_bullet(block.text, new_text))

    document.save(str(output_path))
    return warnings


def _skipped(block_id: str, reason: str) -> ChangeWarning:
    return ChangeWarning(block_id=block_id, applied=False, message=f"{reason}; original text kept")


def _blocking_problem(block: Block, paragraph: Paragraph, new_text: str) -> str | None:
    if not new_text.strip():
        return "new text is empty"
    if "\n" in new_text or "\r" in new_text:
        return "new text contains a line break, which would change the layout"
    if not block.location.run_indexes:
        return "paragraph has no text runs to edit"
    if block.text_outside_runs:
        return "part of the paragraph's text is outside its runs (e.g. a hyperlink)"
    if any(child.tag not in SAFE_PARAGRAPH_CHILDREN for child in paragraph._p):
        return "paragraph contains a field, tracked change or other non-run element"
    if any(_has_unsafe_children(run) for run in paragraph.runs):
        return "a run contains a field, image or other non-text element"
    return None


def _has_unsafe_children(run: Run) -> bool:
    return any(child.tag not in SAFE_RUN_CHILDREN for child in run._r)


def _has_mixed_formatting(paragraph: Paragraph, run_indexes: list[int]) -> bool:
    formats = {_run_format_xml(paragraph.runs[i]) for i in run_indexes}
    return len(formats) > 1


def _run_format_xml(run: Run) -> bytes:
    r_pr = run._r.rPr
    return b"" if r_pr is None else etree.tostring(r_pr)


def _keep_typed_bullet(original_text: str, new_text: str) -> str:
    """Keep a bullet typed into the text (e.g. "• " or "- ") if the new text dropped it."""
    prefix = TYPED_BULLET.match(original_text)
    if prefix is None or TYPED_BULLET.match(new_text):
        return new_text
    return prefix.group(0) + new_text.lstrip()


def _replace_text(paragraph: Paragraph, run_indexes: list[int], new_text: str) -> None:
    """Put all text in the first text run (keeping its formatting) and empty the rest."""
    runs = paragraph.runs
    runs[run_indexes[0]].text = new_text
    for index in run_indexes[1:]:
        runs[index].text = ""
