"""DOCX export (PRD M2-4/M2-5): edits text inside the original DOCX's existing paragraphs -
never regenerates the document from scratch (CLAUDE.md rule 4). A paragraph not named in the
change set is never touched, so its styles/fonts/margins - and, per M2's acceptance criteria,
the whole rest of the document - stay byte-for-byte identical.

Fidelity (M2-7): a changed paragraph's multiple runs collapse to the first run's formatting
(the new text goes there; every other run in that paragraph is emptied). That's the one
unavoidable compromise - a run boundary mid-sentence only exists because of formatting that
applied to *specific old words*, which may not correspond to anything in the new text - so it's
reported as a warning rather than silently done. A paragraph that wasn't edited keeps every run,
and therefore every bit of inline formatting, exactly as it was.
"""

from pathlib import Path

from docx import Document
from pydantic import BaseModel

from app.convert import docx_to_pdf_bytes, pdf_page_count


class Change(BaseModel):
    paragraph: int
    text: str
    bullet_id: str | None = None


class ExportWarning(BaseModel):
    paragraph: int
    bullet_id: str | None
    applied: bool
    message: str


class ExportResult(BaseModel):
    warnings: list[ExportWarning]


def apply_changes(original_path: Path, changes: list[Change], output_path: Path) -> ExportResult:
    document = Document(str(original_path))
    warnings: list[ExportWarning] = []

    for change in changes:
        if change.paragraph >= len(document.paragraphs):
            warnings.append(
                ExportWarning(
                    paragraph=change.paragraph,
                    bullet_id=change.bullet_id,
                    applied=False,
                    message="No such paragraph in the original document.",
                )
            )
            continue

        paragraph = document.paragraphs[change.paragraph]
        runs = paragraph.runs

        if not runs:
            # An empty-but-styled paragraph (rare): add a single run rather than leaving the
            # new text with no formatting at all.
            paragraph.add_run(change.text)
            continue

        runs[0].text = change.text
        for run in runs[1:]:
            run.text = ""

        if len(runs) > 1:
            warnings.append(
                ExportWarning(
                    paragraph=change.paragraph,
                    bullet_id=change.bullet_id,
                    applied=True,
                    message="This bullet had more than one run (e.g. a bold or linked word mid-sentence); "
                    "inline formatting after the first run was replaced by the first run's formatting.",
                )
            )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    document.save(str(output_path))
    return ExportResult(warnings=warnings)


def check_fidelity(original_path: Path, exported_path: Path) -> tuple[int, int]:
    """Returns (pages_before, pages_after) - M2-7's fidelity check and the acceptance
    criterion "the PDF and DOCX have the same page count" both reduce to this."""
    pages_before = pdf_page_count(docx_to_pdf_bytes(original_path))
    pages_after = pdf_page_count(docx_to_pdf_bytes(exported_path))
    return pages_before, pages_after
