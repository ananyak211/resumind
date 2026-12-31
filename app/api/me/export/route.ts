import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const STORAGE_BUCKETS = ["originals", "versions", "exports", "cover-letters"] as const;

/**
 * GET /api/me/export (PRD 16.5, PF-3): every row this user owns, as JSON, plus a signed URL
 * for every file they have stored. PF-3 asks for "JSON + files" - this returns the JSON with
 * file URLs embedded rather than bundling everything into one zip (no zip library in this
 * stack yet), so "export all data" here means "one JSON file, with working links to every
 * stored file" rather than a single downloadable archive - a known simplification.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const tables = [
    "profiles",
    "resumes",
    "resume_versions",
    "facts",
    "jobs",
    "job_requirements",
    "tailor_sessions",
    "suggestions",
    "clarifications",
    "analysis_issues",
    "cover_letters",
    "applications",
    "application_events",
    "interviews",
    "prep_sets",
    "chat_messages",
    "usage_events",
  ] as const;

  const data: Record<string, unknown> = {};
  for (const table of tables) {
    const { data: rows } = await supabase.from(table).select("*");
    data[table] = rows ?? [];
  }

  const files: { bucket: string; path: string; url: string }[] = [];
  for (const bucket of STORAGE_BUCKETS) {
    const { data: entries } = await supabase.storage.from(bucket).list(user.id, { limit: 1000 });
    for (const entry of entries ?? []) {
      const path = `${user.id}/${entry.name}`;
      const { data: signed } = await supabase.storage.from(bucket).createSignedUrl(path, 15 * 60);
      if (signed) files.push({ bucket, path, url: signed.signedUrl });
    }
  }

  return NextResponse.json({ exported_at: new Date().toISOString(), data, files });
}
