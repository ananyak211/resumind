import { NextResponse } from "next/server";
import { z } from "zod";

import { inngest } from "@/lib/inngest";
import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const duplicateSchema = z.object({ job_id: z.uuid() });

/** POST /api/versions/:id/duplicate (PRD 16.5, M7-6): "Duplicate a tailored version to start a
 * new session for a similar job" - starts a fresh tailor_sessions row against the SAME base
 * master this version was built from (never the tailored version itself - tailoring always
 * starts from a master, M7-1) and the new job the caller names. Functionally the same as
 * POST /api/tailor-sessions; this route just looks up the base version for the caller. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = duplicateSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "A job is required.");

  const { data: version, error: loadError } = await supabase
    .from("resume_versions")
    .select("kind, parent_version_id")
    .eq("id", id)
    .maybeSingle();
  if (loadError || !version) return errorResponse(404, "not_found", "That version could not be found.");
  if (version.kind !== "tailored" || !version.parent_version_id) {
    return errorResponse(422, "not_tailored", "Only a tailored version can be duplicated into a new session.");
  }

  const { data: session, error: insertError } = await supabase
    .from("tailor_sessions")
    .insert({ user_id: user.id, base_version_id: version.parent_version_id, job_id: parsed.data.job_id, status: "pending" })
    .select("id")
    .single();
  if (insertError || !session) return errorResponse(500, "internal_error", "Could not start a new session.");

  await inngest.send({ name: "tailor-session/created", data: { sessionId: session.id, userId: user.id } });

  return NextResponse.json({ session_id: session.id }, { status: 201 });
}
