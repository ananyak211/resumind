import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { interviewCreateSchema } from "@/lib/types/tracker";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** POST /api/applications/:id/interviews (PRD 16.5, M9-7): date, round, interviewer. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = interviewCreateSchema.safeParse({ ...body, application_id: id });
  if (!parsed.success) return errorResponse(422, "invalid_input", "Invalid interview details.");

  const { data: interview, error } = await supabase.from("interviews").insert(parsed.data).select("*").single();
  if (error || !interview) return errorResponse(500, "internal_error", "Could not save this interview.");

  return NextResponse.json({ interview }, { status: 201 });
}
