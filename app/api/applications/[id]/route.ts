import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { applicationUpdateSchema } from "@/lib/types/tracker";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/applications/:id (PRD 16.5, M9-4): job details and JD, linked resume version,
 * cover letter, coverage %, interviews, and the status-change timeline - everything the
 * application drawer shows. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: application, error } = await supabase.from("applications").select("*").eq("id", id).maybeSingle();
  if (error || !application) return errorResponse(404, "not_found", "That application could not be found.");

  const [{ data: job }, { data: version }, { data: coverLetter }, { data: events }, { data: interviews }] = await Promise.all([
    supabase.from("jobs").select("*").eq("id", application.job_id).maybeSingle(),
    application.version_id
      ? supabase.from("resume_versions").select("id, label, coverage_before, coverage_after").eq("id", application.version_id).maybeSingle()
      : Promise.resolve({ data: null }),
    application.cover_letter_id
      ? supabase.from("cover_letters").select("id, tone, length").eq("id", application.cover_letter_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("application_events").select("*").eq("application_id", id).order("at", { ascending: true }),
    supabase.from("interviews").select("*").eq("application_id", id).order("scheduled_at", { ascending: true }),
  ]);

  return NextResponse.json({
    application,
    job,
    version,
    cover_letter: coverLetter,
    events: events ?? [],
    interviews: interviews ?? [],
  });
}

/** PATCH /api/applications/:id (M9-4): everything except status (see applicationUpdateSchema's
 * own comment - status changes go through PATCH /api/applications so the timeline is never
 * bypassed). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = applicationUpdateSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "Invalid input.");

  const { error } = await supabase.from("applications").update(parsed.data).eq("id", id);
  if (error) return errorResponse(500, "internal_error", "Could not update this application.");

  return NextResponse.json({ id, ...parsed.data });
}
