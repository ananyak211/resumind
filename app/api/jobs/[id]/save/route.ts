import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** POST /api/jobs/:id/save (PRD 16.5, M8-4): "Save (adds to tracker as Saved)" - the same
 * thing a manual tracker add does (M9-5), just entered from a recommendation card instead. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: existing } = await supabase.from("applications").select("id").eq("job_id", id).maybeSingle();
  if (existing) return NextResponse.json({ application_id: existing.id, already_saved: true });

  const { data: application, error } = await supabase
    .from("applications")
    .insert({ user_id: user.id, job_id: id, source: "recommendation", status: "saved" })
    .select("id")
    .single();
  if (error || !application) return errorResponse(500, "internal_error", "Could not save this job.");

  await supabase.from("application_events").insert({ application_id: application.id, from_status: null, to_status: "saved" });

  return NextResponse.json({ application_id: application.id, already_saved: false }, { status: 201 });
}
