import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/**
 * GET /api/versions (PRD 16.5, M7-2/M7-3): every version (master and tailored) across the
 * user's resumes, with the job and linked application joined in so the library table can show
 * company, role and application status without a second round trip. Filters (type, company,
 * date range, search by label/company/role - M7-3) are applied in code after the fetch: a
 * personal version library is small enough that this is simpler and clearer than building the
 * equivalent as a chain of postgrest query params against an embedded resource.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const url = new URL(request.url);
  const type = url.searchParams.get("type"); // "master" | "tailored"
  const company = url.searchParams.get("company");
  const from = url.searchParams.get("from"); // ISO date
  const to = url.searchParams.get("to");
  const q = url.searchParams.get("q")?.toLowerCase();

  const { data, error } = await supabase
    .from("resume_versions")
    .select("*, jobs(id, company, title), applications(status)")
    .order("created_at", { ascending: false });
  if (error) return errorResponse(500, "internal_error", "Could not load your versions.");

  type Row = (typeof data)[number];
  const filtered = (data ?? []).filter((row: Row) => {
    if (type && row.kind !== type) return false;
    if (from && row.created_at < from) return false;
    if (to && row.created_at > to) return false;

    const job = (row as { jobs: { company: string | null; title: string | null } | null }).jobs;
    if (company && job?.company?.toLowerCase() !== company.toLowerCase()) return false;

    if (q) {
      const haystack = [row.label, job?.company, job?.title].filter(Boolean).join(" ").toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  return NextResponse.json({ versions: filtered });
}
