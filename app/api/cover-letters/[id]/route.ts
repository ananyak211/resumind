import { NextResponse } from "next/server";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/cover-letters/:id (PRD 16.5): the letter plus its job (M6-7 "linked to the job"). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: coverLetter, error } = await supabase.from("cover_letters").select("*").eq("id", id).maybeSingle();
  if (error || !coverLetter) return errorResponse(404, "not_found", "That cover letter could not be found.");

  const { data: job } = await supabase.from("jobs").select("*").eq("id", coverLetter.job_id).maybeSingle();

  return NextResponse.json({ cover_letter: coverLetter, job });
}

const updateSchema = z.object({ content: z.string().min(1) });

/** PATCH /api/cover-letters/:id (M6-5's rich-text editor: a direct edit, not a regenerate).
 * This is the user's own text, same as the resume editor's free-form bullet edits - it
 * doesn't go back through the validator (CLAUDE.md rule 3 is about AI output, not the user's
 * own words). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "Content is required.");

  const { error } = await supabase.from("cover_letters").update({ content: parsed.data.content }).eq("id", id);
  if (error) return errorResponse(500, "internal_error", "Could not save this cover letter.");

  return NextResponse.json({ id, content: parsed.data.content });
}
