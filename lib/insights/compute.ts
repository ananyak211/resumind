import type { ApplicationStatus } from "@/lib/types/enums";
import type { Application } from "@/lib/types/tracker";

const MIN_APPLICATIONS_FOR_INSIGHTS = 5; // M11-7
const MIN_PER_GROUP_FOR_COMPARISON = 10; // M11-6/acceptance: "no insight with fewer than 10 per group"

export const FUNNEL_STAGES = ["applied", "screening", "interviewing", "offer"] as const;

export interface FunnelStage {
  status: (typeof FUNNEL_STAGES)[number];
  count: number;
  /** % of applications that reached this stage, relative to the first stage (Applied). */
  conversion_rate: number;
}

/** A status "counts" toward every funnel stage up to and including where it ended up -
 * someone Interviewing was also, at some point, Applied and Screening. Offer and Rejected
 * both imply every earlier stage was reached; Withdrawn/Saved don't count as having reached
 * "Applied" for this funnel. */
const STAGE_RANK: Record<ApplicationStatus, number> = {
  saved: -1,
  applied: 0,
  screening: 1,
  interviewing: 2,
  offer: 3,
  rejected: 3, // reached at least as far as the stage it was rejected from isn't tracked separately - treated as having passed through every stage for this simple funnel
  withdrawn: -1,
};

/** M11-1: funnel counts and conversion rate for each stage, relative to Applied. */
export function computeFunnel(applications: Pick<Application, "status">[]): FunnelStage[] {
  const appliedCount = applications.filter((a) => STAGE_RANK[a.status] >= 0).length;

  return FUNNEL_STAGES.map((status) => {
    const rank = STAGE_RANK[status];
    const count = applications.filter((a) => STAGE_RANK[a.status] >= rank).length;
    return { status, count, conversion_rate: appliedCount === 0 ? 0 : Math.round((count / appliedCount) * 100) };
  });
}

const RESPONDED_STATUSES = new Set<ApplicationStatus>(["screening", "interviewing", "offer", "rejected"]);

/** "Responded" (M11-2/M11-3/M11-6): the employer got back to the candidate at all, including
 * a rejection - not just a positive outcome. */
export function hasResponded(status: ApplicationStatus): boolean {
  return RESPONDED_STATUSES.has(status);
}

export interface GroupResponseRate {
  group: string;
  responded: number;
  total: number;
  /** Rounded %, or null if under MIN_PER_GROUP_FOR_COMPARISON (never shown as a number - PRD's
   * own acceptance criterion). */
  response_rate: number | null;
}

/** M11-2/M11-3: response rate per group (role, source, or coverage band - same shape either
 * way). `groupOf` returns null to exclude an application from grouping entirely (e.g. no
 * source recorded). */
export function computeResponseRateByGroup<T extends { status: ApplicationStatus }>(
  items: T[],
  groupOf: (item: T) => string | null,
): GroupResponseRate[] {
  const byGroup = new Map<string, { responded: number; total: number }>();
  for (const item of items) {
    const group = groupOf(item);
    if (group === null) continue;
    const bucket = byGroup.get(group) ?? { responded: 0, total: 0 };
    bucket.total++;
    if (hasResponded(item.status)) bucket.responded++;
    byGroup.set(group, bucket);
  }

  return [...byGroup.entries()].map(([group, { responded, total }]) => ({
    group,
    responded,
    total,
    response_rate: total >= MIN_PER_GROUP_FOR_COMPARISON ? Math.round((responded / total) * 100) : null,
  }));
}

export type CoverageBand = "<50%" | "50-74%" | "≥75%";

/** M11-3's three bands. */
export function coverageBand(coveragePercent: number): CoverageBand {
  if (coveragePercent >= 75) return "≥75%";
  if (coveragePercent >= 50) return "50-74%";
  return "<50%";
}

/** M11-4: applications per ISO week ("YYYY-Www"). */
export function computeWeeklyActivity(createdAts: string[]): { week: string; count: number }[] {
  const byWeek = new Map<string, number>();
  for (const createdAt of createdAts) {
    const week = isoWeekKey(new Date(createdAt));
    byWeek.set(week, (byWeek.get(week) ?? 0) + 1);
  }
  return [...byWeek.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, count]) => ({ week, count }));
}

function isoWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

/** M11-4: median days between an application's creation and its first "responded" event. */
export function computeMedianDaysToFirstResponse(
  applications: { id: string; created_at: string }[],
  firstResponseAtByApplication: Map<string, string>,
): number | null {
  const days = applications
    .map((app) => {
      const firstResponseAt = firstResponseAtByApplication.get(app.id);
      if (!firstResponseAt) return null;
      return (new Date(firstResponseAt).getTime() - new Date(app.created_at).getTime()) / (1000 * 60 * 60 * 24);
    })
    .filter((d): d is number => d !== null && d >= 0)
    .sort((a, b) => a - b);

  if (days.length === 0) return null;
  const mid = Math.floor(days.length / 2);
  return days.length % 2 === 0 ? Math.round((days[mid - 1] + days[mid]) / 2) : Math.round(days[mid]);
}

/** M11-5: most frequently Missing requirements across jobs that have an application (saved or
 * further) - "skills to build next". */
export function computeMostMissingRequirements(missingRequirementTexts: string[], limit = 5): { requirement: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const text of missingRequirementTexts) counts.set(text, (counts.get(text) ?? 0) + 1);
  return [...counts.entries()]
    .sort(([, a], [, b]) => b - a)
    .slice(0, limit)
    .map(([requirement, count]) => ({ requirement, count }));
}

/** M11-7: the empty state threshold. */
export function hasEnoughApplicationsForInsights(totalApplications: number): boolean {
  return totalApplications >= MIN_APPLICATIONS_FOR_INSIGHTS;
}

/**
 * M11-6: "Applications at 75%+ coverage got replies 2x as often" - only ever generated when
 * every group being compared has at least 10 applications (the same threshold
 * computeResponseRateByGroup already enforces per group via `response_rate: null`).
 */
export function generateCoverageInsight(bands: GroupResponseRate[]): string | null {
  const low = bands.find((b) => b.group === "<50%");
  const high = bands.find((b) => b.group === "≥75%");
  if (!low || !high || low.response_rate === null || high.response_rate === null) return null;
  if (low.response_rate === 0) return null; // avoid a divide-by-zero "infinity times as often"

  const multiple = high.response_rate / low.response_rate;
  if (multiple <= 1) return null; // only worth saying when tailoring actually helped

  const roundedMultiple = Math.round(multiple * 10) / 10;
  return `Applications at 75%+ coverage got replies ${roundedMultiple}× as often as applications under 50% coverage.`;
}
