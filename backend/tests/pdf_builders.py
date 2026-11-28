"""Build small synthetic PDFs for the upload-conversion tests.

Generated at test time, same as tests/docx_builders.py, so the repo never stores real
resume content.
"""

from pathlib import Path

from reportlab.lib.pdfencrypt import StandardEncryption
from reportlab.pdfgen import canvas

LINES = (
    "Jordan Lee",
    "jordan@example.com",
    "Summary",
    "Backend engineer with 6 years of experience.",
    "Experience",
    "Senior Engineer, Acme Corp",
    "Led migration of billing service to Python 3.11.",
)


def build_text_pdf_resume(path: Path, lines: tuple[str, ...] = LINES) -> Path:
    pdf = canvas.Canvas(str(path), pagesize=(612, 792))
    y = 740
    for line in lines:
        pdf.drawString(72, y, line)
        y -= 20
    pdf.showPage()
    pdf.save()
    return path


def build_encrypted_pdf(path: Path) -> Path:
    pdf = canvas.Canvas(str(path), pagesize=(612, 792))
    pdf.drawString(72, 740, "Secret resume")
    pdf.setEncrypt(StandardEncryption(userPassword="secret", ownerPassword="owner"))
    pdf.showPage()
    pdf.save()
    return path


def build_image_only_pdf(path: Path) -> Path:
    """No extractable text at all — stands in for a scanned resume."""
    pdf = canvas.Canvas(str(path), pagesize=(612, 792))
    pdf.rect(100, 600, 200, 100, fill=1)
    pdf.showPage()
    pdf.save()
    return path
