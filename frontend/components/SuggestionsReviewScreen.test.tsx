import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SuggestionsReviewScreen } from "@/components/SuggestionsReviewScreen";
import { mockApi } from "@/tests/fakeApi";
import { sampleResume, sampleSuggestionsResult } from "@/tests/fixtures";

vi.mock("@/lib/auth", () => ({ getAccessToken: async () => "dev-local" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const RESUME = "GET /resumes/resume-1";
const SUGGESTIONS = "GET /resumes/resume-1/jobs/job-1/suggestions";
const VERSIONS = "POST /versions";

function renderScreen(handlers: Record<string, unknown> = {}) {
  const api = mockApi({ [RESUME]: { body: sampleResume() }, [SUGGESTIONS]: { body: sampleSuggestionsResult() }, ...handlers });
  render(<SuggestionsReviewScreen resumeId="resume-1" jobId="job-1" />);
  return { ...api, user: userEvent.setup() };
}

const preview = () => screen.findByLabelText("Live resume preview");
const cardFor = async (requirementText: string) =>
  (await screen.findAllByText(requirementText))
    .map((el) => el.closest("li"))
    .find((li) => li)! as HTMLLIElement;

describe("SuggestionsReviewScreen", () => {
  it("shows the disclaimer and starts with the original text in the preview", async () => {
    renderScreen();

    expect(await screen.findByText("Only keep changes that are true for you.")).toBeTruthy();
    const view = await preview();
    expect(within(view).getByText("Built billing APIs.")).toBeTruthy();
    expect(within(view).queryByText("AI suggested")).toBeNull();
    expect(screen.getByText("0 accepted · 0 edited · 0 rejected · 2 not yet reviewed")).toBeTruthy();
  });

  it("accepting a suggestion updates the preview with the AI's wording and a tag", async () => {
    const { user } = renderScreen();

    const card = await cardFor("Strong Python");
    await user.click(within(card).getByRole("button", { name: "Accept" }));

    const view = await preview();
    expect(within(view).getByText("Built billing APIs in Python.")).toBeTruthy();
    expect(within(view).getByText("AI suggested")).toBeTruthy();
    expect(within(card).getByText("Accepted")).toBeTruthy();
    expect(screen.getByText("1 accepted · 0 edited · 0 rejected · 1 not yet reviewed")).toBeTruthy();
  });

  it("editing a suggestion updates the preview with the user's own words and marks it as theirs", async () => {
    const { user } = renderScreen();

    const card = await cardFor("Experience with PostgreSQL");
    await user.click(within(card).getByRole("button", { name: "Edit" }));
    const input = within(card).getByLabelText("Your wording");
    await user.clear(input);
    await user.type(input, "Python, SQL, and some PostgreSQL.");
    await user.click(within(card).getByRole("button", { name: "Save" }));

    const view = await preview();
    expect(within(view).getByText("Python, SQL, and some PostgreSQL.")).toBeTruthy();
    expect(within(view).getByText("Edited by you")).toBeTruthy();
    expect(within(card).getByText("Edited by you")).toBeTruthy();
    expect(screen.getByText("0 accepted · 1 edited · 0 rejected · 1 not yet reviewed")).toBeTruthy();
  });

  it("rejecting a suggestion reverts the preview to the original, even after it was accepted", async () => {
    const { user } = renderScreen();

    const card = await cardFor("Strong Python");
    await user.click(within(card).getByRole("button", { name: "Accept" }));
    expect(within(await preview()).getByText("Built billing APIs in Python.")).toBeTruthy();

    await user.click(within(card).getByRole("button", { name: "Reject" }));

    const view = await preview();
    expect(within(view).getByText("Built billing APIs.")).toBeTruthy();
    expect(within(view).queryByText("Built billing APIs in Python.")).toBeNull();
    expect(within(view).queryByText("AI suggested")).toBeNull();
    expect(screen.getByText("0 accepted · 0 edited · 1 rejected · 1 not yet reviewed")).toBeTruthy();
  });

  it("resetting an edited suggestion returns the preview to the original and to pending", async () => {
    const { user } = renderScreen();

    const card = await cardFor("Experience with PostgreSQL");
    await user.click(within(card).getByRole("button", { name: "Edit" }));
    await user.clear(within(card).getByLabelText("Your wording"));
    await user.type(within(card).getByLabelText("Your wording"), "Something custom.");
    await user.click(within(card).getByRole("button", { name: "Save" }));

    await user.click(within(card).getByRole("button", { name: "Reset" }));

    const view = await preview();
    expect(within(view).getByText("Python, SQL")).toBeTruthy();
    expect(within(view).queryByText("Something custom.")).toBeNull();
    expect(within(card).queryByText("Edited by you")).toBeNull();
    expect(screen.getByText("0 accepted · 0 edited · 0 rejected · 2 not yet reviewed")).toBeTruthy();
  });

  it("keeps export disabled until every suggestion has a decision, even once one is accepted", async () => {
    const { user } = renderScreen();

    expect(await screen.findByRole("button", { name: "Export tailored resume" })).toHaveProperty("disabled", true);
    expect(screen.getByText(/Review every suggestion above/)).toBeTruthy();

    await user.click(within(await cardFor("Strong Python")).getByRole("button", { name: "Accept" }));
    expect(screen.getByRole("button", { name: "Export tailored resume" })).toHaveProperty("disabled", true);
    expect(screen.getByText("1 not yet decided", { exact: false })).toBeTruthy();

    await user.click(within(await cardFor("Experience with PostgreSQL")).getByRole("button", { name: "Reject" }));
    expect(screen.getByRole("button", { name: "Export tailored resume" })).toHaveProperty("disabled", false);
    expect(screen.queryByText(/Review every suggestion above/)).toBeNull();
  });

  it("exports the accepted and edited text with the right authorship, then downloads with the auth header", async () => {
    // jsdom's URL has no createObjectURL/revokeObjectURL (browser-only additions); add them
    // directly to the real constructor rather than replacing URL itself, which fetch/Response
    // rely on internally.
    const createObjectURL = vi.fn(() => "blob:mock-url");
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;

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
        body: "fake pdf bytes",
        headers: { "content-disposition": 'attachment; filename="jordan-tailored.pdf"' },
      },
    });

    await user.click(within(await cardFor("Strong Python")).getByRole("button", { name: "Accept" }));
    await user.click(within(await cardFor("Experience with PostgreSQL")).getByRole("button", { name: "Reject" }));
    await user.click(screen.getByRole("button", { name: "Export tailored resume" }));

    const downloadButton = await screen.findByRole("button", { name: "Download tailored resume" });
    expect(bodyOf(VERSIONS)).toEqual({
      resume_id: "resume-1",
      job_id: "job-1",
      changes: { p2: "Built billing APIs in Python." },
      authorship: { p2: "ai" },
    });
    expect(screen.getByRole("status").textContent).toMatch(/ready to download/);

    await user.click(downloadButton);

    await vi.waitFor(() => expect(createObjectURL).toHaveBeenCalledOnce());
    const downloadCall = calls.find((c) => c.key === "GET /versions/v1/download");
    // A plain <a href> can't carry this header on navigation, so the file is fetched with
    // auth attached and handed to the browser as a blob instead.
    expect(new Headers(downloadCall?.init.headers).get("authorization")).toBe("Bearer dev-local");
  });

  it("shows format warnings before offering a download, instead of downloading straight away", async () => {
    const { user, bodyOf } = renderScreen({
      [VERSIONS]: {
        status: 201,
        body: {
          id: "v1",
          resume_id: "resume-1",
          job_id: "job-1",
          change_set: { p2: "Built billing APIs in Python." },
          authorship: { p2: "ai" },
          export_warnings: [
            { block_id: "p2", applied: true, message: "inline formatting after the first run was replaced by the first run's" },
          ],
          download_url: "/versions/v1/download",
          created_at: "2026-01-01T00:00:00Z",
        },
      },
    });

    await user.click(within(await cardFor("Strong Python")).getByRole("button", { name: "Accept" }));
    await user.click(within(await cardFor("Experience with PostgreSQL")).getByRole("button", { name: "Reject" }));
    await user.click(screen.getByRole("button", { name: "Export tailored resume" }));

    expect(await screen.findByText("Before you download")).toBeTruthy();
    expect(screen.getByText(/1 change went in but lost some formatting/)).toBeTruthy();
    expect(screen.getByText(/"Strong Python": applied, but inline formatting/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download tailored resume" })).toBeNull();
    expect(bodyOf(VERSIONS).changes).toEqual({ p2: "Built billing APIs in Python." });
  });

  it("downloads anyway once the user confirms past the warnings", async () => {
    const { user } = renderScreen({
      [VERSIONS]: {
        status: 201,
        body: {
          id: "v1",
          resume_id: "resume-1",
          job_id: "job-1",
          change_set: {},
          authorship: {},
          export_warnings: [{ block_id: "p2", applied: true, message: "m" }],
          download_url: "/versions/v1/download",
          created_at: "2026-01-01T00:00:00Z",
        },
      },
    });

    await user.click(within(await cardFor("Strong Python")).getByRole("button", { name: "Accept" }));
    await user.click(within(await cardFor("Experience with PostgreSQL")).getByRole("button", { name: "Reject" }));
    await user.click(screen.getByRole("button", { name: "Export tailored resume" }));
    await user.click(await screen.findByRole("button", { name: "Download anyway" }));

    expect(screen.queryByText("Before you download")).toBeNull();
    expect(await screen.findByRole("button", { name: "Download tailored resume" })).toBeTruthy();
  });

  it("cancelling discards the pending version and lets the user export again after changing their mind", async () => {
    const { user, calls } = renderScreen({
      [VERSIONS]: {
        status: 201,
        body: {
          id: "v1",
          resume_id: "resume-1",
          job_id: "job-1",
          change_set: {},
          authorship: {},
          export_warnings: [{ block_id: "p2", applied: false, message: "contains a hyperlink; original text kept" }],
          download_url: "/versions/v1/download",
          created_at: "2026-01-01T00:00:00Z",
        },
      },
    });

    await user.click(within(await cardFor("Strong Python")).getByRole("button", { name: "Accept" }));
    await user.click(within(await cardFor("Experience with PostgreSQL")).getByRole("button", { name: "Reject" }));
    await user.click(screen.getByRole("button", { name: "Export tailored resume" }));
    expect(await screen.findByText(/not applied — contains a hyperlink/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Before you download")).toBeNull();
    expect(screen.queryByRole("button", { name: "Download tailored resume" })).toBeNull();
    expect(screen.getByRole("button", { name: "Export tailored resume" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/cancelled/);

    await user.click(screen.getByRole("button", { name: "Export tailored resume" }));

    expect(calls.filter((c) => c.key === VERSIONS)).toHaveLength(2); // a fresh version is created
  });

  it("shows a friendly message and a way back when no suggestions have been generated yet", async () => {
    mockApi({ [RESUME]: { body: sampleResume() }, [SUGGESTIONS]: { status: 404, body: { error: { code: "no_suggestions" } } } });
    render(<SuggestionsReviewScreen resumeId="resume-1" jobId="job-1" />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText(/Generate suggestions for this resume and job first/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to requirements" }).getAttribute("href")).toBe(
      "/resumes/resume-1/jobs/job-1",
    );
  });
});
