import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { applicationCreateSchema, applicationStatusChangeSchema } from "@/lib/types/tracker";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/applications (PRD 16.5, M9-3): every application, joined with its job - what both
 * the Kanban board and the table view render. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data, error } = await supabase
    .from("applications")
    .select("*, jobs(id, title, company, location)")
    .order("created_at", { ascending: false });
  if (error) return errorResponse(500, "internal_error", "Could not load your applications.");

  return NextResponse.json({ applications: data ?? [] });
}

/** POST /api/applications (PRD 16.5, M9-1/M9-5): manual add (an existing saved job, a pasted
 * JD, or just company/role), or the automatic "Saved" row Module 2's export route creates when
 * a tailored version is downloaded (M9-1) - both paths insert the same shape, just with a
 * different `source`. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = applicationCreateSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", parsed.error.issues[0]?.message ?? "Invalid input.");
  const input = parsed.data;

  let jobId = input.job_id ?? null;
  if (!jobId) {
    const rawText = input.raw_text || [input.title, input.company].filter(Boolean).join(" at ") || "Manually added application";
    const { data: job, error: jobError } = await supabase
      .from("jobs")
      .insert({ user_id: user.id, raw_text: rawText, title: input.title ?? null, company: input.company ?? null, source: "manual" })
      .select("id")
      .single();
    if (jobError || !job) return errorResponse(500, "internal_error", "Could not save this job.");
    jobId = job.id;
  }

  const { data: application, error } = await supabase
    .from("applications")
    .insert({ user_id: user.id, job_id: jobId, version_id: input.version_id ?? null, source: input.source ?? "manual", status: "saved" })
    .select("*")
    .single();
  if (error || !application) return errorResponse(500, "internal_error", "Could not create this application.");

  await supabase.from("application_events").insert({ application_id: application.id, from_status: null, to_status: "saved" });

  return NextResponse.json({ application }, { status: 201 });
}

/** PATCH /api/applications (PRD M9-2): a status change, with the timeline row written in the
 * same request - never left to a separate client-side call that could be skipped. */
export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = applicationStatusChangeSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "A valid application id and status are required.");

  const { data: application } = await supabase.from("applications").select("status").eq("id", parsed.data.id).maybeSingle();
  if (!application) return errorResponse(404, "not_found", "That application could not be found.");

  const { error: updateError } = await supabase.from("applications").update({ status: parsed.data.status }).eq("id", parsed.data.id);
  if (updateError) return errorResponse(500, "internal_error", "Could not update this application.");

  await supabase
    .from("application_events")
    .insert({ application_id: parsed.data.id, from_status: application.status, to_status: parsed.data.status });

  return NextResponse.json({ id: parsed.data.id, status: parsed.data.status });
}
