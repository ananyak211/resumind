"""Resumind document service - FastAPI app. PRD 16.1: python-docx (DOCX read/write), PyMuPDF
(PDF text), LibreOffice headless (DOCX -> PDF). Called by the Next.js app's Inngest functions
(parse, export), never directly by the browser.
"""

import base64
import json
import tempfile
from pathlib import Path

from fastapi import FastAPI, Form, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.ats_risks import AtsRisks, detect_ats_risks
from app.convert import ConversionFailed, docx_to_pdf_bytes, pdf_page_count
from app.cover_letter import master_font, render_cover_letter
from app.export import Change, apply_changes, check_fidelity
from app.models import ParseResult, ResumeContent
from app.parsing.docx_parser import parse_docx
from app.parsing.pdf_parser import parse_pdf
from app.templates import TemplateName, render_template
from app.validation import UploadRejected, validate_upload

app = FastAPI(title="Resumind document service")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.exception_handler(UploadRejected)
def handle_upload_rejected(request, exc: UploadRejected) -> JSONResponse:
    return JSONResponse(status_code=422, content={"error": {"code": exc.code, "message": exc.message}})


@app.exception_handler(ConversionFailed)
def handle_conversion_failed(request, exc: ConversionFailed) -> JSONResponse:
    return JSONResponse(status_code=422, content={"error": {"code": exc.code, "message": exc.message}})


@app.post("/parse", response_model=ParseResult)
async def parse(file: UploadFile) -> ParseResult:
    data = await file.read()
    suffix = Path(file.filename or "upload").suffix or ".bin"

    with tempfile.NamedTemporaryFile(suffix=suffix) as tmp:
        tmp.write(data)
        tmp.flush()
        path = Path(tmp.name)

        file_type = validate_upload(path, data)
        if file_type == "docx":
            return parse_docx(str(path))
        return parse_pdf(str(path))


class Fidelity(BaseModel):
    pages_before: int
    pages_after: int
    changed: bool


class ExportDocxResponse(BaseModel):
    docx_base64: str
    warnings: list
    fidelity: Fidelity


@app.post("/export-docx", response_model=ExportDocxResponse)
async def export_docx(file: UploadFile, changes: str = Form(...)) -> ExportDocxResponse:
    """M2-4: edits the uploaded DOCX in place at the given anchors. `changes` is a JSON array
    of {paragraph, text, bullet_id?} - an empty array is a valid "export with no changes" call,
    used by the round-trip fidelity test."""
    data = await file.read()
    parsed_changes = [Change(**c) for c in json.loads(changes)]

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        original_path = tmp_dir / "original.docx"
        original_path.write_bytes(data)
        output_path = tmp_dir / "export.docx"

        result = apply_changes(original_path, parsed_changes, output_path)
        pages_before, pages_after = check_fidelity(original_path, output_path)

        return ExportDocxResponse(
            docx_base64=base64.b64encode(output_path.read_bytes()).decode("ascii"),
            warnings=[w.model_dump() for w in result.warnings],
            fidelity=Fidelity(pages_before=pages_before, pages_after=pages_after, changed=pages_before != pages_after),
        )


class ExportPdfResponse(BaseModel):
    pdf_base64: str
    pages: int


@app.post("/export-pdf", response_model=ExportPdfResponse)
async def export_pdf(file: UploadFile) -> ExportPdfResponse:
    """M2-5: converts a DOCX (normally the output of /export-docx) to PDF so the two match."""
    data = await file.read()
    with tempfile.TemporaryDirectory() as tmp:
        docx_path = Path(tmp) / "export.docx"
        docx_path.write_bytes(data)
        pdf_bytes = docx_to_pdf_bytes(docx_path)
        return ExportPdfResponse(pdf_base64=base64.b64encode(pdf_bytes).decode("ascii"), pages=pdf_page_count(pdf_bytes))


class RenderTemplateRequest(BaseModel):
    content: ResumeContent
    template: TemplateName = "modern"
    font_name: str | None = None
    font_size_pt: float | None = None
    margin_in: float | None = None
    format: str = "docx"  # "docx" | "pdf"


class RenderTemplateResponse(BaseModel):
    docx_base64: str | None = None
    pdf_base64: str | None = None
    pages: int


@app.post("/render-template", response_model=RenderTemplateResponse)
async def render_template_route(body: RenderTemplateRequest) -> RenderTemplateResponse:
    """M2-6: template mode output (no original file to edit - built fresh each time from the
    content JSON, so editing and re-exporting is just calling this again)."""
    docx_bytes = render_template(
        body.content, body.template, body.font_name, body.font_size_pt, body.margin_in
    )
    if body.format == "pdf":
        with tempfile.TemporaryDirectory() as tmp:
            docx_path = Path(tmp) / "template.docx"
            docx_path.write_bytes(docx_bytes)
            pdf_bytes = docx_to_pdf_bytes(docx_path)
        return RenderTemplateResponse(pdf_base64=base64.b64encode(pdf_bytes).decode("ascii"), pages=pdf_page_count(pdf_bytes))

    with tempfile.TemporaryDirectory() as tmp:
        docx_path = Path(tmp) / "template.docx"
        docx_path.write_bytes(docx_bytes)
        pages = pdf_page_count(docx_to_pdf_bytes(docx_path))
    return RenderTemplateResponse(docx_base64=base64.b64encode(docx_bytes).decode("ascii"), pages=pages)


class RenderCoverLetterRequest(BaseModel):
    contact_name: str
    contact_line: str
    body_paragraphs: list[str]
    font_name: str | None = None
    font_size_pt: float | None = None
    margin_in: float = 1.0
    original_docx_base64: str | None = None  # M6-6: read the master's font from this, if given
    format: str = "docx"  # "docx" | "pdf"


class RenderCoverLetterResponse(BaseModel):
    docx_base64: str | None = None
    pdf_base64: str | None = None
    pages: int


@app.post("/render-cover-letter", response_model=RenderCoverLetterResponse)
async def render_cover_letter_route(body: RenderCoverLetterRequest) -> RenderCoverLetterResponse:
    """M6-6: cover letters are always built fresh (there's no anchored original to edit), using
    the master's own font when an original DOCX is given, so the two documents look related."""
    font_name, font_size_pt = body.font_name, body.font_size_pt
    if body.original_docx_base64 and (font_name is None or font_size_pt is None):
        with tempfile.NamedTemporaryFile(suffix=".docx") as tmp:
            tmp.write(base64.b64decode(body.original_docx_base64))
            tmp.flush()
            detected_name, detected_size = master_font(tmp.name)
            font_name = font_name or detected_name
            font_size_pt = font_size_pt or detected_size

    docx_bytes = render_cover_letter(body.contact_name, body.contact_line, body.body_paragraphs, font_name, font_size_pt, body.margin_in)

    with tempfile.TemporaryDirectory() as tmp:
        docx_path = Path(tmp) / "cover-letter.docx"
        docx_path.write_bytes(docx_bytes)
        pdf_bytes = docx_to_pdf_bytes(docx_path)
        pages = pdf_page_count(pdf_bytes)

    if body.format == "pdf":
        return RenderCoverLetterResponse(pdf_base64=base64.b64encode(pdf_bytes).decode("ascii"), pages=pages)
    return RenderCoverLetterResponse(docx_base64=base64.b64encode(docx_bytes).decode("ascii"), pages=pages)


@app.post("/ats-risks", response_model=AtsRisks)
async def ats_risks_route(file: UploadFile) -> AtsRisks:
    """M3-3: tables, images and header/footer content - only knowable from the original DOCX
    (PRD 16.1's doc service is the only thing that ever opens it). Module 3's analysis job
    calls this only for a native DOCX master; a PDF-sourced/template-mode master has no
    original DOCX to scan, so it skips this call entirely."""
    data = await file.read()
    with tempfile.NamedTemporaryFile(suffix=".docx") as tmp:
        tmp.write(data)
        tmp.flush()
        return detect_ats_risks(tmp.name)
