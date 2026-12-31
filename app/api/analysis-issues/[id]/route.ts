import { NextResponse } from "next/server";

import { fixIssueWithAi } from "@/lib/llm/analysis-fix";
import { llmErrorToResponse } from "@/lib/llm/error-response";
import { saveNewMasterVersion, withBulletText } from "@/lib/resume-versions";
import { allBullets } from "@/lib/tailoring/bullets";
import { createClient } from "@/lib/supabase/server";
import { analysisIssueActionSchema } from "@/lib/types/analysis";
import { runValidation } from "@/lib/validator";
import type { ResumeContent } from "@/lib/types/resume-content";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/**
 * PATCH /api/analysis-issues/:id (PRD 16.5, M3-4/M3-5/M3-6) - see analysisIssueActionSchema's
 * own comment for what each action does. "Fix with AI" and "answer_clarification" never touch
 * the resume or the issue's status (M3-6: "score updates only after a fix is accepted") - they
 * only return a proposal or a question for the card to show; "accept" is the one action that
 * actually changes anything.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = analysisIssueActionSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "A valid action is required.");

  const { data: issue, error: loadError } = await supabase.from("analysis_issues").select("*").eq("id", id).maybeSingle();
  if (loadError || !issue) return errorResponse(404, "not_found", "That issue could not be found.");

  if (parsed.data.action === "dismiss") {
    const { error } = await supabase.from("analysis_issues").update({ status: "dismissed" }).eq("id", id);
    if (error) return errorResponse(500, "internal_error", "Could not dismiss this issue.");
    return NextResponse.json({ id, status: "dismissed" });
  }

  if (parsed.data.action === "fix_with_ai" || parsed.data.action === "answer_clarification") {
    if (!issue.bullet_id) return errorResponse(422, "not_bullet_level", "This issue isn't tied to a single bullet to fix with AI.");

    const { data: resume } = await supabase.from("resumes").select("current_master_version_id").eq("id", issue.resume_id).maybeSingle();
    if (!resume?.current_master_version_id) return errorResponse(404, "not_found", "This resume has no current master version.");

    const { data: version } = await supabase.from("resume_versions").select("content").eq("id", resume.current_master_version_id).single();
    const content = version?.content as ResumeContent | undefined;
    const bullet = content ? allBullets(content).find((b) => b.id === issue.bullet_id) : undefined;
    if (!bullet) return errorResponse(404, "not_found", "That bullet could not be found in the current master.");

    const { data: facts } = await supabase.from("facts").select("*").eq("resume_id", issue.resume_id).eq("bullet_id", issue.bullet_id);
    const factsForPrompt =
      parsed.data.action === "answer_clarification"
        ? [...(facts ?? []), { id: "user_answer", type: "user_provided", value: parsed.data.answer, bullet_id: issue.bullet_id }]
        : (facts ?? []);

    let output: Awaited<ReturnType<typeof fixIssueWithAi>>;
    try {
      output = await fixIssueWithAi({
        issueTitle: issue.title,
        issueHowToFix: issue.how_to_fix ?? "",
        bulletText: bullet.text,
        facts: factsForPrompt,
        userId: user.id,
      });
    } catch (err) {
      return llmErrorToResponse(err) ?? errorResponse(500, "internal_error", "Could not fix this with AI.");
    }

    if (output.needs_input || !output.proposed) {
      return NextResponse.json({ needs_input: true, question: output.question ?? "Can you give me a bit more detail?" });
    }

    const validation = await runValidation(
      { original: bullet.text, proposed: output.proposed, facts: facts ?? [], anchor: bullet.anchor },
      { userId: user.id },
    );
    if (validation.status !== "pass") {
      // Never show unvalidated AI text (CLAUDE.md rule 3) - ask for more detail instead.
      return NextResponse.json({ needs_input: true, question: "I couldn't back that up with your resume. What detail is missing?" });
    }

    return NextResponse.json({ needs_input: false, proposed: output.proposed });
  }

  // action === "accept"
  if (issue.bullet_id) {
    if (!parsed.data.text) return errorResponse(422, "invalid_input", "Text is required to accept a bullet-level fix.");

    const { data: resume } = await supabase.from("resumes").select("current_master_version_id").eq("id", issue.resume_id).maybeSingle();
    if (!resume?.current_master_version_id) return errorResponse(404, "not_found", "This resume has no current master version.");

    const { data: version } = await supabase.from("resume_versions").select("content").eq("id", resume.current_master_version_id).single();
    if (!version) return errorResponse(404, "not_found", "The current master version could not be found.");

    const updated = withBulletText(version.content as ResumeContent, issue.bullet_id, parsed.data.text);
    await saveNewMasterVersion(supabase, issue.resume_id, user.id, updated);
  }

  const { error } = await supabase.from("analysis_issues").update({ status: "fixed" }).eq("id", id);
  if (error) return errorResponse(500, "internal_error", "Could not mark this issue fixed.");

  return NextResponse.json({ id, status: "fixed" });
}
