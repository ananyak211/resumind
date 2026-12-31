import { SEVERITY_POINTS, type IssueSeverity } from "@/lib/analysis/types";

/** M3-1: "100 minus the points of open issues". Only pass the Active issues - Fixed and
 * Dismissed never count against the score (M3-6). */
export function scoreFromIssues(activeIssues: { severity: IssueSeverity }[]): number {
  const deduction = activeIssues.reduce((sum, issue) => sum + SEVERITY_POINTS[issue.severity], 0);
  return Math.max(0, 100 - deduction);
}
