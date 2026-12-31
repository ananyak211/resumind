import { NextResponse } from "next/server";
import { z } from "zod";

import { fetchJobPosting, JobFetchError } from "@/lib/jobs/fetch-posting";
import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const fetchUrlSchema = z.object({ url: z.string().trim().min(1).max(2048) });

/** POST /api/jobs/fetch-url: pulls the text off a pasted job-posting link to pre-fill the JD
 * form. The text still goes through POST /api/jobs's own length checks when the job is created. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const parsed = fetchUrlSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(422, "empty_url", "Paste a job posting link.");

  try {
    return NextResponse.json(await fetchJobPosting(parsed.data.url));
  } catch (error) {
    if (error instanceof JobFetchError) return errorResponse(422, error.code, error.message);
    return errorResponse(500, "fetch_failed", "Couldn't read that page. Paste the job description instead.");
  }
}
