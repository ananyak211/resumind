import { NextResponse } from "next/server";

import { inngest } from "@/lib/inngest";
import { createClient } from "@/lib/supabase/server";
import { jobCreateSchema } from "@/lib/types/job";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/jobs: the user's saved jobs, newest first - used wherever a "pick a saved job"
 * selector is needed (M6-1's cover letter form, M7-6's duplicate-for-a-similar-job). */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data, error } = await supabase
    .from("jobs")
    .select("id, title, company, created_at")
    .order("created_at", { ascending: false });
  if (error) return errorResponse(500, "internal_error", "Could not load your jobs.");

  return NextResponse.json({ jobs: data ?? [] });
}

/** POST /api/jobs (PRD 16.5, M4-1): stores the pasted JD and starts its analysis job (P2).
 * `/tailor/new` polls GET /api/jobs/:id until `parsed` is set, the same pattern Module 1 uses
 * for parse status. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = jobCreateSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(422, "invalid_input", parsed.error.issues[0]?.message ?? "Invalid job description.");
  }

  const { data: job, error } = await supabase
    .from("jobs")
    .insert({
      user_id: user.id,
      raw_text: parsed.data.raw_text,
      title: parsed.data.title ?? null,
      company: parsed.data.company ?? null,
      url: parsed.data.url ?? null,
      source: "manual",
    })
    .select("id")
    .single();
  if (error || !job) return errorResponse(500, "internal_error", "Could not save this job.");

  await inngest.send({ name: "job/created", data: { jobId: job.id, userId: user.id } });

  return NextResponse.json({ id: job.id }, { status: 201 });
}
