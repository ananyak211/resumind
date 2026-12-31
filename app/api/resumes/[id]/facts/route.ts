import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/resumes/:id/facts (PRD M1-8): "What we'll treat as true" - the review screen's
 * facts panel reads this per bullet. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: resume } = await supabase.from("resumes").select("id").eq("id", id).maybeSingle();
  if (!resume) return errorResponse(404, "not_found", "That resume could not be found.");

  const { data: facts, error } = await supabase.from("facts").select("*").eq("resume_id", id);
  if (error) return errorResponse(500, "internal_error", "Could not load facts.");

  return NextResponse.json({ facts: facts ?? [] });
}
