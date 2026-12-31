import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/jobs/:id (PRD 16.5): the job row plus its analysed requirements - `parsed` is null
 * until the analyze-job Inngest job finishes (M4-3's confirmation screen polls this). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: job, error } = await supabase.from("jobs").select("*").eq("id", id).maybeSingle();
  if (error || !job) return errorResponse(404, "not_found", "That job could not be found.");

  const { data: requirements } = await supabase.from("job_requirements").select("id, text, kind, importance, keywords").eq("job_id", id);

  return NextResponse.json({ job, requirements: requirements ?? [] });
}
