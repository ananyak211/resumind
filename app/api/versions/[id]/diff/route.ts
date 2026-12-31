import { NextResponse } from "next/server";

import { diffVersionAgainstBase } from "@/lib/versions/diff";
import { createClient } from "@/lib/supabase/server";
import type { ResumeContent } from "@/lib/types/resume-content";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** GET /api/versions/:id/diff (PRD 16.5): the bullet-level diff on its own, for a caller that
 * only needs the diff (the detail route above embeds the same thing for the full page). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data: version, error } = await supabase.from("resume_versions").select("content, parent_version_id").eq("id", id).maybeSingle();
  if (error || !version) return errorResponse(404, "not_found", "That version could not be found.");

  if (!version.parent_version_id) return NextResponse.json({ diff: [] });

  const { data: baseVersion } = await supabase.from("resume_versions").select("content").eq("id", version.parent_version_id).maybeSingle();
  if (!baseVersion) return NextResponse.json({ diff: [] });

  const diff = diffVersionAgainstBase(baseVersion.content as ResumeContent, version.content as ResumeContent);
  return NextResponse.json({ diff });
}
