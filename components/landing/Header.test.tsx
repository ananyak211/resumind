// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { LandingHeader } from "@/components/landing/Header";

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

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

describe("Landing header", () => {
  it("scrolls to a same-page section after a mobile menu hash click", async () => {
    const target = document.createElement("section");
    target.id = "features";
    const scrollIntoView = vi.fn();
    target.scrollIntoView = scrollIntoView;
    document.body.appendChild(target);

    render(<LandingHeader />);
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const mobileFeatures = screen.getAllByRole("link", { name: "Features" }).find((link) => link.className.includes("py-2"));
    expect(mobileFeatures).toBeDefined();
    fireEvent.click(mobileFeatures!);

    expect(window.location.hash).toBe("#features");
    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalled();
    });
  });
});
