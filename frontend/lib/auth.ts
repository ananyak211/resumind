// Access tokens for API calls. Supabase sign-in replaces the dev branch in the auth task.

const AUTH_MODE = process.env.NEXT_PUBLIC_AUTH_MODE ?? "supabase";

/** Must match a backend running with AUTH_MODE=dev. Local development only. */
const DEV_TOKEN = "dev-local";

/** Must match a backend running with AUTH_MODE=anonymous: the public, no-signup mode. */
const ANONYMOUS_SESSION_KEY = "resumind_anonymous_session_id";

let cachedAnonymousId: string | null = null;

/**
 * No account, no password: a random id generated once per browser and sent as the bearer
 * token. The backend treats that id itself as the owner id (app/api/auth.py's
 * AnonymousTokenVerifier). Losing it (clearing storage, a different browser) means losing
 * access to that data, the same tradeoff any local-only app makes.
 */
function getOrCreateAnonymousId(): string {
  if (cachedAnonymousId) return cachedAnonymousId;
  try {
    const existing = localStorage.getItem(ANONYMOUS_SESSION_KEY);
    if (existing) {
      cachedAnonymousId = existing;
      return existing;
    }
  } catch {
    // Storage blocked (private browsing, locked-down settings): fall through and generate
    // one for this page load only, below.
  }
  const created = crypto.randomUUID();
  cachedAnonymousId = created;
  try {
    localStorage.setItem(ANONYMOUS_SESSION_KEY, created);
  } catch {
    // Couldn't persist it; it still works for the rest of this page load.
  }
  return created;
}

export async function getAccessToken(): Promise<string | null> {
  if (AUTH_MODE === "dev") return DEV_TOKEN;
  if (AUTH_MODE === "anonymous") return getOrCreateAnonymousId();
  return null; // Supabase session lookup goes here once sign-in pages exist.
}
