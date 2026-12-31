import { NextResponse } from "next/server";
import { z } from "zod";

import { llmErrorToResponse } from "@/lib/llm/error-response";
import { saveNewMasterVersion } from "@/lib/resume-versions";
import { createClient } from "@/lib/supabase/server";
import { resumeContentSchema } from "@/lib/types/resume-content";

const contentRequestSchema = z.object({ content: resumeContentSchema });

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** PUT /api/resumes/:id/content (PRD 16.5, M2-3): save master edits from the /resume/edit
 * form - a new master version, same mechanics as the onboarding review confirm. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: resume, error: loadError } = await supabase.from("resumes").select("id").eq("id", id).maybeSingle();
  if (loadError || !resume) return errorResponse(404, "not_found", "That resume could not be found.");

  const parsed = contentRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(422, "invalid_request", "That content was not in the expected shape.");

  const content = { ...parsed.data.content };
  delete content.review_warnings; // never carried past the initial parse/review step

  try {
    const { versionId, factCount } = await saveNewMasterVersion(supabase, id, user.id, content);
    return NextResponse.json({ versionId, factCount });
  } catch (err) {
    return llmErrorToResponse(err) ?? errorResponse(500, "internal_error", "Could not save your changes.");
  }
}
