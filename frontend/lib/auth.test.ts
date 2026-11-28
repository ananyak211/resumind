import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  localStorage.clear();
  vi.resetModules();
});

describe("getAccessToken", () => {
  it("returns the fixed dev token in dev mode", async () => {
    vi.stubEnv("NEXT_PUBLIC_AUTH_MODE", "dev");
    const { getAccessToken } = await import("@/lib/auth");

    expect(await getAccessToken()).toBe("dev-local");
  });

  it("returns null in supabase mode (no sign-in pages yet)", async () => {
    vi.stubEnv("NEXT_PUBLIC_AUTH_MODE", "supabase");
    const { getAccessToken } = await import("@/lib/auth");

    expect(await getAccessToken()).toBeNull();
  });

  describe("anonymous mode", () => {
    beforeEach(() => vi.stubEnv("NEXT_PUBLIC_AUTH_MODE", "anonymous"));

    it("generates and persists a session id on first use", async () => {
      const { getAccessToken } = await import("@/lib/auth");

      const token = await getAccessToken();

      expect(token).toMatch(/^[0-9a-f-]{36}$/);
      expect(localStorage.getItem("resumind_anonymous_session_id")).toBe(token);
    });

    it("reuses the same id on later calls within the same session", async () => {
      const { getAccessToken } = await import("@/lib/auth");

      const first = await getAccessToken();
      const second = await getAccessToken();

      expect(second).toBe(first);
    });

    it("picks up an id already stored from an earlier visit", async () => {
      localStorage.setItem("resumind_anonymous_session_id", "existing-session-id-1234");
      const { getAccessToken } = await import("@/lib/auth");

      expect(await getAccessToken()).toBe("existing-session-id-1234");
    });

    it("still returns a usable id for this page load if storage is blocked", async () => {
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("storage blocked");
      });
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("storage blocked");
      });
      const { getAccessToken } = await import("@/lib/auth");

      const first = await getAccessToken();
      const second = await getAccessToken();

      expect(first).toMatch(/^[0-9a-f-]{36}$/);
      expect(second).toBe(first); // still consistent within this page load, via the module cache
    });
  });
});
