import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ResumeLibrary } from "@/components/ResumeLibrary";
import { mockApi } from "@/tests/fakeApi";
import type { LibraryVersion, ResumeSummary } from "@/lib/types";

vi.mock("@/lib/auth", () => ({ getAccessToken: async () => "dev-local" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const RESUMES = "GET /resumes";
const VERSIONS = "GET /versions";

function resume(overrides: Partial<ResumeSummary> = {}): ResumeSummary {
  return { id: "r1", filename: "jordan.docx", created_at: "2026-01-01T00:00:00Z", ...overrides };
}

function version(overrides: Partial<LibraryVersion> = {}): LibraryVersion {
  return {
    id: "v1",
    resume_id: "r1",
    resume_filename: "jordan.docx",
    job_id: "j1",
    company: "Acme Corp",
    role_title: "Backend Engineer",
    accepted_changes: 3,
    application_status: "none",
    locked: false,
    download_url: "/versions/v1/download",
    created_at: "2026-03-15T00:00:00Z",
    ...overrides,
  };
}

function renderLibrary(handlers: Record<string, unknown> = {}) {
  const api = mockApi({
    [RESUMES]: { body: [resume()] },
    [VERSIONS]: { body: [version()] },
    ...handlers,
  });
  render(<ResumeLibrary />);
  return { ...api, user: userEvent.setup() };
}

const table = () => screen.findByRole("table");
const rowFor = async (company: string) => within(await table()).getByRole("row", { name: new RegExp(company) });

describe("ResumeLibrary", () => {
  it("lists the master resume and shows the table with company, role, date, and change count", async () => {
    renderLibrary();

    expect(await screen.findByText("jordan.docx")).toBeTruthy();
    const row = await rowFor("Acme Corp");
    expect(within(row).getByText("Backend Engineer")).toBeTruthy();
    expect(within(row).getByText("3")).toBeTruthy();
    expect(within(row).getByText("Not linked")).toBeTruthy();
    expect(screen.getByText(/3\/15\/2026|15\/03\/2026/)).toBeTruthy();
  });

  it("shows an empty state when there are no tailored versions yet", async () => {
    renderLibrary({ [VERSIONS]: { body: [] } });

    expect(await screen.findByText(/No tailored versions yet/)).toBeTruthy();
  });

  it("finds a version by typing the company into search", async () => {
    const { user } = renderLibrary({
      [VERSIONS]: { body: [version({ id: "v1", company: "Acme Corp" }), version({ id: "v2", company: "Beta LLC" })] },
    });

    await screen.findByRole("table");
    await user.type(screen.getByLabelText("Search by company or role"), "beta");

    expect(await rowFor("Beta LLC")).toBeTruthy();
    expect(within(await table()).queryByText("Acme Corp")).toBeNull();
    expect(screen.getByText("Tailored versions (1 of 2)")).toBeTruthy();
  });

  it("filters by the company dropdown", async () => {
    const { user } = renderLibrary({
      [VERSIONS]: { body: [version({ id: "v1", company: "Acme Corp" }), version({ id: "v2", company: "Beta LLC" })] },
    });

    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Filter by company"), "Beta LLC");

    expect(await rowFor("Beta LLC")).toBeTruthy();
    expect(within(await table()).queryByText("Acme Corp")).toBeNull();
  });

  it("filters by the role dropdown", async () => {
    const { user } = renderLibrary({
      [VERSIONS]: {
        body: [
          version({ id: "v1", company: "Acme Corp", role_title: "Backend Engineer" }),
          version({ id: "v2", company: "Acme Corp", role_title: "Frontend Engineer" }),
        ],
      },
    });

    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Filter by role"), "Frontend Engineer");

    const row = await rowFor("Acme Corp");
    expect(within(row).getByText("Frontend Engineer")).toBeTruthy();
    expect(within(await table()).queryByText("Backend Engineer")).toBeNull();
  });

  it("downloads a found version with the auth header attached", async () => {
    const createObjectURL = vi.fn(() => "blob:mock-url");
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const { user, calls } = renderLibrary({
      "GET /versions/v1/download": {
        raw: true,
        body: "docx bytes",
        headers: { "content-disposition": 'attachment; filename="jordan-tailored.docx"' },
      },
    });

    const row = await rowFor("Acme Corp");
    await user.click(within(row).getByRole("button", { name: "Download" }));

    await vi.waitFor(() => expect(createObjectURL).toHaveBeenCalledOnce());
    const downloadCall = calls.find((c) => c.key === "GET /versions/v1/download");
    expect(new Headers(downloadCall?.init.headers).get("authorization")).toBe("Bearer dev-local");
  });

  it("has a Preview link to a read-only view of the version", async () => {
    renderLibrary();

    const row = await rowFor("Acme Corp");
    const link = within(row).getByRole("link", { name: "Preview" });
    expect(link.getAttribute("href")).toBe("/resumes/r1/jobs/j1/versions/v1/preview");
  });

  it("duplicates a version and adds the copy as a new row", async () => {
    const { user, calls } = renderLibrary({
      "POST /versions/v1/duplicate": {
        status: 201,
        body: {
          id: "v2",
          resume_id: "r1",
          job_id: "j1",
          change_set: { p7: "x", p10: "y" },
          authorship: { p7: "ai", p10: "ai" },
          export_warnings: [],
          application_status: "none",
          locked: false,
          download_url: "/versions/v2/download",
          created_at: "2026-03-16T00:00:00Z",
        },
      },
    });

    const row = await rowFor("Acme Corp");
    await user.click(within(row).getByRole("button", { name: "Duplicate" }));

    await vi.waitFor(async () => expect(within(await table()).getAllByRole("row")).toHaveLength(3)); // header + 2
    expect(screen.getByText("Tailored versions (2 of 2)")).toBeTruthy();
    expect(calls.some((c) => c.key === "POST /versions/v1/duplicate")).toBe(true);
  });

  it("marking a version linked to an application locks it", async () => {
    const PATH = "PUT /versions/v1/application-status";
    const { user, calls } = renderLibrary({
      [PATH]: {
        body: {
          id: "v1",
          resume_id: "r1",
          job_id: "j1",
          change_set: {},
          authorship: {},
          export_warnings: [],
          application_status: "submitted",
          locked: true,
          download_url: "/versions/v1/download",
          created_at: "2026-03-15T00:00:00Z",
        },
      },
    });

    const row = await rowFor("Acme Corp");
    await user.click(within(row).getByRole("button", { name: "Not linked" }));

    expect(await within(row).findByText(/Locked · Linked to application/)).toBeTruthy();
    expect(JSON.parse(String(calls.find((c) => c.key === PATH)?.init.body))).toEqual({ status: "submitted" });
    expect(screen.getByRole("status").textContent).toMatch(/Linked the Acme Corp version/);
  });

  it("shows a lock icon on a locked row, and no clickable application toggle", async () => {
    renderLibrary({ [VERSIONS]: { body: [version({ application_status: "submitted", locked: true })] } });

    const row = await rowFor("Acme Corp");
    expect(within(row).getByRole("img", { name: /Locked/ })).toBeTruthy();
    expect(within(row).getByText(/Locked · Linked to application/)).toBeTruthy();
    expect(within(row).queryByRole("button", { name: "Linked to application" })).toBeNull();
    expect(within(row).queryByRole("button", { name: "Not linked" })).toBeNull();
  });

  it("keeps Preview, Download and Duplicate enabled on a locked row", async () => {
    renderLibrary({ [VERSIONS]: { body: [version({ application_status: "submitted", locked: true })] } });

    const row = await rowFor("Acme Corp");
    expect(within(row).getByRole("link", { name: "Preview" })).toBeTruthy();
    expect(within(row).getByRole("button", { name: "Download" })).toHaveProperty("disabled", false);
    expect(within(row).getByRole("button", { name: "Duplicate" })).toHaveProperty("disabled", false);
  });

  it("shows a load error when the library can't be fetched", async () => {
    mockApi({ [RESUMES]: { status: 503, body: { error: { code: "network_error" } } }, [VERSIONS]: { body: [] } });
    render(<ResumeLibrary />);

    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});
