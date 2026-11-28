"""Build small synthetic resumes covering the layouts the parser must handle.

These are generated at test time so the repo never stores real resume content.
"""

from pathlib import Path

from docx import Document
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls
from docx.shared import Pt
from docx.text.paragraph import Paragraph


def add_hyperlink(paragraph: Paragraph, text: str) -> None:
    xml = f'<w:hyperlink {nsdecls("w", "r")} r:id="rId999"><w:r><w:t>{text}</w:t></w:r></w:hyperlink>'
    paragraph._p.append(parse_xml(xml))


def _bold_line(document: Document, text: str) -> Paragraph:
    paragraph = document.add_paragraph()
    paragraph.add_run(text).bold = True
    return paragraph


def build_styled_resume(path: Path) -> Path:
    """Heading 1 sections, two roles, list-styled bullets, a hyperlink."""
    document = Document()
    document.add_paragraph("Jordan Lee", style="Title")
    contact = document.add_paragraph("jordan@example.com | ")
    add_hyperlink(contact, "example.com")
    document.add_heading("Summary", level=1)
    document.add_paragraph("Backend engineer with 6 years of experience.")
    document.add_heading("Experience", level=1)
    _bold_line(document, "Senior Engineer, Acme Corp")
    document.add_paragraph("2021 - Present")
    first = document.add_paragraph("Led migration of ", style="List Bullet")
    first.add_run("billing").bold = True
    first.add_run(" service to Python 3.11.")
    document.add_paragraph("Cut p95 latency by 40%.", style="List Bullet")
    _bold_line(document, "Engineer, Beta Ltd")
    document.add_paragraph("Built internal reporting tools.", style="List Bullet")
    document.add_heading("Education", level=1)
    document.add_paragraph("BSc Computer Science, State University")
    document.add_heading("Skills", level=1)
    document.add_paragraph("Python, FastAPI, PostgreSQL")
    document.add_heading("Projects", level=1)
    document.add_paragraph("Open-source CLI for log parsing.", style="List Bullet")
    document.save(str(path))
    return path


def build_text_heading_resume(path: Path) -> Path:
    """No heading styles: sections are bold or all-caps lines; glyph bullets."""
    document = Document()
    document.add_paragraph("Sam Rivera")
    _bold_line(document, "Work History")
    _bold_line(document, "Data Analyst, Gamma Inc")
    document.add_paragraph("• Automated weekly KPI reports.")
    document.add_paragraph("- Maintained dbt models.")
    document.add_paragraph("EDUCATION")
    document.add_paragraph("MSc Statistics")
    document.add_paragraph("Skills:")
    document.add_paragraph("SQL, Python, Tableau")
    document.add_paragraph("Skills: listed inline should stay content")
    document.save(str(path))
    return path


def build_table_resume(path: Path) -> Path:
    """Two-column table layout with a merged cell spanning both rows."""
    document = Document()
    document.add_paragraph("Alex Chen")
    table = document.add_table(rows=2, cols=2)
    sidebar = table.cell(0, 0).merge(table.cell(1, 0))
    sidebar.paragraphs[0].text = "Skills"
    sidebar.paragraphs[0].runs[0].bold = True
    sidebar.add_paragraph("Go, Kubernetes")
    main = table.cell(0, 1)
    main.paragraphs[0].text = "Experience"
    main.paragraphs[0].runs[0].bold = True
    main.add_paragraph("Platform Engineer, Delta Co").runs[0].bold = True
    main.add_paragraph("Ran on-call rotation.", style="List Bullet")
    lower = table.cell(1, 1)
    lower.paragraphs[0].text = "Education"
    lower.paragraphs[0].runs[0].bold = True
    lower.add_paragraph("BEng Software Engineering")
    document.save(str(path))
    return path


def build_heading2_roles_resume(path: Path) -> Path:
    """Job titles use Heading 2 under a Heading 1 section."""
    document = Document()
    document.add_heading("Professional Experience", level=1)
    document.add_heading("Product Manager, Epsilon", level=2)
    document.add_paragraph("Shipped onboarding redesign.", style="List Bullet")
    document.add_heading("Associate PM, Zeta", level=2)
    document.add_paragraph("Ran user interviews.", style="List Bullet")
    document.add_heading("Certifications", level=1)
    document.add_paragraph("PMP")
    document.save(str(path))
    return path


def build_ambiguous_resume(path: Path) -> Path:
    """Headings the parser must flag instead of guessing."""
    document = Document()
    document.add_paragraph("Taylor Kim")
    document.add_heading("Leadership Philosophy", level=1)
    document.add_paragraph("I believe in clear written goals.")
    document.add_heading("Education & Skills", level=1)
    document.add_paragraph("BA Economics; Excel")
    document.add_heading("Experience", level=1)
    document.add_paragraph("Analyst, Eta Partners, 2019 - 2023")
    document.add_paragraph("Built pricing models for clients.")
    document.save(str(path))
    return path


def build_unstructured_resume(path: Path) -> Path:
    """No headings at all."""
    document = Document()
    document.add_paragraph("Morgan Diaz")
    document.add_paragraph("Worked at Theta for five years building dashboards.")
    paragraph = document.add_paragraph("Comfortable with SQL and Looker.")
    paragraph.runs[0].font.size = Pt(11)
    document.save(str(path))
    return path


def build_field_resume(path: Path) -> Path:
    """A bullet whose runs include a PAGE field, which plain text edits would destroy."""
    document = Document()
    document.add_heading("Experience", level=1)
    document.add_paragraph("Engineer, Iota")
    document.add_paragraph("Wrote the deployment runbook.", style="List Bullet")
    field = document.add_paragraph("Page ", style="List Bullet")
    for xml in (
        f'<w:r {nsdecls("w")}><w:fldChar w:fldCharType="begin"/></w:r>',
        f'<w:r {nsdecls("w")}><w:instrText>PAGE</w:instrText></w:r>',
        f'<w:r {nsdecls("w")}><w:fldChar w:fldCharType="end"/></w:r>',
    ):
        field._p.append(parse_xml(xml))
    field.add_run(" of the runbook.")
    document.add_paragraph("Automated certificate renewal.", style="List Bullet")
    document.save(str(path))
    return path


ALL_BUILDERS = (
    build_styled_resume,
    build_text_heading_resume,
    build_table_resume,
    build_heading2_roles_resume,
    build_ambiguous_resume,
    build_unstructured_resume,
    build_field_resume,
)
