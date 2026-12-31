import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** The server-side Supabase client — for server components, server actions, and route
 * handlers. Reads/writes auth cookies via the Next.js cookies() API. */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called from a Server Component where cookies can't be set; the middleware
            // below refreshes the session instead, so this is safe to ignore.
          }
        },
      },
    },
  );
}
