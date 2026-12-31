import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const STORAGE_BUCKETS = ["originals", "versions", "exports", "cover-letters"] as const;

/**
 * DELETE /api/me (PRD 16.5, PF-3): removes every stored file, then the auth user - every
 * owned table cascades from `profiles.id references auth.users(id) on delete cascade`
 * (0001_profiles.sql) through the rest of the schema's own `on delete cascade` chains, so
 * deleting the auth user is what actually removes every row; this route's own job is the
 * files, which cascading deletes never touch.
 */
export async function DELETE() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const admin = createAdminClient();

  for (const bucket of STORAGE_BUCKETS) {
    const { data: entries } = await admin.storage.from(bucket).list(user.id, { limit: 1000 });
    const paths = (entries ?? []).map((entry) => `${user.id}/${entry.name}`);
    if (paths.length > 0) await admin.storage.from(bucket).remove(paths);
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return errorResponse(500, "internal_error", "Could not delete your account.");

  return NextResponse.json({ deleted: true });
}
