// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import LandingPage from "@/app/page";
import { FAQ_ITEMS } from "@/components/landing/Faq";

beforeAll(() => {
  class MockIntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.IntersectionObserver = MockIntersectionObserver as unknown as typeof IntersectionObserver;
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

describe("Landing page", () => {
  it("keeps the PRD headline and both hero CTAs", () => {
    render(<LandingPage />);

    expect(screen.getByRole("heading", { level: 1, name: "One resume. Tailored for every job. Nothing made up." })).not.toBeNull();

    const primary = screen.getAllByRole("link", { name: "Tailor my resume free" });
    const secondary = screen.getAllByRole("link", { name: "Try with a sample resume" });
    expect(primary.length).toBeGreaterThanOrEqual(2);
    expect(secondary.length).toBeGreaterThanOrEqual(2);
    for (const link of primary) expect(link.getAttribute("href")).toBe("/signup");
    for (const link of secondary) expect(link.getAttribute("href")).toBe("/demo");
  });

  it("renders the required FAQ questions", () => {
    render(<LandingPage />);
    for (const item of FAQ_ITEMS) {
      expect(screen.getByRole("button", { name: item.q })).not.toBeNull();
    }
  });

  it("gives every feature card a matching anchor", () => {
    render(<LandingPage />);
    const titles = [
      "Personalization",
      "Analysis",
      "Assistant",
      "Cover letters",
      "Version library",
      "Job recommendations",
      "Tracker",
      "Interview prep",
      "Insights",
    ];
    for (const title of titles) {
      const id = title.toLowerCase().replace(/\s+/g, "-");
      const card = screen.getByRole("link", { name: new RegExp(title) });
      expect(card.getAttribute("href")).toBe(`#${id}`);
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it("includes Privacy, Terms, and Contact in the footer", () => {
    render(<LandingPage />);
    expect(screen.getAllByRole("link", { name: "Privacy" }).some((link) => link.getAttribute("href") === "/privacy")).toBe(true);
    expect(screen.getAllByRole("link", { name: "Terms" }).some((link) => link.getAttribute("href") === "/terms")).toBe(true);
    expect(screen.getByRole("link", { name: "Contact" }).getAttribute("href")).toBe("mailto:hello@resumind.app");
  });
});
