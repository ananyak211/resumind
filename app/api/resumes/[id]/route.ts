import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/resumes/:id (PRD 16.5): the resume, its parse status, and the current master
 * version's content - what both the "Reading your resume…" poll and the review screen use. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: resume, error } = await supabase.from("resumes").select("*").eq("id", id).maybeSingle();
  if (error || !resume) return errorResponse(404, "not_found", "That resume could not be found.");

  let version = null;
  if (resume.current_master_version_id) {
    const { data } = await supabase
      .from("resume_versions")
      .select("*")
      .eq("id", resume.current_master_version_id)
      .maybeSingle();
    version = data;
  }

  return NextResponse.json({ resume, version });
}
