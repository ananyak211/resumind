// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import LoginPage from "@/app/login/page";
import SignupPage from "@/app/signup/page";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      signInWithOtp: async () => ({ error: null }),
      signInWithOAuth: async () => ({ error: null }),
    },
  }),
}));

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() {
      return false;
    },
  })) as typeof window.matchMedia;
});

afterEach(cleanup);

describe("Auth pages", () => {
  it("renders the split signup page with a login cross-link", () => {
    render(<SignupPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Get started" })).not.toBeNull();
    expect(screen.getAllByText("Your format stays yours").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Facts only").length).toBeGreaterThan(0);
    expect(screen.getAllByText("You approve every change").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Sign up with email" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Continue with Google" })).not.toBeNull();
    expect(screen.getAllByRole("link", { name: "Log in / Sign in" }).some((link) => link.getAttribute("href") === "/login")).toBe(true);
  });

  it("renders the login page with a signup cross-link", () => {
    render(<LoginPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Log in / Sign in" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Send me a sign-in link" })).not.toBeNull();
    expect(screen.getAllByRole("link", { name: "Get started" }).some((link) => link.getAttribute("href") === "/signup")).toBe(true);
  });
});
