import { NextResponse } from "next/server";

import { diffVersionAgainstBase } from "@/lib/versions/diff";
import { createClient } from "@/lib/supabase/server";
import type { ResumeContent } from "@/lib/types/resume-content";
import { versionRenameSchema } from "@/lib/types/resume";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/versions/:id (PRD 16.5, M7-4/M7-5): the version itself, its lineage (base master,
 * job, session), a bullet-level diff against that base, the session's accepted suggestions
 * with reasons and cited facts, the JD, and any linked cover letter or application. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: version, error } = await supabase.from("resume_versions").select("*").eq("id", id).maybeSingle();
  if (error || !version) return errorResponse(404, "not_found", "That version could not be found.");

  const [{ data: baseVersion }, { data: job }, { data: suggestions }, { data: coverLetter }, { data: application }] = await Promise.all([
    version.parent_version_id
      ? supabase.from("resume_versions").select("content").eq("id", version.parent_version_id).maybeSingle()
      : Promise.resolve({ data: null }),
    version.job_id ? supabase.from("jobs").select("*").eq("id", version.job_id).maybeSingle() : Promise.resolve({ data: null }),
    version.session_id
      ? supabase.from("suggestions").select("*").eq("session_id", version.session_id).in("status", ["accepted", "edited"])
      : Promise.resolve({ data: null }),
    supabase.from("cover_letters").select("*").eq("version_id", id).maybeSingle(),
    supabase.from("applications").select("*").eq("version_id", id).maybeSingle(),
  ]);

  const diff = baseVersion ? diffVersionAgainstBase(baseVersion.content as ResumeContent, version.content as ResumeContent) : [];

  return NextResponse.json({
    version,
    job,
    diff,
    suggestions: suggestions ?? [],
    cover_letter: coverLetter,
    application,
  });
}

/** PATCH /api/versions/:id (M7-2's "Rename" action): the one mutation 0020 allows on a
 * resume_versions row - the database trigger itself refuses any other column, so this route
 * doesn't need to re-check that; a malformed request would just come back as a 500 from
 * Postgres, not silently succeed. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = versionRenameSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "A label is required.");

  const { error } = await supabase.from("resume_versions").update({ label: parsed.data.label }).eq("id", id);
  if (error) return errorResponse(500, "internal_error", "Could not rename this version.");

  return NextResponse.json({ id, label: parsed.data.label });
}

/** DELETE /api/versions/:id (PRD 16.5, M7-8): removes the version's files, then the row. Any
 * application still pointing at it gets a "version deleted" note first - the foreign key
 * itself is `on delete set null` (0012_applications.sql), so the link clears automatically,
 * but that alone would leave no record that a version used to be there. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: version } = await supabase.from("resume_versions").select("docx_path, pdf_path").eq("id", id).maybeSingle();
  if (!version) return errorResponse(404, "not_found", "That version could not be found.");

  const { data: linkedApplications } = await supabase.from("applications").select("id, notes").eq("version_id", id);
  for (const application of linkedApplications ?? []) {
    const note = "[version deleted]";
    const notes = application.notes ? `${application.notes}\n${note}` : note;
    await supabase.from("applications").update({ notes }).eq("id", application.id);
  }

  const paths = [version.docx_path, version.pdf_path].filter((p): p is string => Boolean(p));
  if (paths.length > 0) await supabase.storage.from("versions").remove(paths);

  const { error } = await supabase.from("resume_versions").delete().eq("id", id);
  if (error) return errorResponse(500, "internal_error", "Could not delete this version.");

  return NextResponse.json({ id, deleted: true });
}
