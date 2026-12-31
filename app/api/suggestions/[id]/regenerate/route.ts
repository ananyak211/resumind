import { NextResponse } from "next/server";
import { z } from "zod";

import { rewriteBullet } from "@/lib/llm/rewrite";
import { createClient } from "@/lib/supabase/server";
import { allBullets } from "@/lib/tailoring/bullets";
import { generateSuggestion } from "@/lib/tailoring/generate";
import { makeEntailmentJudge } from "@/lib/validator/judge";
import { DEFAULT_TERM_MAP } from "@/lib/validator/term-map";
import type { ResumeContent } from "@/lib/types/resume-content";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const regenerateSchema = z.object({ instruction: z.string().max(200).optional() });

/** POST /api/suggestions/:id/regenerate (PRD 16.5, M4-17): regenerates one card with an
 * optional instruction ("shorter", "lead with the result", "more formal"). The instruction is
 * folded into the requirement text P4 sees, since the prompt itself takes no separate
 * instruction slot - still goes through the same validator and one-regenerate-then-drop rule
 * as the original generation. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => ({}));
  const parsedBody = regenerateSchema.safeParse(body);
  if (!parsedBody.success) return errorResponse(422, "invalid_input", "Invalid instruction.");

  const { data: suggestion, error: loadError } = await supabase.from("suggestions").select("*").eq("id", id).maybeSingle();
  if (loadError || !suggestion) return errorResponse(404, "not_found", "That suggestion could not be found.");

  const { data: session } = await supabase
    .from("tailor_sessions")
    .select("base_version_id, job_id")
    .eq("id", suggestion.session_id)
    .single();
  if (!session) return errorResponse(404, "not_found", "That tailoring session could not be found.");

  const [{ data: version }, { data: requirements }] = await Promise.all([
    supabase.from("resume_versions").select("content, resume_id").eq("id", session.base_version_id).single(),
    supabase.from("job_requirements").select("*").in("id", suggestion.requirement_ids),
  ]);
  if (!version) return errorResponse(404, "not_found", "That resume version could not be found.");

  const { data: facts } = await supabase.from("facts").select("*").eq("resume_id", version.resume_id).eq("bullet_id", suggestion.bullet_id);

  const content = version.content as ResumeContent;
  const bullet = allBullets(content).find((b) => b.id === suggestion.bullet_id);
  if (!bullet) return errorResponse(404, "not_found", "That bullet could not be found in the base version.");

  const requirementText = (requirements ?? []).map((r) => r.text).join("; ") || suggestion.original_text;
  const instruction = parsedBody.data.instruction;
  const requirement = {
    id: suggestion.requirement_ids.join(","),
    text: instruction ? `${requirementText}\n(Also: ${instruction}.)` : requirementText,
  };

  const result = await generateSuggestion({
    requirement,
    requirementIds: suggestion.requirement_ids,
    bullet,
    facts: facts ?? [],
    termMap: DEFAULT_TERM_MAP,
    userId: user.id,
    rewriter: rewriteBullet,
    judge: makeEntailmentJudge(user.id),
  });

  if (!result) {
    return NextResponse.json({ id, dropped: true });
  }

  const { error: updateError } = await supabase
    .from("suggestions")
    .update({
      proposed_text: result.proposed_text,
      cited_fact_ids: result.cited_fact_ids,
      reason: result.reason,
      validation: result.validation,
      status: "pending",
      user_text: null,
      decided_at: null,
    })
    .eq("id", id);
  if (updateError) return errorResponse(500, "internal_error", "Could not save the regenerated suggestion.");

  return NextResponse.json({ id, dropped: false, proposed_text: result.proposed_text, reason: result.reason });
}
