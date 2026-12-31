import { NextResponse } from "next/server";
import { z } from "zod";

import { splitParagraphsHtml } from "@/lib/cover-letters/html";
import { renderCoverLetter } from "@/lib/doc";
import { createClient } from "@/lib/supabase/server";
import { ownerPath } from "@/lib/types/storage";
import type { ResumeContent } from "@/lib/types/resume-content";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const exportSchema = z.object({ format: z.enum(["docx", "pdf"]) });

// Rendering runs headless Chromium (lib/doc/pdf.ts) for the PDF and the page count.
export const maxDuration = 60;
const SIGNED_URL_EXPIRY_SECONDS = 15 * 60; // PRD: signed URLs expire in 15 minutes

/** POST /api/cover-letters/:id/export (PRD 16.5, M6-6): always rendered fresh - the DOCX/PDF
 * uses the master's font (read from the original DOCX, when there is one) and the master's
 * contact header, same as Module 2's template mode for a PDF-sourced master. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = exportSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "A valid format is required.");

  const { data: coverLetter } = await supabase.from("cover_letters").select("*").eq("id", id).maybeSingle();
  if (!coverLetter?.content) return errorResponse(404, "not_found", "That cover letter could not be found.");

  const { data: version } = coverLetter.version_id
    ? await supabase.from("resume_versions").select("content, resume_id").eq("id", coverLetter.version_id).maybeSingle()
    : { data: null };
  const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const { data: resume } = version
    ? await supabase.from("resumes").select("source_format, original_path").eq("id", version.resume_id).maybeSingle()
    : { data: null };

  const contact = (version?.content as ResumeContent | undefined)?.contact;
  const contactLine = contact ? [contact.email, contact.phone, contact.location, ...contact.links].filter(Boolean).join(" | ") : "";

  let originalDocxBase64: string | undefined;
  if (resume?.source_format === "docx" && resume.original_path) {
    const { data: fileData } = await supabase.storage.from("originals").download(resume.original_path);
    if (fileData) originalDocxBase64 = Buffer.from(await fileData.arrayBuffer()).toString("base64");
  }

  let result: Awaited<ReturnType<typeof renderCoverLetter>>;
  try {
    result = await renderCoverLetter({
      contact_name: profile?.full_name ?? contact?.name ?? "",
      contact_line: contactLine,
      body_paragraphs: splitParagraphsHtml(coverLetter.content),
      original_docx_base64: originalDocxBase64,
      format: parsed.data.format,
    });
  } catch {
    return errorResponse(500, "export_failed", "Could not export this cover letter. Try again.");
  }

  const bytesBase64 = parsed.data.format === "pdf" ? result.pdf_base64! : result.docx_base64!;
  const bytes = Buffer.from(bytesBase64, "base64");
  const path = ownerPath(user.id, `${id}.${parsed.data.format}`);
  const contentType = parsed.data.format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  const { error: uploadError } = await supabase.storage.from("cover-letters").upload(path, bytes, { contentType, upsert: true });
  if (uploadError) return errorResponse(500, "internal_error", "Could not store this export.");

  const { data: signed, error: signError } = await supabase.storage.from("cover-letters").createSignedUrl(path, SIGNED_URL_EXPIRY_SECONDS);
  if (signError || !signed) return errorResponse(500, "internal_error", "Could not create a download link.");

  const pathColumn = parsed.data.format === "pdf" ? "pdf_path" : "docx_path";
  await supabase.from("cover_letters").update({ [pathColumn]: path }).eq("id", id);

  return NextResponse.json({ url: signed.signedUrl, fileName: `cover-letter.${parsed.data.format}`, pages: result.pages });
}
