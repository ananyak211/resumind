import { NextResponse } from "next/server";

import { scoreFromIssues } from "@/lib/analysis/score";
import { triggerAnalysis } from "@/lib/inngest/functions/run-analysis";
import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** POST /api/resumes/:id/analysis (PRD 16.5, M3-7): "Analyse my resume" / "Re-analyse". Runs
 * async (the same Inngest job saveNewMasterVersion also triggers) - the client polls GET. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: resume } = await supabase.from("resumes").select("id").eq("id", id).maybeSingle();
  if (!resume) return errorResponse(404, "not_found", "That resume could not be found.");

  await triggerAnalysis(id, user.id);
  return NextResponse.json({ started: true });
}

/** GET /api/resumes/:id/analysis: issues grouped by status, the current score (computed from
 * Active issues - M3-1), and whether analysis has ever run (the empty state, PRD 6 "States"). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: resume, error: resumeError } = await supabase.from("resumes").select("last_analyzed_at").eq("id", id).maybeSingle();
  if (resumeError || !resume) return errorResponse(404, "not_found", "That resume could not be found.");

  const { data: issues, error } = await supabase.from("analysis_issues").select("*").eq("resume_id", id).order("created_at", { ascending: true });
  if (error) return errorResponse(500, "internal_error", "Could not load the analysis for this resume.");

  const score = scoreFromIssues((issues ?? []).filter((i) => i.status === "active"));

  return NextResponse.json({ issues: issues ?? [], score, has_run: resume.last_analyzed_at !== null, last_analyzed_at: resume.last_analyzed_at });
}
