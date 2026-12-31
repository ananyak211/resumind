import "server-only";

import { NonRetriableError } from "inngest";

import { runAllChecks } from "@/lib/analysis/checks";
import { scoreFromIssues } from "@/lib/analysis/score";
import { SEVERITY_POINTS, type AtsRisks, type IssueCandidate } from "@/lib/analysis/types";
import { detectAtsRisks } from "@/lib/doc-service";
import { inngest } from "@/lib/inngest";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ResumeContent } from "@/lib/types/resume-content";

function issueKey(checkId: string, bulletId: string | null): string {
  return `${checkId}:${bulletId ?? "none"}`;
}

/**
 * Module 3's analysis job (PRD 17.1-style pipeline, M3-1..M3-7): runs every check in
 * lib/analysis/checks.ts, reconciles the result against whatever `analysis_issues` rows
 * already exist (so a user's Fixed/Dismissed decision is never overwritten - M3-6), and
 * leaves the score to be computed on read (there's no stored score column; it's always
 * `scoreFromIssues` over the current Active rows).
 *
 * Triggered by POST /api/resumes/:id/analysis (manual "Analyse my resume"/"Re-analyse",
 * M3-7) and by saveNewMasterVersion (M3-7's "analysis also runs after each master save").
 */
export const runAnalysisFunction = inngest.createFunction(
  { id: "run-analysis", retries: 1, triggers: { event: "resume/analyze" } },
  async ({ event, step }) => {
    // userId isn't used here - every check in lib/analysis/checks.ts is deterministic, no LLM
    // calls to attribute - but the event still carries it for symmetry with every other job.
    const { resumeId } = event.data as { resumeId: string; userId: string };
    const supabase = createAdminClient();

    const resume = await step.run("load-resume", async () => {
      const { data, error } = await supabase.from("resumes").select("*").eq("id", resumeId).single();
      if (error || !data) throw new NonRetriableError(`Resume ${resumeId} not found`);
      return data;
    });

    if (!resume.current_master_version_id) {
      throw new NonRetriableError(`Resume ${resumeId} has no master version yet`);
    }

    const content = await step.run("load-content", async () => {
      const { data, error } = await supabase
        .from("resume_versions")
        .select("content")
        .eq("id", resume.current_master_version_id)
        .single();
      if (error || !data) throw new Error(`Could not load the master version for resume ${resumeId}`);
      return data.content as ResumeContent;
    });

    const atsRisks: AtsRisks = await step.run("detect-ats-risks", async () => {
      if (resume.mode !== "native" || resume.source_format !== "docx" || !resume.original_path) {
        return { has_tables: null, has_images: null, has_header_footer_content: null };
      }
      const { data: fileData, error } = await supabase.storage.from("originals").download(resume.original_path);
      if (error || !fileData) return { has_tables: null, has_images: null, has_header_footer_content: null };
      const result = await detectAtsRisks(fileData, "original.docx");
      return result;
    });

    const candidates: IssueCandidate[] = await step.run("run-checks", () => runAllChecks(content, atsRisks));

    const { activeIssues } = await step.run("reconcile-issues", async () => {
      const { data: existing, error } = await supabase.from("analysis_issues").select("*").eq("resume_id", resumeId);
      if (error) throw new Error(`Could not load existing issues for resume ${resumeId}`);

      const existingByKey = new Map((existing ?? []).map((issue) => [issueKey(issue.title, issue.bullet_id), issue]));
      // `title` isn't unique per check across different bullets, but combined with bullet_id
      // (which checkId-scoped titles always pair with 1:1 in this app) it's a stable enough
      // key - the alternative would be persisting checkId as its own column, which nothing
      // else needs.
      const candidateKeys = new Set(candidates.map((c) => issueKey(c.title, c.bullet_id)));

      const toInsert = candidates.filter((c) => !existingByKey.has(issueKey(c.title, c.bullet_id)));
      const toAutoFix = (existing ?? []).filter((issue) => issue.status === "active" && !candidateKeys.has(issueKey(issue.title, issue.bullet_id)));

      if (toInsert.length > 0) {
        const { error: insertError } = await supabase.from("analysis_issues").insert(
          toInsert.map((c) => ({
            resume_id: resumeId,
            version_id: resume.current_master_version_id,
            severity: c.severity,
            points: SEVERITY_POINTS[c.severity],
            title: c.title,
            found: c.found,
            how_to_fix: c.how_to_fix,
            bullet_id: c.bullet_id,
            status: "active",
          })),
        );
        if (insertError) throw new Error(`Could not save new issues for resume ${resumeId}`);
      }

      for (const issue of toAutoFix) {
        await supabase.from("analysis_issues").update({ status: "fixed" }).eq("id", issue.id);
      }

      const { data: finalActive } = await supabase.from("analysis_issues").select("severity").eq("resume_id", resumeId).eq("status", "active");
      return { activeIssues: finalActive ?? [] };
    });

    await step.run("mark-analyzed", async () => {
      await supabase.from("resumes").update({ last_analyzed_at: new Date().toISOString() }).eq("id", resumeId);
    });

    const score = scoreFromIssues(activeIssues);
    return { resumeId, issueCount: candidates.length, score };
  },
);

/** Sends the analyze event - called from both the manual endpoint and saveNewMasterVersion. */
export async function triggerAnalysis(resumeId: string, userId: string): Promise<void> {
  await inngest.send({ name: "resume/analyze", data: { resumeId, userId } });
}
