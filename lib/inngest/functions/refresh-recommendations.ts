import "server-only";

import { embed } from "@/lib/llm/client";
import { analyzeJobDescription } from "@/lib/llm/jd-analysis";
import { computeFitReport } from "@/lib/jobs/fit";
import { searchJobs } from "@/lib/jobs-api";
import { inngest } from "@/lib/inngest";
import { allBullets } from "@/lib/tailoring/bullets";
import { createAdminClient } from "@/lib/supabase/admin";
import { MonthlyLimitError, RateLimitError } from "@/lib/llm/usage-limits";
import type { ResumeContent } from "@/lib/types/resume-content";

/**
 * Module 8's daily refresh (M8-1/M8-5): for every user with at least one target role, pulls
 * open listings from the jobs API (lib/jobs-api.ts - a no-op if JOBS_API_KEY isn't set, same
 * as every other optional integration here), analyses each new one with the same P2 pipeline
 * Module 4 uses for a pasted JD, and scores it against the user's current master with
 * lib/jobs/fit.ts (M8-2: "same matcher as Module 4, not text similarity alone").
 *
 * One Inngest run covers every user in a single function invocation (`step.run` per user
 * keeps each user's work independently retryable) - reasonable at this app's expected scale;
 * a much larger user base would want this fanned out via `step.sendEvent` per user instead.
 * The optional "weekly email digest" (M8-5) isn't built - no digest content/cadence is
 * specified beyond that one phrase, and Module 9's reminder email already establishes the
 * pattern for whoever picks it up later.
 */
export const refreshRecommendationsFunction = inngest.createFunction(
  { id: "refresh-recommendations", retries: 1, triggers: { cron: "0 6 * * *" } },
  async ({ step }) => {
    const supabase = createAdminClient();

    const profiles = await step.run("load-candidate-profiles", async () => {
      const { data, error } = await supabase.from("profiles").select("id, target_roles, locations");
      if (error) throw new Error("Could not load profiles for recommendations refresh");
      return (data ?? []).filter((p) => p.target_roles.length > 0);
    });

    let usersRefreshed = 0;
    let jobsAdded = 0;

    for (const profile of profiles) {
      const result = await step.run(`refresh-user-${profile.id}`, async () => {
        const { data: resumes } = await supabase
          .from("resumes")
          .select("current_master_version_id")
          .eq("user_id", profile.id)
          .order("created_at", { ascending: false })
          .limit(1);
        const masterVersionId = resumes?.[0]?.current_master_version_id;
        if (!masterVersionId) return 0; // nothing to score fit against yet

        const { data: version } = await supabase.from("resume_versions").select("content, resume_id").eq("id", masterVersionId).single();
        if (!version) return 0;
        const { data: facts } = await supabase.from("facts").select("*").eq("resume_id", version.resume_id);
        const bullets = allBullets(version.content as ResumeContent);

        const { data: existingJobs } = await supabase.from("jobs").select("external_id").eq("user_id", profile.id).eq("source", "recommended");
        const existingExternalIds = new Set((existingJobs ?? []).map((j) => j.external_id).filter(Boolean));

        let added = 0;
        let stoppedOnUsageLimit = false;
        for (const role of profile.target_roles.slice(0, 3)) {
          if (stoppedOnUsageLimit) break;
          const listings = await searchJobs({ role, location: profile.locations[0] });
          for (const listing of listings) {
            if (existingExternalIds.has(listing.external_id)) continue;
            existingExternalIds.add(listing.external_id);

            const { data: job, error: insertError } = await supabase
              .from("jobs")
              .insert({
                user_id: profile.id,
                title: listing.title,
                company: listing.company,
                location: listing.location,
                raw_text: listing.raw_text,
                url: listing.url,
                posted_at: listing.posted_at,
                source: "recommended",
                external_id: listing.external_id,
              })
              .select("id")
              .single();
            if (insertError || !job) continue;

            try {
              const analysis = await analyzeJobDescription(listing.raw_text, profile.id);
              await supabase.from("jobs").update({ seniority: analysis.seniority, parsed: analysis }).eq("id", job.id);
              if (analysis.needs_user_input || analysis.requirements.length === 0) continue;

              const embeddings = await embed(analysis.requirements.map((r) => r.text), profile.id);
              const { data: requirementRows } = await supabase
                .from("job_requirements")
                .insert(
                  analysis.requirements.map((r, i) => ({
                    job_id: job.id,
                    text: r.text,
                    kind: r.kind,
                    importance: r.importance,
                    keywords: r.keywords,
                    embedding: embeddings[i] ?? null,
                  })),
                )
                .select("id, text, keywords, importance");
              if (!requirementRows) continue;

              const fitReport = await computeFitReport({
                requirements: requirementRows,
                bullets,
                facts: facts ?? [],
                embedder: (texts) => embed(texts, profile.id),
                userId: profile.id,
              });
              await supabase.from("jobs").update({ fit_report: fitReport }).eq("id", job.id);
              added++;
            } catch (error) {
              // This one job stays saved with no analysis/fit_report (still visible, just
              // unscored) rather than losing the whole user's refresh to one bad listing
              // (PRD 18's "partial results"). A usage-limit error means every later job this
              // run would fail identically, so stop entirely instead of burning through them.
              if (error instanceof RateLimitError || error instanceof MonthlyLimitError) {
                stoppedOnUsageLimit = true;
                break;
              }
            }
          }
        }
        return added;
      });
      usersRefreshed++;
      jobsAdded += result;
    }

    return { usersRefreshed, jobsAdded };
  },
);
