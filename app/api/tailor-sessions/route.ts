import { NextResponse } from "next/server";
import { z } from "zod";

import { inngest } from "@/lib/inngest";
import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const createSchema = z.object({ base_version_id: z.uuid(), job_id: z.uuid() });

/** POST /api/tailor-sessions (PRD 16.5, M4-5/17.1): starts a session against a base master
 * version and a job, and hands off matching/suggestion generation to the run-tailor-session
 * Inngest job. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "A base resume version and a job are required.");

  const { data: session, error } = await supabase
    .from("tailor_sessions")
    .insert({ user_id: user.id, base_version_id: parsed.data.base_version_id, job_id: parsed.data.job_id, status: "pending" })
    .select("id")
    .single();
  if (error || !session) return errorResponse(500, "internal_error", "Could not start this tailoring session.");

  await inngest.send({ name: "tailor-session/created", data: { sessionId: session.id, userId: user.id } });

  return NextResponse.json({ id: session.id }, { status: 201 });
}
