import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/job-recommendations (PRD 16.5, M8-3/M8-6): non-dismissed recommended jobs, ranked
 * by fit score, plus whether each one is already saved (has a linked application) so the
 * "Save" button can reflect that. `/jobs` renders recommended and saved jobs from this one
 * response rather than two separate fetches. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const [{ data: recommended, error }, { data: applications }] = await Promise.all([
    supabase.from("jobs").select("*").eq("source", "recommended").eq("dismissed", false),
    supabase.from("applications").select("job_id"),
  ]);
  if (error) return errorResponse(500, "internal_error", "Could not load your recommendations.");

  const savedJobIds = new Set((applications ?? []).map((a) => a.job_id));
  const sorted = [...(recommended ?? [])].sort((a, b) => (b.fit_report?.fit_score ?? 0) - (a.fit_report?.fit_score ?? 0));

  return NextResponse.json({
    recommendations: sorted.map((job) => ({ ...job, saved: savedJobIds.has(job.id) })),
  });
}
