import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

/** Exchanges the magic-link / OAuth code Supabase redirects back with for a session cookie,
 * then sends the user on to wherever they were headed (PF-1). */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/dashboard";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
