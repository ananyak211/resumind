import { NextResponse } from "next/server";
import { z } from "zod";

import { defaultFileName, exportNative, exportTemplate, storeExportAndSign } from "@/lib/export";
import { createClient } from "@/lib/supabase/server";
import { resumeContentSchema } from "@/lib/types/resume-content";

const exportRequestSchema = z.object({
  format: z.enum(["docx", "pdf"]),
  template: z.enum(["classic", "modern", "compact"]).optional(),
  file_name: z.string().optional(),
});

// Export renders the document in headless Chromium (lib/doc/pdf.ts) for PDFs and page counts.
export const maxDuration = 60;

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** POST /api/versions/:id/export (PRD 16.5, M2 export dialog). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: versionId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = exportRequestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return errorResponse(422, "invalid_request", "That export request was not in the expected shape.");

  const { data: version, error: versionError } = await supabase.from("resume_versions").select("*").eq("id", versionId).maybeSingle();
  if (versionError || !version) return errorResponse(404, "not_found", "That version could not be found.");

  const { data: resume, error: resumeError } = await supabase.from("resumes").select("*").eq("id", version.resume_id).maybeSingle();
  if (resumeError || !resume) return errorResponse(404, "not_found", "The resume for that version could not be found.");

  const content = resumeContentSchema.parse(version.content);

  let job: { company: string | null; title: string | null } | null = null;
  if (version.job_id) {
    const { data } = await supabase.from("jobs").select("company, title").eq("id", version.job_id).maybeSingle();
    job = data;
  }

  try {
    const outcome =
      resume.mode === "native"
        ? await exportNativeFromStorage(supabase, resume, content, version.parent_version_id, body.data.format)
        : await exportTemplate(content, body.data.format, body.data.template);

    const url = await storeExportAndSign(supabase, user.id, versionId, body.data.format, outcome.bytesBase64);

    const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
    const fileName = body.data.file_name ?? defaultFileName(profile?.full_name ?? null, job?.company ?? null, job?.title ?? null, body.data.format);

    const autoCreatedApplicationId = version.kind === "tailored" && version.job_id ? await autoCreateApplication(supabase, user.id, version) : null;

    return NextResponse.json({ url, fileName, warnings: outcome.warnings, fidelity: outcome.fidelity, application_id: autoCreatedApplicationId });
  } catch (error) {
    return errorResponse(500, "export_failed", error instanceof Error ? error.message : "Could not export this resume.");
  }
}

/** M9-1: "auto-create an application (status Saved) when a tailored version is downloaded".
 * Idempotent per version - downloading the same tailored version twice doesn't create a
 * second application, since `version_id` already identifies which job/version this is for. */
async function autoCreateApplication(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  version: { id: string; job_id: string | null },
): Promise<string | null> {
  const { data: existing } = await supabase.from("applications").select("id").eq("version_id", version.id).maybeSingle();
  if (existing) return existing.id;

  const { data: application, error } = await supabase
    .from("applications")
    .insert({ user_id: userId, job_id: version.job_id, version_id: version.id, source: "export", status: "saved" })
    .select("id")
    .single();
  if (error || !application) return null;

  await supabase.from("application_events").insert({ application_id: application.id, from_status: null, to_status: "saved" });
  return application.id;
}

async function exportNativeFromStorage(
  supabase: Awaited<ReturnType<typeof createClient>>,
  resume: { original_path: string | null; user_id: string },
  content: ReturnType<typeof resumeContentSchema.parse>,
  parentVersionId: string | null,
  format: "docx" | "pdf",
) {
  if (!resume.original_path) throw new Error("This resume has no original file to export from.");

  const { data: originalFile, error: downloadError } = await supabase.storage.from("originals").download(resume.original_path);
  if (downloadError || !originalFile) throw new Error("Could not load the original file.");

  let parentContent = null;
  if (parentVersionId) {
    const { data: parent } = await supabase.from("resume_versions").select("content").eq("id", parentVersionId).maybeSingle();
    if (parent) parentContent = resumeContentSchema.parse(parent.content);
  }

  return exportNative(new Uint8Array(await originalFile.arrayBuffer()), content, parentContent, format);
}
