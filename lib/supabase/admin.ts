import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/** Service-role client: bypasses row-level security. Server-only — never import this from a
 * client component, and never forward SUPABASE_SERVICE_ROLE_KEY to the browser. Reserved for
 * background jobs (Inngest functions) that must act across users' rows, e.g. during export. */
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
