import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/**
 * GET /api/tailor-sessions/:id (PRD 16.5): the session's status, match report, suggestions and
 * clarifying questions - everything the `/tailor/[sessionId]` workspace renders.
 *
 * PRD 7.6 asks for this to stream over SSE as cards pass validation. The run-tailor-session job
 * instead generates the whole batch in one run and this route is polled (every few seconds by
 * the client) until `status` leaves "pending"/"matching" - a known simplification, not true
 * streaming; see that job's own comment.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: session, error } = await supabase.from("tailor_sessions").select("*").eq("id", id).maybeSingle();
  if (error || !session) return errorResponse(404, "not_found", "That tailoring session could not be found.");

  const [{ data: suggestions }, { data: clarifications }, { data: job }, { data: baseVersion }, { data: requirements }] = await Promise.all([
    supabase.from("suggestions").select("*").eq("session_id", id).order("created_at", { ascending: true }),
    supabase.from("clarifications").select("*").eq("session_id", id).order("created_at", { ascending: true }),
    supabase.from("jobs").select("*").eq("id", session.job_id).maybeSingle(),
    supabase.from("resume_versions").select("content").eq("id", session.base_version_id).maybeSingle(),
    supabase.from("job_requirements").select("id, text, kind, importance, keywords").eq("job_id", session.job_id),
  ]);

  return NextResponse.json({
    session,
    job,
    suggestions: suggestions ?? [],
    clarifications: clarifications ?? [],
    base_content: baseVersion?.content ?? null,
    requirements: requirements ?? [],
  });
}
