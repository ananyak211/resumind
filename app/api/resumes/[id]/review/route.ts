import { NextResponse } from "next/server";
import { z } from "zod";

import { llmErrorToResponse } from "@/lib/llm/error-response";
import { saveNewMasterVersion } from "@/lib/resume-versions";
import { createClient } from "@/lib/supabase/server";
import { resumeContentSchema } from "@/lib/types/resume-content";

const reviewRequestSchema = z.object({
  content: resumeContentSchema,
});

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/**
 * PATCH /api/resumes/:id/review (PRD M1-7): "Looks right" - confirms the (possibly corrected)
 * parsed content. Since resume_versions is insert-only (immutable, CLAUDE.md rule 2), a
 * confirmed correction is a *new* master version, not an edit of the parse-time one; the fact
 * ledger is rebuilt from the confirmed content, matching section 4's acceptance criterion
 * ("the ledger and master version update").
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: resume, error: loadError } = await supabase.from("resumes").select("*").eq("id", id).maybeSingle();
  if (loadError || !resume) return errorResponse(404, "not_found", "That resume could not be found.");
  if (resume.parse_status !== "ready") {
    return errorResponse(409, "not_ready", "This resume is still being read. Try again in a moment.");
  }

  const parsedBody = reviewRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsedBody.success) return errorResponse(422, "invalid_request", "The corrected content was not in the expected shape.");

  // review_warnings only ever applied to the parse-time draft - a confirmed version has none.
  const confirmedContent = { ...parsedBody.data.content };
  delete confirmedContent.review_warnings;

  try {
    const { versionId, factCount } = await saveNewMasterVersion(supabase, id, user.id, confirmedContent);
    return NextResponse.json({ versionId, factCount });
  } catch (err) {
    return llmErrorToResponse(err) ?? errorResponse(500, "internal_error", "Could not save the confirmed resume.");
  }
}
