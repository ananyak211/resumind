export interface PasswordAuthClient {
  signInWithPassword: (credentials: { email: string; password: string }) => Promise<{
    data: { session: unknown };
    error: { message: string } | null;
  }>;
  signUp: (credentials: { email: string; password: string }) => Promise<{
    data: { session: unknown };
    error: { message: string } | null;
  }>;
}

export type PasswordAuthResult = { ok: true } | { ok: false; message: string };

function isExistingAccountError(message: string): boolean {
  const normalised = message.toLowerCase();
  return normalised.includes("already registered") || normalised.includes("already been registered") || normalised.includes("user already exists");
}

/** Sign in with email and password. If that account does not exist yet, create it. */
export async function signInOrCreate(auth: PasswordAuthClient, email: string, password: string): Promise<PasswordAuthResult> {
  const signIn = await auth.signInWithPassword({ email, password });
  if (!signIn.error && signIn.data.session) return { ok: true };

  const signUp = await auth.signUp({ email, password });
  if (!signUp.error && signUp.data.session) return { ok: true };

  if (signUp.error && isExistingAccountError(signUp.error.message)) {
    return { ok: false, message: "Wrong email or password." };
  }

  if (!signUp.error && !signUp.data.session) {
    return { ok: false, message: "Account created. Confirm the email, then sign in." };
  }

  const raw = signUp.error?.message || signIn.error?.message || "Couldn't sign in. Try again.";
  if (/failed to fetch|network|fetch/i.test(raw)) {
    return { ok: false, message: "Couldn't reach the sign-in service. Try again." };
  }
  return { ok: false, message: raw };
}
