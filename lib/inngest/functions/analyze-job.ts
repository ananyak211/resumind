import "server-only";

import { NonRetriableError } from "inngest";

import { embed } from "@/lib/llm/client";
import { analyzeJobDescription } from "@/lib/llm/jd-analysis";
import { inngest } from "@/lib/inngest";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Module 4's JD analysis job (PRD 17.1 step 3, M4-1/M4-2): structures a pasted job description
 * with P2, fills in whatever of title/company/location/seniority the user didn't already give,
 * and writes one `job_requirements` row per requirement with its embedding (PRD 17.1 step 4,
 * M4-7 - computed once here so matching never re-embeds the same requirement text later).
 * Triggered by POST /api/jobs right after it inserts the `jobs` row.
 */
export const analyzeJobFunction = inngest.createFunction(
  { id: "analyze-job", retries: 2, triggers: { event: "job/created" } },
  async ({ event, step }) => {
    const { jobId, userId } = event.data as { jobId: string; userId: string };
    const supabase = createAdminClient();

    const job = await step.run("load-job", async () => {
      const { data, error } = await supabase.from("jobs").select("*").eq("id", jobId).single();
      if (error || !data) throw new NonRetriableError(`Job ${jobId} not found`);
      return data;
    });

    const analysis = await step.run("analyze-jd", () => analyzeJobDescription(job.raw_text, userId));

    await step.run("save-job-fields", async () => {
      const { error } = await supabase
        .from("jobs")
        .update({
          title: job.title ?? analysis.title,
          company: job.company ?? analysis.company,
          location: job.location ?? analysis.location,
          seniority: analysis.seniority,
          parsed: analysis,
        })
        .eq("id", jobId);
      if (error) throw new Error(`Could not save JD analysis for job ${jobId}`);
    });

    if (analysis.needs_user_input || analysis.requirements.length === 0) {
      return { jobId, requirementCount: 0, needsUserInput: analysis.needs_user_input };
    }

    const embeddings = await step.run("embed-requirements", () => embed(analysis.requirements.map((r) => r.text), userId));

    await step.run("save-requirements", async () => {
      const { error } = await supabase.from("job_requirements").insert(
        analysis.requirements.map((requirement, i) => ({
          job_id: jobId,
          text: requirement.text,
          kind: requirement.kind,
          importance: requirement.importance,
          keywords: requirement.keywords,
          embedding: embeddings[i] ?? null,
        })),
      );
      if (error) throw new Error(`Could not save requirements for job ${jobId}`);
    });

    return { jobId, requirementCount: analysis.requirements.length, needsUserInput: false };
  },
);
