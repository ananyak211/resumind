import { describe, expect, it, vi } from "vitest";

import { signInOrCreate, type PasswordAuthClient } from "@/lib/auth-password";

function client(overrides: Partial<PasswordAuthClient> = {}): PasswordAuthClient {
  return {
    signInWithPassword: vi.fn(async () => ({ data: { session: { id: "s1" } }, error: null })),
    signUp: vi.fn(async () => ({ data: { session: { id: "s2" } }, error: null })),
    ...overrides,
  };
}

describe("signInOrCreate", () => {
  it("signs in when the email and password already match an account", async () => {
    const auth = client();
    await expect(signInOrCreate(auth, "ananyak211@gmail.com", "secret-pass")).resolves.toEqual({ ok: true });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "ananyak211@gmail.com", password: "secret-pass" });
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("creates the account when sign-in fails and the email is new", async () => {
    const auth = client({
      signInWithPassword: vi.fn(async () => ({ data: { session: null }, error: { message: "Invalid login credentials" } })),
    });
    await expect(signInOrCreate(auth, "ananyak211@gmail.com", "secret-pass")).resolves.toEqual({ ok: true });
    expect(auth.signUp).toHaveBeenCalledWith({ email: "ananyak211@gmail.com", password: "secret-pass" });
  });

  it("reports a connection error when Supabase cannot be reached", async () => {
    const auth = client({
      signInWithPassword: vi.fn(async () => ({ data: { session: null }, error: { message: "Failed to fetch" } })),
      signUp: vi.fn(async () => ({ data: { session: null }, error: { message: "Failed to fetch" } })),
    });
    await expect(signInOrCreate(auth, "ananyak211@gmail.com", "secret-pass")).resolves.toEqual({
      ok: false,
      message: "Couldn't reach the sign-in service. Try again.",
    });
  });

  it("reports a wrong password when the account already exists", async () => {
    const auth = client({
      signInWithPassword: vi.fn(async () => ({ data: { session: null }, error: { message: "Invalid login credentials" } })),
      signUp: vi.fn(async () => ({ data: { session: null }, error: { message: "User already registered" } })),
    });
    await expect(signInOrCreate(auth, "ananyak211@gmail.com", "wrong-pass")).resolves.toEqual({
      ok: false,
      message: "Wrong email or password.",
    });
  });
});
