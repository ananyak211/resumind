import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { clarificationAnswerSchema } from "@/lib/types/tailoring";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** POST /api/clarifications/:id/answer (PRD 16.5, M4-20/M4-22): "No" leaves the requirement
 * Missing with no suggestion; "Yes" saves a user-confirmed fact from the answer's details. The
 * actual rewrite-from-the-answer (M4-21) and the "add to master too" prompt (M4-23) are a
 * follow-up once this fact exists - this route's job is only to record the answer and the
 * fact (PRD 7.7's clarifying "No" acceptance criterion holds either way). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const answer = clarificationAnswerSchema.safeParse(body);
  if (!answer.success) return errorResponse(422, "invalid_input", "A valid answer is required.");

  const { data: clarification, error: loadError } = await supabase.from("clarifications").select("*").eq("id", id).maybeSingle();
  if (loadError || !clarification) return errorResponse(404, "not_found", "That question could not be found.");

  if (!answer.data.answered) {
    const { error } = await supabase.from("clarifications").update({ status: "answered_no", answer: { answered: false } }).eq("id", id);
    if (error) return errorResponse(500, "internal_error", "Could not save your answer.");
    return NextResponse.json({ id, status: "answered_no" });
  }

  const { data: session } = await supabase.from("tailor_sessions").select("base_version_id").eq("id", clarification.session_id).single();
  const { data: version } = session
    ? await supabase.from("resume_versions").select("resume_id").eq("id", session.base_version_id).single()
    : { data: null };
  if (!version) return errorResponse(404, "not_found", "That tailoring session's resume could not be found.");

  const { what, where, when, result } = answer.data;
  const { data: fact, error: factError } = await supabase
    .from("facts")
    .insert({
      resume_id: version.resume_id,
      bullet_id: `clarification:${id}`, // not anchored to an existing bullet (M4-20's answer is new evidence, not a parsed line)
      type: "outcome",
      value: [what, where, when, result].filter(Boolean).join(" — "),
      source: "user_confirmed",
    })
    .select("id")
    .single();
  if (factError || !fact) return errorResponse(500, "internal_error", "Could not save this fact.");

  const { error: updateError } = await supabase
    .from("clarifications")
    .update({ status: "answered_yes", answer: answer.data, created_fact_id: fact.id })
    .eq("id", id);
  if (updateError) return errorResponse(500, "internal_error", "Could not save your answer.");

  return NextResponse.json({ id, status: "answered_yes", created_fact_id: fact.id });
}
