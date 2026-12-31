import { NextResponse } from "next/server";

import { companyEntityAllowList, validateCoverLetter } from "@/lib/validator";
import { escapeHtml, joinParagraphsHtml, splitParagraphsHtml, stripHtml } from "@/lib/cover-letters/html";
import { regenerateCoverLetterParagraph } from "@/lib/llm/cover-letter";
import { llmErrorToResponse } from "@/lib/llm/error-response";
import { makeEntailmentJudge } from "@/lib/validator/judge";
import { createClient } from "@/lib/supabase/server";
import { coverLetterRegenerateSchema } from "@/lib/types/cover-letter";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** POST /api/cover-letters/:id/regenerate (M6-5's paragraph-level Regenerate): rewrites one
 * paragraph in place (prompts/cover-letter-paragraph@v1.md), validates only that paragraph
 * (the rest of the letter already passed when it was first drafted), and saves the result. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = coverLetterRegenerateSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "A valid paragraph index is required.");

  const { data: coverLetter } = await supabase.from("cover_letters").select("*").eq("id", id).maybeSingle();
  if (!coverLetter?.content) return errorResponse(404, "not_found", "That cover letter could not be found.");

  const paragraphs = splitParagraphsHtml(coverLetter.content);
  if (parsed.data.paragraph_index >= paragraphs.length) return errorResponse(422, "invalid_input", "That paragraph doesn't exist.");
  const plainTextParagraphs = paragraphs.map(stripHtml);

  const { data: job } = await supabase.from("jobs").select("raw_text").eq("id", coverLetter.job_id).single();
  const { data: version } = coverLetter.version_id
    ? await supabase.from("resume_versions").select("resume_id").eq("id", coverLetter.version_id).maybeSingle()
    : { data: null };
  const { data: facts } = version ? await supabase.from("facts").select("*").eq("resume_id", version.resume_id) : { data: [] };

  const companyEntities = companyEntityAllowList(job?.raw_text ?? "", "");
  const judge = makeEntailmentJudge(user.id);
  const userId = user.id;
  const { paragraph_index: paragraphIndex, instruction = "" } = parsed.data;

  async function regenerateAndValidate() {
    const result = await regenerateCoverLetterParagraph({
      jobText: job?.raw_text ?? "",
      facts: facts ?? [],
      companyContext: job?.raw_text ?? "",
      letterParagraphs: plainTextParagraphs,
      paragraphIndex,
      instruction,
      userId,
    });
    const validation = await validateCoverLetter({ body: result.paragraph, resumeFacts: facts ?? [], companyEntities, judge });
    return { paragraph: result.paragraph, validation };
  }

  let paragraph: string;
  let validation: Awaited<ReturnType<typeof regenerateAndValidate>>["validation"];
  try {
    ({ paragraph, validation } = await regenerateAndValidate());
    if (validation.status !== "pass") {
      ({ paragraph, validation } = await regenerateAndValidate());
    }
  } catch (err) {
    return llmErrorToResponse(err) ?? errorResponse(500, "internal_error", "Could not regenerate this paragraph.");
  }
  if (validation.status !== "pass") {
    return errorResponse(422, "unverified_draft", "Couldn't rewrite this paragraph while keeping it backed by your resume and this job.");
  }

  // The model always returns plain text (prompts/cover-letter-paragraph@v1.md has no notion
  // of rich text) - store it unformatted, replacing whatever bold/italic the user had applied
  // to the paragraph being thrown away.
  paragraphs[parsed.data.paragraph_index] = escapeHtml(paragraph);
  const content = joinParagraphsHtml(paragraphs);
  const { error } = await supabase.from("cover_letters").update({ content }).eq("id", id);
  if (error) return errorResponse(500, "internal_error", "Could not save this paragraph.");

  return NextResponse.json({ id, content });
}
