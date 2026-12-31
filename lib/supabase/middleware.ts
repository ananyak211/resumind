import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

// Routes anyone can reach without a session. Everything else requires one (PF-1/PF-4).
const PUBLIC_PATHS = ["/", "/login", "/signup", "/auth/callback", "/demo", "/privacy", "/terms"];

function isPublic(pathname: string): boolean {
  return (
    PUBLIC_PATHS.includes(pathname) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/inngest") || // Inngest calls in server-to-server, no user session
    pathname === "/favicon.ico"
  );
}

/** Refreshes the Supabase auth session on every request and redirects signed-out users away
 * from app routes. Must run on every request that might read or write the session cookie —
 * see middleware.ts at the project root for where this is wired in. */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Revalidates the session with Supabase Auth (not just decoding the cookie) - required so an
  // expired or revoked session (PF-4: 30-day inactivity expiry) is caught here, not deeper in
  // the app.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && !isPublic(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  return response;
}
