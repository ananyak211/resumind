import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { exportDocx, exportPdf, renderTemplate, type ExportDocxResponse, type RenderTemplateResponse } from "@/lib/doc-service";
import { diffBulletsAgainstParent } from "@/lib/resume-versions";
import type { ResumeContent } from "@/lib/types/resume-content";
import { ownerPath } from "@/lib/types/storage";

const SIGNED_URL_EXPIRY_SECONDS = 15 * 60; // PRD: "signed URLs that expire in 15 minutes"

export type ExportFormat = "docx" | "pdf";

export interface ExportOutcome {
  bytesBase64: string;
  warnings: ExportDocxResponse["warnings"];
  fidelity: ExportDocxResponse["fidelity"] | null;
}

/** M2-4/M2-5: for a DOCX-sourced master, edits the original in place and converts that same
 * file to PDF if asked - never regenerates from scratch. `changes` is only the bullets that
 * actually differ from the version's parent (see diffBulletsAgainstParent). */
export async function exportNative(
  originalBlob: Blob,
  originalFilename: string,
  content: ResumeContent,
  parentContent: ResumeContent | null,
  format: ExportFormat,
): Promise<ExportOutcome> {
  const changes = diffBulletsAgainstParent(content, parentContent);
  const docxResult = await exportDocx(originalBlob, originalFilename, changes);

  if (format === "docx") {
    return { bytesBase64: docxResult.docx_base64, warnings: docxResult.warnings, fidelity: docxResult.fidelity };
  }

  const docxBytes = Buffer.from(docxResult.docx_base64, "base64");
  const pdfResult = await exportPdf(new Blob([docxBytes]), "export.docx");
  return { bytesBase64: pdfResult.pdf_base64, warnings: docxResult.warnings, fidelity: docxResult.fidelity };
}

/** M1-4/M2-6: for a PDF-sourced master there's no original to edit - render fresh into one of
 * the 3 ATS-safe templates. */
export async function exportTemplate(
  content: ResumeContent,
  format: ExportFormat,
  template: "classic" | "modern" | "compact" = "modern",
): Promise<ExportOutcome> {
  const result: RenderTemplateResponse = await renderTemplate({ content, template, format });
  const bytesBase64 = format === "pdf" ? result.pdf_base64! : result.docx_base64!;
  return { bytesBase64, warnings: [], fidelity: null };
}

/** PRD M2-8: "Firstname-Lastname-Company-Role" (editable by the caller before this; this just
 * builds the default). Falls back gracefully when there's no linked job (a master export, not
 * a tailored one) or no name on file yet. */
export function defaultFileName(fullName: string | null, company: string | null, role: string | null, format: ExportFormat): string {
  const nameParts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  const first = nameParts[0] ?? "Resume";
  const last = nameParts.slice(1).join("-") || "Tailored";
  const parts = [first, last, company, role].filter((p): p is string => Boolean(p && p.trim()));
  const base = parts.length > 0 ? parts.join("-") : "Resume";
  return `${base}.${format}`.replace(/\s+/g, "-");
}

/** Uploads export bytes to the private "exports" bucket and returns a 15-minute signed URL. */
export async function storeExportAndSign(
  supabase: SupabaseClient,
  userId: string,
  versionId: string,
  format: ExportFormat,
  bytesBase64: string,
): Promise<string> {
  const bytes = Buffer.from(bytesBase64, "base64");
  const path = ownerPath(userId, `${versionId}.${format}`);
  const contentType = format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  const { error: uploadError } = await supabase.storage.from("exports").upload(path, bytes, { contentType, upsert: true });
  if (uploadError) throw new Error("Could not store the export.");

  const { data, error: signError } = await supabase.storage.from("exports").createSignedUrl(path, SIGNED_URL_EXPIRY_SECONDS);
  if (signError || !data) throw new Error("Could not create a download link.");

  return data.signedUrl;
}
