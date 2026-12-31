import "server-only";

import { resumeContentSchema, type ParseWarning, type ResumeContent } from "@/lib/types/resume-content";

/** Thin client for the Python document service (services/doc, PRD 16.1). Only Inngest
 * functions and route handlers call this - never the browser directly. */

const BASE_URL = process.env.DOC_SERVICE_URL ?? "http://localhost:8001";

export class DocServiceError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, init);
  } catch {
    throw new DocServiceError("doc_service_unreachable", "Could not reach the document service.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new DocServiceError(body?.error?.code ?? "doc_service_error", body?.error?.message ?? "Document service error.");
  }
  return body as T;
}

export interface ParseResponse {
  content: ResumeContent;
  mode: "native" | "template";
  warnings: ParseWarning[];
}

export async function parseResume(file: Blob, filename: string): Promise<ParseResponse> {
  const form = new FormData();
  form.append("file", file, filename);
  return request<ParseResponse>("/parse", { method: "POST", body: form });
}

export interface ExportDocxChange {
  paragraph: number;
  text: string;
  bullet_id?: string;
}

export interface ExportDocxResponse {
  docx_base64: string;
  warnings: { paragraph: number; bullet_id: string | null; applied: boolean; message: string }[];
  fidelity: { pages_before: number; pages_after: number; changed: boolean };
}

export async function exportDocx(file: Blob, filename: string, changes: ExportDocxChange[]): Promise<ExportDocxResponse> {
  const form = new FormData();
  form.append("file", file, filename);
  form.append("changes", JSON.stringify(changes));
  return request<ExportDocxResponse>("/export-docx", { method: "POST", body: form });
}

export interface ExportPdfResponse {
  pdf_base64: string;
  pages: number;
}

export async function exportPdf(file: Blob, filename: string): Promise<ExportPdfResponse> {
  const form = new FormData();
  form.append("file", file, filename);
  return request<ExportPdfResponse>("/export-pdf", { method: "POST", body: form });
}

export interface RenderTemplateRequest {
  content: ResumeContent;
  template: "classic" | "modern" | "compact";
  font_name?: string;
  font_size_pt?: number;
  margin_in?: number;
  format: "docx" | "pdf";
}

export interface RenderTemplateResponse {
  docx_base64?: string;
  pdf_base64?: string;
  pages: number;
}

export async function renderTemplate(body: RenderTemplateRequest): Promise<RenderTemplateResponse> {
  return request<RenderTemplateResponse>("/render-template", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export interface RenderCoverLetterRequest {
  contact_name: string;
  contact_line: string;
  body_paragraphs: string[];
  font_name?: string;
  font_size_pt?: number;
  margin_in?: number;
  original_docx_base64?: string;
  format: "docx" | "pdf";
}

export interface RenderCoverLetterResponse {
  docx_base64?: string;
  pdf_base64?: string;
  pages: number;
}

/** M6-6: cover letters are always rendered fresh (there's no anchored original to edit). */
export async function renderCoverLetter(body: RenderCoverLetterRequest): Promise<RenderCoverLetterResponse> {
  return request<RenderCoverLetterResponse>("/render-cover-letter", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export interface AtsRisksResponse {
  has_tables: boolean;
  has_images: boolean;
  has_header_footer_content: boolean;
}

/** M3-3: tables, images, header/footer content - only the original DOCX can show these. */
export async function detectAtsRisks(file: Blob, filename: string): Promise<AtsRisksResponse> {
  const form = new FormData();
  form.append("file", file, filename);
  return request<AtsRisksResponse>("/ats-risks", { method: "POST", body: form });
}

/** Validates a doc service response's content against the Zod schema before it's trusted
 * anywhere else in the app - the Python service is a different codebase; this is the seam
 * where its output becomes a type-checked value on this side. */
export function parseContentOrThrow(content: unknown): ResumeContent {
  return resumeContentSchema.parse(content);
}
