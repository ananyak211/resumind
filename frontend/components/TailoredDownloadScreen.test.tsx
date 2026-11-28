import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TailoredDownloadScreen } from "@/components/TailoredDownloadScreen";
import { mockApi } from "@/tests/fakeApi";
import { sampleSuggestionsResult } from "@/tests/fixtures";

vi.mock("@/lib/auth", () => ({ getAccessToken: async () => "dev-local" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const JOB = "GET /jobs/job-1";
const SUGGESTIONS = "GET /resumes/resume-1/jobs/job-1/suggestions";
const VERSIONS = "POST /versions";

function job(overrides: Record<string, unknown> = {}) {
  return { id: "job-1", company: "Acme Corp", ready: true, role_title: "Engineer", requirements: [], ...overrides };
}

function renderScreen(handlers: Record<string, unknown> = {}) {
  const api = mockApi({ [JOB]: { body: job() }, [SUGGESTIONS]: { body: sampleSuggestionsResult() }, ...handlers });
  render(<TailoredDownloadScreen resumeId="resume-1" jobId="job-1" />);
  return { ...api, user: userEvent.setup() };
}

describe("TailoredDownloadScreen", () => {
  it("shows the company name and the changes once loaded", async () => {
    renderScreen();

    expect(await screen.findByRole("heading", { name: "Your resume, tailored for Acme Corp" })).toBeTruthy();
    expect(await screen.findByText("Built billing APIs.")).toBeTruthy();
    expect(screen.getByText("Built billing APIs in Python.")).toBeTruthy();
    expect(screen.getByText(/2 lines reworded/)).toBeTruthy();
    expect(screen.getByText(/1 requirement from the job weren't found/)).toBeTruthy();
  });

  it("says the resume already looks like a strong fit when there's little to change", async () => {
    renderScreen({
      [SUGGESTIONS]: {
        body: { suggestions: [], not_supported: [], discarded: 0, already_fits: 2, fits_well: true },
      },
    });

    expect(await screen.findByText(/already looks like a strong match/)).toBeTruthy();
    expect(screen.queryByText(/lines reworded/)).toBeNull();
  });

  it("creates the version from every surviving suggestion, with no per-bullet review, then downloads", async () => {
    const createObjectURL = vi.fn(() => "blob:mock-url");
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();

    const { user, bodyOf, calls } = renderScreen({
      [VERSIONS]: {
        status: 201,
        body: {
          id: "v1",
          resume_id: "resume-1",
          job_id: "job-1",
          change_set: {},
          authorship: {},
          export_warnings: [],
          download_url: "/versions/v1/download",
          created_at: "2026-01-01T00:00:00Z",
        },
      },
      "GET /versions/v1/download": {
        raw: true,
        body: "fake docx bytes",
        headers: { "content-disposition": 'attachment; filename="acme-tailored.docx"' },
      },
    });

    const button = await screen.findByRole("button", { name: "Download tailored resume for Acme Corp" });
    await user.click(button);

    await vi.waitFor(() => expect(createObjectURL).toHaveBeenCalledOnce());
    expect(bodyOf(VERSIONS)).toEqual({
      resume_id: "resume-1",
      job_id: "job-1",
      changes: { p2: "Built billing APIs in Python.", p3: "Python, SQL, PostgreSQL" },
    });
    const downloadCall = calls.find((c) => c.key === "GET /versions/v1/download");
    expect(new Headers(downloadCall?.init.headers).get("authorization")).toBe("Bearer dev-local");
  });

  it("shows format warnings before downloading, instead of downloading straight away", async () => {
    const { user } = renderScreen({
      [VERSIONS]: {
        status: 201,
        body: {
          id: "v1",
          resume_id: "resume-1",
          job_id: "job-1",
          change_set: {},
          authorship: {},
          export_warnings: [{ block_id: "p2", applied: true, message: "lost some formatting" }],
          download_url: "/versions/v1/download",
          created_at: "2026-01-01T00:00:00Z",
        },
      },
    });

    await user.click(await screen.findByRole("button", { name: "Download tailored resume for Acme Corp" }));

    expect(await screen.findByText("Before you download")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download tailored resume for Acme Corp" })).toBeNull();
  });

  it("links to the full per-bullet review screen as an alternative", async () => {
    renderScreen();

    const link = await screen.findByRole("link", { name: "Review each change individually instead" });
    expect(link.getAttribute("href")).toBe("/resumes/resume-1/jobs/job-1/suggestions");
  });
});
