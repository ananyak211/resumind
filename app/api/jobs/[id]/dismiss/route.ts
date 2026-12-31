import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** POST /api/jobs/:id/dismiss (PRD 16.5, M8-4): "Not interested" - excluded from future
 * recommendation listings (and, per M8-4, "improves ranking" - a future refresh pass could
 * use dismissals as negative signal; this route only records the flag the ranking would need
 * for that, which isn't itself implemented). */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { error } = await supabase.from("jobs").update({ dismissed: true }).eq("id", id);
  if (error) return errorResponse(500, "internal_error", "Could not update this job.");

  return NextResponse.json({ id, dismissed: true });
}
