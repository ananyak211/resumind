import { NextResponse } from "next/server";

import {
  computeFunnel,
  computeMedianDaysToFirstResponse,
  computeMostMissingRequirements,
  computeResponseRateByGroup,
  computeWeeklyActivity,
  coverageBand,
  generateCoverageInsight,
  hasEnoughApplicationsForInsights,
  hasResponded,
} from "@/lib/insights/compute";
import { createClient } from "@/lib/supabase/server";
import type { MatchReport } from "@/lib/types/matching";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/**
 * GET /api/insights?from=&to= (PRD 16.5, Module 11): every number here is computed straight
 * from the user's own tracker data (M11's own acceptance criterion) via lib/insights/compute.ts
 * - this route only loads what those pure functions need and wires the result together.
 *
 * "Response rate by role" (M11-2) groups by the job's own title, not the profile's
 * target_roles list - there's no stored link from an application back to which target role it
 * was meant to satisfy, so the job actually applied to is the closest real signal.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  let query = supabase.from("applications").select("id, status, created_at, source, job_id, version_id, jobs(title)");
  if (from) query = query.gte("created_at", from);
  if (to) query = query.lte("created_at", to);
  const { data: applications, error } = await query;
  if (error) return errorResponse(500, "internal_error", "Could not load your applications.");

  const total = applications?.length ?? 0;
  if (!hasEnoughApplicationsForInsights(total)) {
    return NextResponse.json({ has_enough_data: false, total_applications: total });
  }

  const applicationIds = (applications ?? []).map((a) => a.id);
  const { data: events } = await supabase
    .from("application_events")
    .select("application_id, to_status, at")
    .in("application_id", applicationIds)
    .order("at", { ascending: true });

  const firstResponseAtByApplication = new Map<string, string>();
  for (const event of events ?? []) {
    if (firstResponseAtByApplication.has(event.application_id)) continue;
    if (hasResponded(event.to_status)) firstResponseAtByApplication.set(event.application_id, event.at);
  }

  const versionIds = (applications ?? []).map((a) => a.version_id).filter((id): id is string => Boolean(id));
  const { data: versions } = versionIds.length > 0 ? await supabase.from("resume_versions").select("id, coverage_after, session_id").in("id", versionIds) : { data: [] };
  const versionById = new Map((versions ?? []).map((v) => [v.id, v]));

  const byRole = computeResponseRateByGroup(applications ?? [], (a) => (a.jobs as unknown as { title: string | null })?.title ?? null);
  const bySource = computeResponseRateByGroup(applications ?? [], (a) => a.source ?? null);
  const byCoverageBand = computeResponseRateByGroup(
    (applications ?? []).map((a) => ({ status: a.status, coverage: a.version_id ? versionById.get(a.version_id)?.coverage_after : null })),
    (a) => (a.coverage !== null && a.coverage !== undefined ? coverageBand(a.coverage) : null),
  );

  const sessionIds = [...versionById.values()].map((v) => v.session_id).filter((id): id is string => Boolean(id));
  const { data: sessions } = sessionIds.length > 0 ? await supabase.from("tailor_sessions").select("id, match_report").in("id", sessionIds) : { data: [] };
  const missingRequirementIds = (sessions ?? []).flatMap((s) => ((s.match_report as MatchReport | null)?.requirements ?? []).filter((r) => r.status === "missing").map((r) => r.requirement_id));
  const { data: requirementRows } =
    missingRequirementIds.length > 0 ? await supabase.from("job_requirements").select("id, text").in("id", missingRequirementIds) : { data: [] };
  const missingRequirementTexts = (requirementRows ?? []).map((r) => r.text);

  return NextResponse.json({
    has_enough_data: true,
    total_applications: total,
    funnel: computeFunnel(applications ?? []),
    response_rate_by_role: byRole,
    response_rate_by_source: bySource,
    response_rate_by_coverage_band: byCoverageBand,
    weekly_activity: computeWeeklyActivity((applications ?? []).map((a) => a.created_at)),
    median_days_to_first_response: computeMedianDaysToFirstResponse(applications ?? [], firstResponseAtByApplication),
    most_missing_requirements: computeMostMissingRequirements(missingRequirementTexts),
    coverage_insight: generateCoverageInsight(byCoverageBand),
  });
}
