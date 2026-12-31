import { NextResponse } from "next/server";

import { companyEntityAllowList, validateCoverLetter } from "@/lib/validator";
import { escapeHtml, joinParagraphsHtml } from "@/lib/cover-letters/html";
import { draftCoverLetter } from "@/lib/llm/cover-letter";
import { llmErrorToResponse } from "@/lib/llm/error-response";
import { makeEntailmentJudge } from "@/lib/validator/judge";
import { createClient } from "@/lib/supabase/server";
import { coverLetterCreateSchema } from "@/lib/types/cover-letter";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/cover-letters (PRD 16.5): the user's cover letters, newest first. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data, error } = await supabase.from("cover_letters").select("*").order("created_at", { ascending: false });
  if (error) return errorResponse(500, "internal_error", "Could not load your cover letters.");
  return NextResponse.json({ cover_letters: data ?? [] });
}

/**
 * POST /api/cover-letters (PRD 16.5, M6-1..M6-4): drafts a cover letter for a job, defaulting
 * `version_id` to the most recent tailored version for that job (M6-1), and validates the
 * draft (M6-4) before it's ever saved - never partially, since a cover letter with even one
 * unsupported paragraph would still read as a whole, verified letter to the person reading it.
 * One regenerate attempt on a validation failure, same "regenerate once, then drop" convention
 * as Module 4's suggestions; if it still fails, this returns an error rather than saving
 * anything unverified (CLAUDE.md rule 3).
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = coverLetterCreateSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", parsed.error.issues[0]?.message ?? "Invalid input.");
  const input = parsed.data;

  const { data: job } = await supabase.from("jobs").select("*").eq("id", input.job_id).maybeSingle();
  if (!job) return errorResponse(404, "not_found", "That job could not be found.");

  let versionId = input.version_id ?? null;
  if (!versionId) {
    const { data: tailored } = await supabase
      .from("resume_versions")
      .select("id")
      .eq("job_id", input.job_id)
      .eq("kind", "tailored")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!tailored) return errorResponse(422, "no_tailored_version", "Tailor your resume for this job first, or pick a version.");
    versionId = tailored.id;
  }

  const { data: version } = await supabase.from("resume_versions").select("resume_id").eq("id", versionId).maybeSingle();
  if (!version) return errorResponse(404, "not_found", "That resume version could not be found.");

  const { data: facts } = await supabase.from("facts").select("*").eq("resume_id", version.resume_id);
  const companyEntities = companyEntityAllowList(job.raw_text, input.why_this_company ?? "");
  const judge = makeEntailmentJudge(user.id);
  const userId = user.id;
  const jobText = job.raw_text;

  async function draftAndValidate() {
    const draft = await draftCoverLetter({
      jobText,
      facts: facts ?? [],
      companyContext: jobText,
      notes: input.why_this_company ?? "",
      hiringManagerName: input.hiring_manager_name ?? "",
      tone: input.tone,
      length: input.length,
      userId,
    });
    const body = draft.body_paragraphs.join("\n\n");
    const validation = await validateCoverLetter({ body, resumeFacts: facts ?? [], companyEntities, judge });
    return { paragraphs: draft.body_paragraphs, validation };
  }

  let letterParagraphs: string[];
  let validation: Awaited<ReturnType<typeof draftAndValidate>>["validation"];
  try {
    ({ paragraphs: letterParagraphs, validation } = await draftAndValidate());
    if (validation.status !== "pass") {
      ({ paragraphs: letterParagraphs, validation } = await draftAndValidate());
    }
  } catch (err) {
    return llmErrorToResponse(err) ?? errorResponse(500, "internal_error", "Could not draft this cover letter.");
  }
  if (validation.status !== "pass") {
    return errorResponse(
      422,
      "unverified_draft",
      "Couldn't draft a letter that's fully backed by your resume and this job. Try again, or add more detail to 'why this company'.",
    );
  }

  const { data: coverLetter, error } = await supabase
    .from("cover_letters")
    .insert({
      user_id: user.id,
      job_id: input.job_id,
      version_id: versionId,
      tone: input.tone,
      length: input.length,
      content: joinParagraphsHtml(letterParagraphs.map(escapeHtml)),
    })
    .select("*")
    .single();
  if (error || !coverLetter) return errorResponse(500, "internal_error", "Could not save this cover letter.");

  return NextResponse.json({ cover_letter: coverLetter }, { status: 201 });
}
