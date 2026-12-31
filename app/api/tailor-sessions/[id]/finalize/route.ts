import { NextResponse } from "next/server";
import { z } from "zod";

import { embed } from "@/lib/llm/client";
import { judgeBorderlineMatch } from "@/lib/llm/borderline-match";
import { coverageScore } from "@/lib/matching/coverage";
import { matchRequirement } from "@/lib/matching/match";
import { createClient } from "@/lib/supabase/server";
import { allBullets } from "@/lib/tailoring/bullets";
import { DEFAULT_TERM_MAP } from "@/lib/validator/term-map";
import type { MatchReport, RequirementMatch } from "@/lib/types/matching";
import type { ResumeContent } from "@/lib/types/resume-content";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const finalizeSchema = z.object({ label: z.string().min(1).optional() });

function defaultLabel(company: string | null, title: string | null): string {
  const date = new Date().toISOString().slice(0, 10);
  return [company ?? "Company", title ?? "Role", date].join(" – ");
}

/** POST /api/tailor-sessions/:id/finalize (PRD 16.5, M4-24..M4-26): applies every accepted or
 * edited suggestion onto the base version's content and inserts an immutable tailored version
 * (resume_versions has no update policy - CLAUDE.md rule 2, M7-1) with the default label
 * "Company – Role – date" (M4-25, editable via the request body) and coverage before/after
 * (M4-8). The master and the base version are never touched. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => ({}));
  const parsedBody = finalizeSchema.safeParse(body);
  if (!parsedBody.success) return errorResponse(422, "invalid_input", "Invalid label.");

  const { data: session, error: sessionError } = await supabase.from("tailor_sessions").select("*").eq("id", id).maybeSingle();
  if (sessionError || !session) return errorResponse(404, "not_found", "That tailoring session could not be found.");
  if (session.status !== "ready") return errorResponse(409, "not_ready", "This session isn't ready to finalize yet.");

  const [{ data: baseVersion }, { data: job }, { data: suggestions }, { data: requirements }] = await Promise.all([
    supabase.from("resume_versions").select("content, resume_id").eq("id", session.base_version_id).single(),
    supabase.from("jobs").select("*").eq("id", session.job_id).single(),
    supabase.from("suggestions").select("*").eq("session_id", id),
    supabase.from("job_requirements").select("*").eq("job_id", session.job_id),
  ]);
  if (!baseVersion) return errorResponse(404, "not_found", "The base resume version could not be found.");

  const content = structuredClone(baseVersion.content) as ResumeContent;
  const accepted = (suggestions ?? []).filter((s) => s.status === "accepted" || s.status === "edited");
  for (const suggestion of accepted) {
    const finalText = suggestion.status === "edited" ? (suggestion.user_text ?? suggestion.proposed_text) : suggestion.proposed_text;
    if (!finalText) continue;
    for (const section of content.sections) {
      for (const entry of section.entries) {
        const bulletIndex = entry.bullets.findIndex((b) => b.id === suggestion.bullet_id);
        if (bulletIndex !== -1) entry.bullets[bulletIndex] = { ...entry.bullets[bulletIndex], text: finalText };
      }
    }
  }

  const { data: facts } = await supabase.from("facts").select("*").eq("resume_id", baseVersion.resume_id);
  const bullets = allBullets(content);
  const matches: RequirementMatch[] = [];
  for (const requirement of requirements ?? []) {
    matches.push(
      await matchRequirement({
        requirement: { id: requirement.id, text: requirement.text, keywords: requirement.keywords ?? [] },
        bullets,
        facts: facts ?? [],
        termMap: DEFAULT_TERM_MAP,
        embedder: (texts) => embed(texts, user.id),
        judge: (text, matchFacts) => judgeBorderlineMatch(text, matchFacts, user.id),
        userId: user.id,
      }),
    );
  }
  const importanceOf = (requirementId: string): "must" | "nice" =>
    ((requirements ?? []).find((r) => r.id === requirementId)?.importance as "must" | "nice") ?? "nice";
  const coverageAfter = coverageScore(matches, importanceOf);
  const coverageBefore = (session.match_report as MatchReport | null)?.coverage_before ?? coverageAfter;

  const label = parsedBody.data.label ?? defaultLabel(job?.company ?? null, job?.title ?? null);

  const { data: tailoredVersion, error: insertError } = await supabase
    .from("resume_versions")
    .insert({
      resume_id: baseVersion.resume_id,
      kind: "tailored",
      parent_version_id: session.base_version_id,
      job_id: session.job_id,
      session_id: id,
      label,
      content,
      coverage_before: coverageBefore,
      coverage_after: coverageAfter,
    })
    .select("id")
    .single();
  if (insertError || !tailoredVersion) return errorResponse(500, "internal_error", "Could not save the tailored version.");

  const updatedMatchReport: MatchReport = { coverage_before: coverageBefore, coverage_after: coverageAfter, requirements: matches };
  await supabase
    .from("tailor_sessions")
    .update({ status: "finalized", output_version_id: tailoredVersion.id, match_report: updatedMatchReport })
    .eq("id", id);

  return NextResponse.json({ version_id: tailoredVersion.id, label, coverage_before: coverageBefore, coverage_after: coverageAfter });
}
