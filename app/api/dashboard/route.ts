import { NextResponse } from "next/server";

import { scoreFromIssues } from "@/lib/analysis/score";
import { needsFollowUpReminder } from "@/lib/tracker/reminders";
import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/**
 * GET /api/dashboard (PRD 3.4): everything the dashboard needs in one request - the master
 * resume card (with its analysis score, M3-"show the score on the dashboard master card"),
 * the 5 most recent tailored versions, an applications-by-status count, and interviews in the
 * next 7 days (M9's "Upcoming"). Not in the PRD 16.5 API table, added because composing this
 * screen from five separate round trips client-side would be slower and messier than one
 * server-side aggregate - the same judgement call as GET /api/jobs earlier.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: resumes } = await supabase.from("resumes").select("*").order("created_at", { ascending: false }).limit(1);
  const resume = resumes?.[0] ?? null;

  let score: number | null = null;
  if (resume?.last_analyzed_at) {
    const { data: activeIssues } = await supabase.from("analysis_issues").select("severity").eq("resume_id", resume.id).eq("status", "active");
    score = scoreFromIssues(activeIssues ?? []);
  }

  const { data: recentVersions } = await supabase
    .from("resume_versions")
    .select("id, label, coverage_before, coverage_after, created_at, jobs(company, title)")
    .eq("kind", "tailored")
    .order("created_at", { ascending: false })
    .limit(5);

  const now = new Date();

  const { data: applications } = await supabase.from("applications").select("status, applied_on, created_at");
  const applicationCounts: Record<string, number> = {};
  let followUpCount = 0;
  for (const app of applications ?? []) {
    applicationCounts[app.status] = (applicationCounts[app.status] ?? 0) + 1;
    if (needsFollowUpReminder(app, null, now)) followUpCount++;
  }

  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const { data: upcomingInterviews } = await supabase
    .from("interviews")
    .select("*, applications(id, job_id, jobs(title, company))")
    .gte("scheduled_at", now.toISOString())
    .lte("scheduled_at", in7Days.toISOString())
    .order("scheduled_at", { ascending: true });

  return NextResponse.json({
    resume,
    score,
    recent_versions: recentVersions ?? [],
    application_counts: applicationCounts,
    follow_up_count: followUpCount,
    upcoming_interviews: upcomingInterviews ?? [],
  });
}
