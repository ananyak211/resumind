"""PRD M1-4/M2-6: template mode output for PDF-sourced masters."""

import io

from docx import Document

from app.models import Anchor, Bullet, Contact, Entry, ResumeContent, Section
from app.templates import render_template


def _content() -> ResumeContent:
    return ResumeContent(
        contact=Contact(name="Jordan Lee", email="jordan@example.com", phone="", location="", links=[]),
        sections=[
            Section(
                id="sec_1",
                kind="experience",
                heading="Experience",
                order=1,
                entries=[
                    Entry(
                        id="ent_1",
                        title="Analyst",
                        org="Acme",
                        location="Remote",
                        start="2022",
                        end="present",
                        bullets=[
                            Bullet(
                                id="b_1",
                                text="Did a thing.",
                                anchor=Anchor(paragraph=0, runs=[0], style="Normal", line_budget_chars=90),
                            )
                        ],
                    )
                ],
            )
        ],
    )


def test_renders_every_template_without_error() -> None:
    for template in ("classic", "modern", "compact"):
        docx_bytes = render_template(_content(), template)
        document = Document(io.BytesIO(docx_bytes))
        text = "\n".join(p.text for p in document.paragraphs)
        assert "Jordan Lee" in text
        assert "EXPERIENCE" in text.upper()
        assert "Did a thing." in text


def test_honours_font_size_and_margin_overrides() -> None:
    from docx.shared import Inches

    docx_bytes = render_template(_content(), "modern", font_name="Arial", font_size_pt=12, margin_in=0.4)
    document = Document(io.BytesIO(docx_bytes))

    assert document.styles["Normal"].font.name == "Arial"
    assert document.styles["Normal"].font.size.pt == 12
    assert document.sections[0].left_margin == Inches(0.4)


def test_keeps_entries_and_bullets_in_order() -> None:
    docx_bytes = render_template(_content(), "classic")
    document = Document(io.BytesIO(docx_bytes))
    texts = [p.text for p in document.paragraphs if p.text]

    assert texts.index("Analyst, Acme, Remote  2022 – present") < texts.index("Did a thing.")
