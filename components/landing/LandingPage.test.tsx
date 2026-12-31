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
  it("keeps the hero headline and both CTAs", () => {
    render(<LandingPage />);

    expect(screen.getByRole("heading", { level: 1, name: "One resume. Tailored for every job. Nothing made up." })).not.toBeNull();

    const primary = screen.getAllByRole("link", { name: "Tailor my resume free" });
    const secondary = screen.getAllByRole("link", { name: "Try with a sample resume" });
    expect(primary.length).toBeGreaterThanOrEqual(2);
    expect(secondary.length).toBeGreaterThanOrEqual(2);
    for (const link of primary) expect(link.getAttribute("href")).toBe("/signup");
    for (const link of secondary) expect(link.getAttribute("href")).toBe("/demo");
  });

  it("renders the FAQ questions", () => {
    render(<LandingPage />);
    for (const item of FAQ_ITEMS) {
      expect(screen.getByRole("button", { name: item.q })).not.toBeNull();
    }
  });

  it("gives every feature tile a matching anchor", () => {
    render(<LandingPage />);
    const features = [
      { title: "Tailor for one job", id: "personalization" },
      { title: "Score the resume", id: "analysis" },
      { title: "Ask for an edit", id: "assistant" },
      { title: "Write the letter", id: "cover-letters" },
      { title: "Keep every version", id: "version-library" },
      { title: "Find matching roles", id: "job-recommendations" },
      { title: "Track what you sent", id: "tracker" },
      { title: "Prep from your work", id: "interview-prep" },
      { title: "See what gets replies", id: "insights" },
    ];
    for (const feature of features) {
      const card = screen.getByRole("link", { name: new RegExp(feature.title) });
      expect(card.getAttribute("href")).toBe(`#${feature.id}`);
      expect(document.getElementById(feature.id)).not.toBeNull();
    }
  });

  it("renders the rewritten problem, how-it-works, and trust copy", () => {
    render(<LandingPage />);
    expect(screen.getByRole("heading", { name: "The same resume, sent everywhere" })).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Rewrites that add claims" })).not.toBeNull();
    expect(screen.getByRole("heading", { name: "No record of what you sent" })).not.toBeNull();

    expect(screen.getByRole("heading", { name: "How it works" })).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Drop in your resume" })).not.toBeNull();
    expect(screen.getByRole("button", { name: /Paste the job/ })).not.toBeNull();
    expect(screen.getByRole("button", { name: /Approve only what is true/ })).not.toBeNull();
    expect(screen.getByRole("button", { name: /Download the same file, tailored/ })).not.toBeNull();

    expect(screen.getByRole("heading", { name: "Every rewrite cites a line you already wrote" })).not.toBeNull();
    expect(screen.getByRole("heading", { name: "The original file is never overwritten" })).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Contact details never go to the model" })).not.toBeNull();
    expect(screen.getByRole("link", { name: "Read our privacy policy" }).getAttribute("href")).toBe("/privacy");
  });

  it("sets supporting hero copy in italic", () => {
    render(<LandingPage />);
    const supporting = screen.getByText(/Upload your resume once, paste a job description/);
    expect(supporting.className).toContain("font-italic");
  });

  it("includes Privacy, Terms, and Contact in the footer", () => {
    render(<LandingPage />);
    expect(screen.getAllByRole("link", { name: "Privacy" }).some((link) => link.getAttribute("href") === "/privacy")).toBe(true);
    expect(screen.getAllByRole("link", { name: "Terms" }).some((link) => link.getAttribute("href") === "/terms")).toBe(true);
    expect(screen.getByRole("link", { name: "Contact" }).getAttribute("href")).toBe("mailto:hello@resumind.app");
  });

  it("links Log in / Sign in and Get started from the header", () => {
    render(<LandingPage />);
    expect(screen.getAllByRole("link", { name: "Log in / Sign in" }).some((link) => link.getAttribute("href") === "/login")).toBe(true);
    expect(screen.getAllByRole("link", { name: "Get started" }).some((link) => link.getAttribute("href") === "/signup")).toBe(true);
  });
});
