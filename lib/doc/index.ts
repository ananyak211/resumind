import "server-only";

import { detectAtsRisks as detectRisks } from "@/lib/doc/ats-risks";
import { docxPageCount, docxToPdf } from "@/lib/doc/convert";
import { masterFont, renderCoverLetterDocx } from "@/lib/doc/cover-letter";
import { applyChanges } from "@/lib/doc/export-docx";
import { parseDocx } from "@/lib/doc/parse-docx";
import { parsePdf } from "@/lib/doc/parse-pdf";
import { pdfPageCount } from "@/lib/doc/pdf";
import { renderTemplateDocx } from "@/lib/doc/templates";
import type {
  AtsRisksResponse,
  ExportDocxChange,
  ExportDocxResponse,
  ExportPdfResponse,
  ParseResponse,
  RenderCoverLetterRequest,
  RenderCoverLetterResponse,
  RenderTemplateRequest,
  RenderTemplateResponse,
} from "@/lib/doc/types";
import { validateUpload } from "@/lib/doc/validate";
import { resumeContentSchema, type ResumeContent } from "@/lib/types/resume-content";

export { DocError } from "@/lib/doc/errors";
export type * from "@/lib/doc/types";

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

/** Validates an upload (type sniffed from its bytes, size, pages, password, readable text) and
 * parses it: DOCX -> native mode with real anchors, PDF -> template mode. */
export async function parseResume(file: Uint8Array): Promise<ParseResponse> {
  const type = await validateUpload(file);
  return type === "docx" ? parseDocx(file) : parsePdf(file);
}

/** Edits the original DOCX in place at the given anchors, with a before/after page-count check. */
export async function exportDocx(original: Uint8Array, changes: ExportDocxChange[]): Promise<ExportDocxResponse> {
  const { docx, warnings } = await applyChanges(original, changes);
  const pagesBefore = await docxPageCount(original);
  const pagesAfter = docx === original ? pagesBefore : await docxPageCount(docx);
  return {
    docx_base64: toBase64(docx),
    warnings,
    fidelity: { pages_before: pagesBefore, pages_after: pagesAfter, changed: pagesBefore !== pagesAfter },
  };
}

export async function exportPdf(docx: Uint8Array): Promise<ExportPdfResponse> {
  const pdf = await docxToPdf(docx);
  return { pdf_base64: toBase64(pdf), pages: await pdfPageCount(pdf) };
}

export async function renderTemplate(body: RenderTemplateRequest): Promise<RenderTemplateResponse> {
  const docx = await renderTemplateDocx(body.content, body.template, {
    fontName: body.font_name,
    fontSizePt: body.font_size_pt,
    marginIn: body.margin_in,
  });
  const pdf = await docxToPdf(docx);
  const pages = await pdfPageCount(pdf);
  return body.format === "pdf" ? { pdf_base64: toBase64(pdf), pages } : { docx_base64: toBase64(docx), pages };
}

/** Cover letters use the master's own font when its original DOCX is given. */
export async function renderCoverLetter(body: RenderCoverLetterRequest): Promise<RenderCoverLetterResponse> {
  let fontName = body.font_name ?? null;
  let fontSizePt = body.font_size_pt ?? null;
  if (body.original_docx_base64 && (fontName === null || fontSizePt === null)) {
    const detected = await masterFont(new Uint8Array(Buffer.from(body.original_docx_base64, "base64")));
    fontName ||= detected.name;
    fontSizePt ||= detected.sizePt;
  }
  const docx = await renderCoverLetterDocx({
    contactName: body.contact_name,
    contactLine: body.contact_line,
    bodyParagraphs: body.body_paragraphs,
    fontName,
    fontSizePt,
    marginIn: body.margin_in,
  });
  const pdf = await docxToPdf(docx);
  const pages = await pdfPageCount(pdf);
  return body.format === "pdf" ? { pdf_base64: toBase64(pdf), pages } : { docx_base64: toBase64(docx), pages };
}

export async function detectAtsRisks(docx: Uint8Array): Promise<AtsRisksResponse> {
  return detectRisks(docx);
}

export function parseContentOrThrow(content: unknown): ResumeContent {
  return resumeContentSchema.parse(content);
}
