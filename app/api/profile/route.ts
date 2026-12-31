import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { profileUpdateSchema } from "@/lib/types/profile";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** PATCH profile (PRD 3.3 step 3): target roles, locations, experience level - profile
 * metadata only, never written into the resume (enforced simply by never touching
 * resumes/resume_versions here). */
export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const parsed = profileUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(422, "invalid_request", "That update was not in the expected shape.");

  const { data, error } = await supabase.from("profiles").update(parsed.data).eq("id", user.id).select("*").single();
  if (error || !data) return errorResponse(500, "internal_error", "Could not update your profile.");

  return NextResponse.json(data);
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (error || !data) return errorResponse(404, "not_found", "Profile not found.");

  return NextResponse.json(data);
}
