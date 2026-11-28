import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { LandingPage } from "@/components/LandingPage";

// jsdom has no IntersectionObserver; framer-motion's whileInView needs one to mount at all.
beforeAll(() => {
  class MockIntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // @ts-expect-error - minimal stub, not a full IntersectionObserver implementation
  window.IntersectionObserver = MockIntersectionObserver;
});

afterEach(cleanup);

describe("LandingPage", () => {
  it("has a primary CTA and a secondary link into the app, with no login anywhere", () => {
    render(<LandingPage />);

    const ctas = screen.getAllByRole("link", { name: /Try it now|Open the app|Upload your resume/ });
    expect(ctas.length).toBeGreaterThan(0);
    for (const cta of ctas) {
      expect(cta.getAttribute("href")).toBe("/app");
    }
    expect(screen.queryByRole("link", { name: /sign in|log in/i })).toBeNull();
  });

  it("scrolls to the steps section instead of navigating away", () => {
    render(<LandingPage />);

    const link = screen.getByRole("link", { name: "See how it works" });
    expect(link.getAttribute("href")).toBe("#how-it-works");
    expect(document.getElementById("how-it-works")).toBeTruthy();
  });

  it("answers the honest questions a first-time visitor would have", () => {
    render(<LandingPage />);

    expect(screen.getByText("Will it ever make something up about my experience?")).toBeTruthy();
    expect(screen.getByText("Do I need to create an account?")).toBeTruthy();
    expect(screen.getByText(/No sign-up, no password/)).toBeTruthy();
  });

  it("never claims fake trust signals like user counts or customer names", () => {
    render(<LandingPage />);

    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/trusted by [\d,]+/i);
    expect(text).not.toMatch(/\d(\.\d)?\s*(stars?|\/\s*5)/i);
  });

  it("switches the example rewording when a different tab is clicked", async () => {
    const user = userEvent.setup();
    render(<LandingPage />);

    expect(screen.getByText(/Helped coordinate releases across two teams/)).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "LOS integration" }));

    expect(await screen.findByText(/Defined API integration specs across 5 lender partners/)).toBeTruthy();
    expect(screen.getByRole("tab", { name: "LOS integration" }).getAttribute("aria-selected")).toBe("true");
    await waitFor(() => expect(screen.queryByText(/Helped coordinate releases across two teams/)).toBeNull());
  });
});
