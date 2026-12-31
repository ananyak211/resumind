"""Builds the sample resume used both as a committed fixture (tests/fixtures/sample-resume.docx
at the repo root) and inline in several tests here, so the fixture's exact structure is always
reproducible from code rather than being an opaque binary with no provenance.
"""

from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH


def build_sample_resume(path: Path) -> Path:
    document = Document()

    document.add_paragraph("Jordan Lee")
    document.add_paragraph("jordan.lee@example.com | (555) 123-4567 | linkedin.com/in/jordanlee")

    document.add_heading("EXPERIENCE", level=1)

    p = document.add_paragraph()
    p.add_run("Senior Business Analyst, Novostack — Noida | Jan 2023 – Present").bold = True
    document.add_paragraph(
        "Partnered with engineering and QA to launch a lending onboarding flow for 5 partner banks.",
        style="List Bullet",
    )
    document.add_paragraph(
        "Authored 40+ PRDs and BRDs used as the source of truth for cross-functional delivery.",
        style="List Bullet",
    )

    p = document.add_paragraph()
    p.add_run("Data Analyst Intern, Food Corporation of India — Ranchi | May 2024").bold = True
    document.add_paragraph(
        "Modelled 10 years of procurement data in Python and Excel to inform policy review.",
        style="List Bullet",
    )

    document.add_heading("EDUCATION", level=1)
    p = document.add_paragraph()
    p.add_run("B.Sc in Data Science, HSNC University — Mumbai | Aug 2022 – Apr 2025").bold = True
    document.add_paragraph("CGPA: 8.0 / 10", style="List Bullet")

    document.add_heading("SKILLS", level=1)
    document.add_paragraph("SQL, Python, Excel, Power BI, Agile/Scrum")

    path.parent.mkdir(parents=True, exist_ok=True)
    document.save(str(path))
    return path


def build_image_only_pdf(path: Path) -> Path:
    """A one-page PDF with a drawn rectangle and no text - stands in for a scanned resume."""
    import pymupdf as fitz

    document = fitz.open()
    page = document.new_page()
    page.draw_rect(fitz.Rect(50, 50, 500, 700), color=(0, 0, 0), fill=(0.9, 0.9, 0.9))
    path.parent.mkdir(parents=True, exist_ok=True)
    document.save(str(path))
    document.close()
    return path


def build_oversized_pdf(path: Path, pages: int = 5) -> Path:
    """A plain multi-page PDF with real text, for the page-count limit (M1-1: max 3 pages)."""
    import pymupdf as fitz

    document = fitz.open()
    for i in range(pages):
        page = document.new_page()
        page.insert_text((72, 72), f"Page {i + 1} of a long resume.")
    path.parent.mkdir(parents=True, exist_ok=True)
    document.save(str(path))
    document.close()
    return path
