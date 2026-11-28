import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RequirementsScreen } from "@/components/RequirementsScreen";
import { accepted, mockApi, task } from "@/tests/fakeApi";
import { evidenceItem, sampleEvidence } from "@/tests/fixtures";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const EVIDENCE = "GET /resumes/resume-1/jobs/job-1/evidence";
const STATEMENTS = "PUT /resumes/resume-1/jobs/job-1/statements";
const PROMPT = "Have you done this? Add it in your own words";

function renderScreen(onSuggestionsReady: () => void = vi.fn()) {
  render(<RequirementsScreen resumeId="resume-1" jobId="job-1" pollIntervalMs={1} onSuggestionsReady={onSuggestionsReady} />);
  return userEvent.setup();
}

const group = (name: RegExp) => screen.findByRole("region", { name });

describe("RequirementsScreen", () => {
  it("groups requirements as Matched, Rephrasable and Not supported with resume lines", async () => {
    mockApi({ [EVIDENCE]: { body: sampleEvidence() } });
    renderScreen();

    const matched = await group(/^Matched \(1\)/);
    expect(within(matched).getByText("Strong Python")).toBeTruthy();
    expect(within(matched).getByText("Built billing APIs in Python.")).toBeTruthy();
    expect(within(matched).getByText("Required")).toBeTruthy();
    const rephrasable = await group(/^Rephrasable \(1\)/);
    expect(within(rephrasable).getByText("Built internal HTTP services.")).toBeTruthy();
    const unsupported = await group(/^Not supported \(2\)/);
    expect(within(unsupported).getByText("Kubernetes")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /Not checked yet/ })).toBeNull();
  });

  it("asks for the user's own words only on unsupported items, with an empty field", async () => {
    mockApi({ [EVIDENCE]: { body: sampleEvidence() } });
    renderScreen();

    const fields = await screen.findAllByLabelText(PROMPT);
    expect(fields).toHaveLength(2);
    expect(fields.every((f) => (f as HTMLTextAreaElement).value === "")).toBe(true); // nothing prefilled
    expect(within(await group(/^Matched/)).queryByLabelText(PROMPT)).toBeNull();
    expect(screen.getAllByText(/AI never writes or rewords it/)).toHaveLength(2);
  });

  it("saves exactly what the user typed and marks it as theirs", async () => {
    const typed = "Ran our team's Kubernetes upgrade, with help from SRE.";
    const saved = sampleEvidence();
    saved.items[2] = { ...saved.items[2], statement: { text: typed, author: "user" } };
    const api = mockApi({ [EVIDENCE]: { body: sampleEvidence() }, [STATEMENTS]: { body: saved } });
    const user = renderScreen();

    const unsupported = await group(/^Not supported/);
    const field = within(unsupported).getAllByLabelText(PROMPT)[0];
    await user.type(field, typed);
    await user.click(within(unsupported).getAllByRole("button", { name: "Save my words" })[0]);

    expect(api.bodyOf(STATEMENTS)).toEqual({ statements: { "preferred_skills.0": typed } });
    expect(await screen.findByText("Saved. Written by you.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Your words are saved.");
    expect(document.activeElement).toBe(screen.getAllByLabelText(PROMPT)[0]);
  });

  it("removes a requirement", async () => {
    const after = sampleEvidence();
    after.items = after.items.filter((i) => i.requirement.id !== "tools.0");
    const api = mockApi({
      [EVIDENCE]: [{ body: sampleEvidence() }, { body: after }],
      "PATCH /jobs/job-1/requirements": { body: { id: "job-1", ready: true, requirements: [] } },
    });
    const user = renderScreen();

    await user.click(await screen.findByRole("button", { name: "Remove “Terraform”" }));

    expect(api.bodyOf("PATCH /jobs/job-1/requirements")).toEqual({ remove: ["tools.0"] });
    await vi.waitFor(() => expect(screen.queryByText("Terraform")).toBeNull());
    expect(screen.getByRole("status").textContent).toBe("Removed “Terraform”.");
    expect(document.activeElement?.id).toBe("group-not_supported");
  });

  it("adds a requirement, shows it as not checked, and checks it on request", async () => {
    const added = sampleEvidence();
    added.items.push(evidenceItem("user.0", "Incident response", "unchecked", { reason: null }));
    const checked = sampleEvidence();
    checked.items.push(evidenceItem("user.0", "Incident response", "not_supported"));
    const api = mockApi({
      [EVIDENCE]: [{ body: sampleEvidence() }, { body: added }],
      "PATCH /jobs/job-1/requirements": { body: { id: "job-1", ready: true, requirements: [] } },
      "POST /resumes/resume-1/jobs/job-1/evidence": accepted("t1"),
      "GET /tasks/t1": task("t1", checked),
    });
    const user = renderScreen();

    await user.type(await screen.findByLabelText("Add a requirement we missed"), "Incident response");
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(api.bodyOf("PATCH /jobs/job-1/requirements")).toEqual({ add: ["Incident response"] });
    const unchecked = await group(/^Not checked yet \(1\)/);
    expect(within(unchecked).getByText("Added by you")).toBeTruthy();
    expect((screen.getByLabelText("Add a requirement we missed") as HTMLInputElement).value).toBe("");

    await user.click(screen.getByRole("button", { name: "Check new requirements against my resume" }));

    expect(within(await group(/^Not supported \(3\)/)).getByText("Incident response")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check new requirements against my resume" })).toBeNull();
  });

  it("keeps the typed requirement when the server rejects it", async () => {
    mockApi({
      [EVIDENCE]: { body: sampleEvidence() },
      "PATCH /jobs/job-1/requirements": { status: 422, body: { error: { code: "duplicate_requirement" } } },
    });
    const user = renderScreen();

    const input = await screen.findByLabelText("Add a requirement we missed");
    await user.type(input, "strong python");
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect((await screen.findByRole("alert")).textContent).toBe("That requirement is already in the list.");
    expect((input as HTMLInputElement).value).toBe("strong python");
  });

  it("checks against the resume automatically the first time", async () => {
    const api = mockApi({
      [EVIDENCE]: { body: sampleEvidence({ mapped: false, items: [] }) },
      "POST /resumes/resume-1/jobs/job-1/evidence": accepted("t1"),
      "GET /tasks/t1": task("t1", sampleEvidence()),
    });
    renderScreen();

    expect(await group(/^Matched \(1\)/)).toBeTruthy();
    expect(api.calls.map((c) => c.key)).toContain("POST /resumes/resume-1/jobs/job-1/evidence");
  });

  it("generates suggestions then hands off to the caller", async () => {
    const api = mockApi({
      [EVIDENCE]: { body: sampleEvidence() },
      "POST /suggestions": accepted("t9"),
      "GET /tasks/t9": task("t9", { suggestions: [{ bullet_id: "p2" }], not_supported: [], discarded: 2 }),
    });
    const onSuggestionsReady = vi.fn();
    const user = renderScreen(onSuggestionsReady);

    await user.click(await screen.findByRole("button", { name: "Generate suggestions" }));

    await vi.waitFor(() => expect(onSuggestionsReady).toHaveBeenCalledOnce());
    expect(api.bodyOf("POST /suggestions")).toEqual({ resume_id: "resume-1", job_id: "job-1" });
  });

  it("does not hand off when generating suggestions fails", async () => {
    mockApi({
      [EVIDENCE]: { body: sampleEvidence() },
      "POST /suggestions": { status: 503, body: { error: { code: "llm_error" } } },
    });
    const onSuggestionsReady = vi.fn();
    const user = renderScreen(onSuggestionsReady);

    await user.click(await screen.findByRole("button", { name: "Generate suggestions" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onSuggestionsReady).not.toHaveBeenCalled();
  });
});
