"""Template mode (PRD M1-4, M2-6): for a PDF-sourced master, there's no original DOCX to edit
in place, so the editable/exportable output is built fresh into one of 3 ATS-safe templates.
Font, size and margin are all overridable - the template just sets sensible defaults.
"""

from typing import Literal

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt

from app.models import ResumeContent

TemplateName = Literal["classic", "modern", "compact"]


class TemplateDefaults:
    def __init__(self, font_name: str, font_size_pt: float, margin_in: float, heading_upper: bool) -> None:
        self.font_name = font_name
        self.font_size_pt = font_size_pt
        self.margin_in = margin_in
        self.heading_upper = heading_upper


TEMPLATES: dict[TemplateName, TemplateDefaults] = {
    "classic": TemplateDefaults(font_name="Georgia", font_size_pt=11, margin_in=1.0, heading_upper=True),
    "modern": TemplateDefaults(font_name="Calibri", font_size_pt=10.5, margin_in=0.75, heading_upper=True),
    "compact": TemplateDefaults(font_name="Calibri", font_size_pt=9.5, margin_in=0.5, heading_upper=False),
}


def render_template(
    content: ResumeContent,
    template: TemplateName = "modern",
    font_name: str | None = None,
    font_size_pt: float | None = None,
    margin_in: float | None = None,
) -> bytes:
    import io

    defaults = TEMPLATES[template]
    resolved_font = font_name or defaults.font_name
    resolved_size = font_size_pt or defaults.font_size_pt
    resolved_margin = margin_in if margin_in is not None else defaults.margin_in

    document = Document()
    section = document.sections[0]
    section.top_margin = section.bottom_margin = Inches(resolved_margin)
    section.left_margin = section.right_margin = Inches(resolved_margin)

    normal = document.styles["Normal"]
    normal.font.name = resolved_font
    normal.font.size = Pt(resolved_size)

    contact = content.contact
    if contact.name:
        name_p = document.add_paragraph()
        name_p.alignment = WD_ALIGN_PARAGRAPH.CENTER if template != "classic" else WD_ALIGN_PARAGRAPH.LEFT
        run = name_p.add_run(contact.name)
        run.bold = True
        run.font.size = Pt(resolved_size + 6)

    contact_line = " | ".join(filter(None, [contact.email, contact.phone, contact.location, *contact.links]))
    if contact_line:
        line_p = document.add_paragraph(contact_line)
        if template != "classic":
            line_p.alignment = WD_ALIGN_PARAGRAPH.CENTER

    for section_data in sorted(content.sections, key=lambda s: s.order):
        heading_text = section_data.heading.upper() if defaults.heading_upper else section_data.heading
        heading_p = document.add_paragraph()
        heading_run = heading_p.add_run(heading_text)
        heading_run.bold = True
        heading_run.font.size = Pt(resolved_size + 1)
        heading_p.paragraph_format.space_before = Pt(resolved_size * 0.8)
        heading_p.paragraph_format.space_after = Pt(2)

        for entry in section_data.entries:
            header_parts = [p for p in (entry.title, entry.org, entry.location) if p]
            dates = " – ".join(p for p in (entry.start, entry.end) if p)
            if header_parts or dates:
                header_p = document.add_paragraph()
                if header_parts:
                    header_p.add_run(", ".join(header_parts)).bold = True
                if dates:
                    header_p.add_run(f"  {dates}")
                header_p.paragraph_format.space_after = Pt(1)

            for bullet in entry.bullets:
                bullet_p = document.add_paragraph(bullet.text, style="List Bullet")
                bullet_p.paragraph_format.space_after = Pt(1)

    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()
