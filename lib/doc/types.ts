import type { ParseWarning, ResumeContent } from "@/lib/types/resume-content";

export interface ParseResponse {
  content: ResumeContent;
  mode: "native" | "template";
  warnings: ParseWarning[];
}

export interface ExportDocxChange {
  paragraph: number;
  text: string;
  bullet_id?: string;
}

export interface ExportWarning {
  paragraph: number;
  bullet_id: string | null;
  applied: boolean;
  message: string;
}

export interface ExportDocxResponse {
  docx_base64: string;
  warnings: ExportWarning[];
  fidelity: { pages_before: number; pages_after: number; changed: boolean };
}

export interface ExportPdfResponse {
  pdf_base64: string;
  pages: number;
}

export type TemplateName = "classic" | "modern" | "compact";

export interface RenderTemplateRequest {
  content: ResumeContent;
  template: TemplateName;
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

export interface AtsRisksResponse {
  has_tables: boolean;
  has_images: boolean;
  has_header_footer_content: boolean;
}
