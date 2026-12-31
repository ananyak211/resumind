import "server-only";

import { NonRetriableError } from "inngest";

import { embed } from "@/lib/llm/client";
import { judgeBorderlineMatch } from "@/lib/llm/borderline-match";
import { writeClarifyingQuestion } from "@/lib/llm/clarify";
import { rewriteBullet } from "@/lib/llm/rewrite";
import { inngest } from "@/lib/inngest";
import { coverageScore } from "@/lib/matching/coverage";
import { matchRequirement } from "@/lib/matching/match";
import { allBullets, roleLabels } from "@/lib/tailoring/bullets";
import { generateSuggestion, type GeneratedSuggestion } from "@/lib/tailoring/generate";
import { routeRequirements } from "@/lib/tailoring/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { MonthlyLimitError, RateLimitError } from "@/lib/llm/usage-limits";
import { makeEntailmentJudge } from "@/lib/validator/judge";
import { DEFAULT_TERM_MAP } from "@/lib/validator/term-map";
import type { MatchReport, RequirementMatch } from "@/lib/types/matching";
import type { ResumeContent } from "@/lib/types/resume-content";

/** True once a usage limit is hit - every later item in the same batch would fail the exact
 * same way, so the loop stops early (PRD 18: "Model timeout or invalid JSON: retry once, then
 * show partial results") rather than burning through the rest of the batch pointlessly. */
function isUsageLimitError(error: unknown): boolean {
  return error instanceof RateLimitError || error instanceof MonthlyLimitError;
}

/**
 * Module 4's core pipeline (PRD 17.1 steps 4-8, §7.2-7.4): matches every requirement against
 * the base version's facts, routes each one to a rewrite suggestion or a clarifying question,
 * and saves everything so GET /api/tailor-sessions/:id can render the workspace. Triggered by
 * POST /api/tailor-sessions.
 *
 * PRD 7.6 describes cards streaming in via SSE as they pass validation; this job instead runs
 * the whole batch inside one Inngest run and the client polls GET /api/tailor-sessions/:id
 * (see that route's own comment) - a deliberate simplification, not the full streaming
 * experience, given how much of Module 4 is still ahead of it.
 */
export const runTailorSessionFunction = inngest.createFunction(
  { id: "run-tailor-session", retries: 1, triggers: { event: "tailor-session/created" } },
  async ({ event, step }) => {
    const { sessionId, userId } = event.data as { sessionId: string; userId: string };
    const supabase = createAdminClient();

    const session = await step.run("load-session", async () => {
      const { data, error } = await supabase.from("tailor_sessions").select("*").eq("id", sessionId).single();
      if (error || !data) throw new NonRetriableError(`Tailor session ${sessionId} not found`);
      return data;
    });

    await step.run("mark-matching", async () => {
      await supabase.from("tailor_sessions").update({ status: "matching" }).eq("id", sessionId);
    });

    const { content, facts, requirements } = await step.run("load-inputs", async () => {
      const versionRes = await supabase.from("resume_versions").select("content, resume_id").eq("id", session.base_version_id).single();
      if (versionRes.error || !versionRes.data) throw new NonRetriableError(`Base version ${session.base_version_id} not found`);

      const [factsRes, requirementsRes] = await Promise.all([
        supabase.from("facts").select("*").eq("resume_id", versionRes.data.resume_id),
        supabase.from("job_requirements").select("*").eq("job_id", session.job_id),
      ]);
      if (requirementsRes.error) throw new Error("Could not load job requirements");

      return {
        content: versionRes.data.content as ResumeContent,
        facts: factsRes.data ?? [],
        requirements: requirementsRes.data ?? [],
      };
    });

    const bullets = allBullets(content);

    if (requirements.length === 0) {
      await step.run("fail-no-requirements", async () => {
        await supabase.from("tailor_sessions").update({ status: "failed" }).eq("id", sessionId);
      });
      throw new NonRetriableError(`Job ${session.job_id} has no analysed requirements yet`);
    }

    const matches: RequirementMatch[] = await step.run("match-requirements", async () => {
      const results: RequirementMatch[] = [];
      for (const requirement of requirements) {
        try {
          const result = await matchRequirement({
            requirement: { id: requirement.id, text: requirement.text, keywords: requirement.keywords ?? [] },
            bullets,
            facts,
            termMap: DEFAULT_TERM_MAP,
            embedder: (texts) => embed(texts, userId),
            judge: (text, matchFacts) => judgeBorderlineMatch(text, matchFacts, userId),
            userId,
          });
          results.push(result);
        } catch (error) {
          if (isUsageLimitError(error)) break; // every later requirement would hit the same wall
          // Anything else (a timeout, a malformed response) - this one requirement falls back
          // to "missing" rather than failing the whole session; the user still sees every
          // other requirement's real result (PRD 18's "partial results").
          results.push({ requirement_id: requirement.id, status: "missing", evidence_bullet_ids: [], matched_via: "keyword" });
        }
      }
      return results;
    });

    const importanceOf = (requirementId: string): "must" | "nice" =>
      (requirements.find((r) => r.id === requirementId)?.importance as "must" | "nice") ?? "nice";
    const coverageBefore = coverageScore(matches, importanceOf);

    const { suggestionTargets, clarifyingRequirementIds } = routeRequirements(matches, importanceOf);

    const generatedSuggestions = await step.run("generate-suggestions", async () => {
      const judge = makeEntailmentJudge(userId);
      const saved: GeneratedSuggestion[] = [];
      for (const target of suggestionTargets) {
        const bullet = bullets.find((b) => b.id === target.bulletId);
        if (!bullet) continue;
        const targetRequirements = requirements.filter((r) => target.requirementIds.includes(r.id));
        const combinedRequirement = {
          id: target.requirementIds.join(","),
          text: targetRequirements.map((r) => r.text).join("; "),
        };
        try {
          const suggestion = await generateSuggestion({
            requirement: combinedRequirement,
            requirementIds: target.requirementIds,
            bullet,
            facts,
            termMap: DEFAULT_TERM_MAP,
            userId,
            rewriter: rewriteBullet,
            judge,
          });
          if (suggestion) saved.push(suggestion);
        } catch (error) {
          if (isUsageLimitError(error)) break; // every later target would hit the same wall
          // Anything else - drop just this one suggestion (PRD 18's "partial results"), same
          // as a validator failure already does; the rest of the batch still completes.
        }
      }
      if (saved.length > 0) {
        const { error } = await supabase.from("suggestions").insert(saved.map((s) => ({ ...s, session_id: sessionId })));
        if (error) throw new Error(`Could not save suggestions for session ${sessionId}`);
      }
      return saved.length;
    });

    await step.run("generate-clarifications", async () => {
      if (clarifyingRequirementIds.length === 0) return;
      const roles = roleLabels(content);
      const rows = [];
      for (const requirementId of clarifyingRequirementIds) {
        const requirement = requirements.find((r) => r.id === requirementId);
        if (!requirement) continue;
        try {
          const { question } = await writeClarifyingQuestion(requirement.text, roles, userId);
          rows.push({ session_id: sessionId, requirement_id: requirementId, question, status: "pending" });
        } catch (error) {
          if (isUsageLimitError(error)) break; // every later requirement would hit the same wall
          // Anything else - drop just this one clarifying question (PRD 18's "partial results").
        }
      }
      if (rows.length === 0) return;
      const { error } = await supabase.from("clarifications").insert(rows);
      if (error) throw new Error(`Could not save clarifications for session ${sessionId}`);
    });

    const matchReport: MatchReport = { coverage_before: coverageBefore, coverage_after: null, requirements: matches };

    await step.run("save-match-report", async () => {
      await supabase.from("tailor_sessions").update({ status: "ready", match_report: matchReport }).eq("id", sessionId);
    });

    return { sessionId, coverageBefore, suggestionCount: generatedSuggestions, clarificationCount: clarifyingRequirementIds.length };
  },
);
