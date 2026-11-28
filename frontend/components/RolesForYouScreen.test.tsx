import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RolesForYouScreen } from "@/components/RolesForYouScreen";
import { accepted, mockApi, task } from "@/tests/fakeApi";
import type { TitleRecommendation, TitleRecommendations } from "@/lib/types";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ROLES = "GET /resumes/resume-1/roles";
const START = "POST /resumes/resume-1/roles";

function title(overrides: Partial<TitleRecommendation> = {}): TitleRecommendation {
  return {
    title: "Senior Backend Engineer",
    band: "Strong",
    stretch: false,
    supporting: [
      { bullet_id: "p7", text: "Led migration of billing service to Python 3.11." },
      { bullet_id: "p14", text: "Python, FastAPI, PostgreSQL" },
    ],
    gaps: ["Kubernetes"],
    ...overrides,
  };
}

function result(titles: TitleRecommendation[]): TitleRecommendations {
  return { resume_id: "resume-1", titles };
}

function renderScreen(handlers: Record<string, unknown> = {}) {
  const api = mockApi({ [ROLES]: { body: result([title()]) }, ...handlers });
  render(<RolesForYouScreen resumeId="resume-1" pollIntervalMs={1} />);
  return api;
}

const group = (name: RegExp) => screen.findByRole("region", { name });

describe("RolesForYouScreen", () => {
  it("loads already-generated recommendations grouped by band", async () => {
    renderScreen({
      [ROLES]: {
        body: result([
          title({ title: "Senior Backend Engineer", band: "Strong" }),
          title({ title: "Platform Engineer", band: "Good" }),
        ]),
      },
    });

    const strong = await group(/^Strong fit \(1\)/);
    expect(within(strong).getByText("Senior Backend Engineer")).toBeTruthy();
    const good = await group(/^Good fit \(1\)/);
    expect(within(good).getByText("Platform Engineer")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /^Explore fit/ })).toBeNull();
  });

  it("shows the supporting resume lines and the gaps", async () => {
    renderScreen();

    expect(await screen.findByText("Led migration of billing service to Python 3.11.")).toBeTruthy();
    expect(screen.getByText("Python, FastAPI, PostgreSQL")).toBeTruthy();
    expect(screen.getByText("Kubernetes")).toBeTruthy();
  });

  it("hides the gaps list when there are no gaps", async () => {
    renderScreen({ [ROLES]: { body: result([title({ gaps: [] })]) } });

    await screen.findByText("Senior Backend Engineer");
    expect(screen.queryByText("Worth building up:")).toBeNull();
  });

  it("labels an adjacent role as a stretch role", async () => {
    renderScreen({ [ROLES]: { body: result([title({ title: "Engineering Manager", stretch: true })]) } });

    const card = (await screen.findByText("Engineering Manager")).closest("li")!;
    expect(within(card).getByText("Stretch role")).toBeTruthy();
  });

  it("does not show a stretch badge for a non-stretch role", async () => {
    renderScreen();

    const card = (await screen.findByText("Senior Backend Engineer")).closest("li")!;
    expect(within(card).queryByText("Stretch role")).toBeNull();
  });

  it("each title has a button that opens the job description screen for this resume", async () => {
    renderScreen();

    const card = (await screen.findByText("Senior Backend Engineer")).closest("li")!;
    const button = within(card).getByRole("link", { name: "Find a job description for this role" });
    expect(button.getAttribute("href")).toBe("/resumes/resume-1/jobs/new");
  });

  it("auto-generates recommendations on first visit when none exist yet", async () => {
    const api = mockApi({
      [ROLES]: [{ status: 404, body: { error: { code: "no_recommendations" } } }, { body: result([title()]) }],
      [START]: accepted("t1"),
      "GET /tasks/t1": task("t1", result([title()])),
    });
    render(<RolesForYouScreen resumeId="resume-1" pollIntervalMs={1} />);

    expect(await screen.findByText("Senior Backend Engineer")).toBeTruthy();
    expect(api.calls.some((c) => c.key === START)).toBe(true);
  });

  it("shows an empty state when no title has enough support", async () => {
    renderScreen({ [ROLES]: { body: result([]) } });

    expect(await screen.findByText(/couldn't find roles with enough support/)).toBeTruthy();
  });

  it("shows a load error for a real failure, without trying to auto-generate", async () => {
    const api = mockApi({ [ROLES]: { status: 503, body: { error: { code: "network_error" } } } });
    render(<RolesForYouScreen resumeId="resume-1" pollIntervalMs={1} />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(api.calls.some((c) => c.key === START)).toBe(false);
  });
});
