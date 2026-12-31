import { NextResponse } from "next/server";
import { z } from "zod";

import { llmErrorToResponse } from "@/lib/llm/error-response";
import { saveNewMasterVersion, withBulletText } from "@/lib/resume-versions";
import { createClient } from "@/lib/supabase/server";
import type { ResumeContent } from "@/lib/types/resume-content";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const applySchema = z.object({
  context_type: z.enum(["resume", "tailor_session"]),
  context_id: z.uuid(),
  bullet_id: z.string().min(1),
  original: z.string(),
  proposed: z.string().min(1),
  reason: z.string(),
  cited_fact_ids: z.array(z.string()),
});

/**
 * POST /api/assistant/apply (M5-3's Accept action): applies one already-validated proposed
 * change. In the master editor (context_type "resume") that's a new master version, same as
 * any other edit (M2-3). In the tailoring workspace ("tailor_session") there's no separate
 * "assistant edit" concept in the data model - it becomes an accepted `suggestions` row on
 * that session, so it shows up in the workspace's existing Suggestions tab and counts toward
 * the tailored version the same way a Module 4 suggestion would.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = applySchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "A valid proposed change is required.");
  const input = parsed.data;

  if (input.context_type === "resume") {
    const { data: resume } = await supabase.from("resumes").select("current_master_version_id").eq("id", input.context_id).maybeSingle();
    if (!resume?.current_master_version_id) return errorResponse(404, "not_found", "That resume could not be found.");

    const { data: version } = await supabase.from("resume_versions").select("content").eq("id", resume.current_master_version_id).single();
    if (!version) return errorResponse(404, "not_found", "That resume's current version could not be found.");

    const updated = withBulletText(version.content as ResumeContent, input.bullet_id, input.proposed);
    try {
      const result = await saveNewMasterVersion(supabase, input.context_id, user.id, updated);
      return NextResponse.json({ applied_to: "resume", version_id: result.versionId });
    } catch (err) {
      return llmErrorToResponse(err) ?? errorResponse(500, "internal_error", "Could not save this change.");
    }
  }

  const { data: session } = await supabase.from("tailor_sessions").select("id").eq("id", input.context_id).maybeSingle();
  if (!session) return errorResponse(404, "not_found", "That tailoring session could not be found.");

  const { data: suggestion, error } = await supabase
    .from("suggestions")
    .insert({
      session_id: session.id,
      bullet_id: input.bullet_id,
      requirement_ids: [],
      original_text: input.original,
      proposed_text: input.proposed,
      cited_fact_ids: input.cited_fact_ids,
      reason: input.reason,
      validation: { status: "pass", source: "assistant" },
      status: "accepted",
      decided_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !suggestion) return errorResponse(500, "internal_error", "Could not save this change.");

  return NextResponse.json({ applied_to: "tailor_session", suggestion_id: suggestion.id });
}
