import { NextResponse } from "next/server";

import { filterDefendYourResumeToRealBullets, filterQuestionsToCitedFacts, sanitizeGapPrepItem } from "@/lib/interview-prep/guards";
import { llmErrorToResponse } from "@/lib/llm/error-response";
import { generateGapPrep, generateInterviewQuestions } from "@/lib/llm/interview-prep";
import { createClient } from "@/lib/supabase/server";
import { allBullets } from "@/lib/tailoring/bullets";
import type { MatchReport } from "@/lib/types/matching";
import type { ResumeContent } from "@/lib/types/resume-content";
import type { PrepSetContent } from "@/lib/types/tracker";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/interviews/:id/prep: the saved prep set for this interview round, if one exists
 * yet (M10-7 - "saved per application and round", one row per interview). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: prepSet } = await supabase.from("prep_sets").select("*").eq("interview_id", id).maybeSingle();
  return NextResponse.json({ prep_set: prepSet ?? null });
}

/**
 * POST /api/interviews/:id/prep (PRD 16.5, M10-1..M10-4/M10-6): generates (or regenerates)
 * this round's prep - questions with STAR talking points, defend-your-resume, questions to
 * ask (prompts/interview-questions@v1.md), and gap prep for whatever the linked tailored
 * version's own match report already flagged Missing/Partial (reusing Module 4's own
 * computed coverage rather than re-running the matcher here). Saves one row per interview
 * (upsert on interview_id).
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: interview } = await supabase.from("interviews").select("*, applications(*)").eq("id", id).maybeSingle();
  if (!interview) return errorResponse(404, "not_found", "That interview could not be found.");
  const application = interview.applications as { job_id: string; version_id: string | null } | null;
  if (!application) return errorResponse(404, "not_found", "That application could not be found.");

  const { data: job } = await supabase.from("jobs").select("raw_text").eq("id", application.job_id).single();
  if (!job) return errorResponse(404, "not_found", "That job could not be found.");

  let bullets: { id: string; text: string }[] = [];
  let factsResumeId: string | null = null;
  let matchReport: MatchReport | null = null;

  if (application.version_id) {
    const { data: version } = await supabase
      .from("resume_versions")
      .select("content, resume_id, session_id")
      .eq("id", application.version_id)
      .maybeSingle();
    if (version) {
      bullets = allBullets(version.content as ResumeContent);
      factsResumeId = version.resume_id;
      if (version.session_id) {
        const { data: session } = await supabase.from("tailor_sessions").select("match_report").eq("id", version.session_id).maybeSingle();
        matchReport = (session?.match_report as MatchReport | null) ?? null;
      }
    }
  }

  const { data: facts } = factsResumeId ? await supabase.from("facts").select("*").eq("resume_id", factsResumeId) : { data: [] };
  const factsList = facts ?? [];
  const knownFactIds = new Set(factsList.map((f) => f.id));

  let questions: PrepSetContent["questions"];
  let defendYourResume: PrepSetContent["defend_your_resume"];
  let questionsToAsk: PrepSetContent["questions_to_ask"];
  let gapPrep: PrepSetContent["gap_prep"] = [];
  try {
    const questionsOutput = await generateInterviewQuestions({ jobText: job.raw_text, facts: factsList, bullets, userId: user.id });
    questions = filterQuestionsToCitedFacts(questionsOutput.questions, knownFactIds);
    defendYourResume = filterDefendYourResumeToRealBullets(questionsOutput.defend_your_resume, bullets);
    questionsToAsk = questionsOutput.questions_to_ask;

    if (matchReport) {
      const needsGapPrep = matchReport.requirements.filter((r) => r.status !== "met");
      if (needsGapPrep.length > 0) {
        const { data: requirementRows } = await supabase
          .from("job_requirements")
          .select("id, text")
          .in(
            "id",
            needsGapPrep.map((r) => r.requirement_id),
          );
        const textById = new Map((requirementRows ?? []).map((r) => [r.id, r.text]));
        const gapPrepInput = needsGapPrep
          .map((r) => ({ requirement: textById.get(r.requirement_id), status: r.status as "missing" | "partial" }))
          .filter((r): r is { requirement: string; status: "missing" | "partial" } => Boolean(r.requirement));

        if (gapPrepInput.length > 0) {
          const gapPrepOutput = await generateGapPrep({ requirements: gapPrepInput, facts: factsList, userId: user.id });
          gapPrep = gapPrepOutput.items.map((item, i) =>
            sanitizeGapPrepItem({ requirement: item.requirement, status: gapPrepInput[i]?.status ?? "missing", how_to_discuss: item.how_to_discuss }),
          );
        }
      }
    }
  } catch (err) {
    return llmErrorToResponse(err) ?? errorResponse(500, "internal_error", "Could not generate interview prep.");
  }

  const content: PrepSetContent = {
    questions,
    gap_prep: gapPrep,
    defend_your_resume: defendYourResume,
    questions_to_ask: questionsToAsk,
  };

  const { data: existing } = await supabase.from("prep_sets").select("id").eq("interview_id", id).maybeSingle();
  const { data: prepSet, error } = existing
    ? await supabase.from("prep_sets").update({ questions: content }).eq("id", existing.id).select("*").single()
    : await supabase.from("prep_sets").insert({ interview_id: id, questions: content }).select("*").single();
  if (error || !prepSet) return errorResponse(500, "internal_error", "Could not save this prep set.");

  return NextResponse.json({ prep_set: prepSet });
}
