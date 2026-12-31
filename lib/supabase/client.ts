"use client";

import { createBrowserClient } from "@supabase/ssr";

/** The browser-side Supabase client. One per module load, shared across the app. */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
