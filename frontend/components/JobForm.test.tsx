import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { JobForm, lengthProblem } from "@/components/JobForm";
import { sampleEvidence, sampleSuggestionsResult } from "@/tests/fixtures";
import { accepted, failedTask, mockApi, task } from "@/tests/fakeApi";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const JD = "Senior Backend Engineer. ".repeat(6); // 150 characters

function setup() {
  const onReady = vi.fn();
  render(<JobForm resumeId="resume-1" onReady={onReady} pollIntervalMs={1} />);
  return {
    onReady,
    user: userEvent.setup(),
    company: screen.getByLabelText("Company") as HTMLInputElement,
    textarea: screen.getByLabelText("Job description") as HTMLTextAreaElement,
  };
}

/** Fills the company field, a prerequisite most tests need before touching the JD itself. */
async function fillCompany(user: ReturnType<typeof userEvent.setup>, input: HTMLInputElement, name = "Acme Corp") {
  await user.type(input, name);
}

describe("lengthProblem", () => {
  it.each([
    [99, /at least 100 characters/],
    [15_001, /1 characters over the 15,000 limit/],
  ])("rejects %i characters", (length, message) => {
    expect(lengthProblem(length)).toMatch(message);
  });

  it.each([100, 15_000])("accepts %i characters", (length) => {
    expect(lengthProblem(length)).toBeNull();
  });
});

describe("JobForm", () => {
  it("labels the company field and the text area, describing the JD limits and the count", () => {
    const { company, textarea } = setup();

    expect(company.tagName).toBe("INPUT");
    expect(textarea.tagName).toBe("TEXTAREA");
    const describedBy = textarea.getAttribute("aria-describedby")!.split(" ");
    expect(describedBy).toEqual(["jd-hint", "jd-count"]);
    expect(screen.getByText(/100 to 15,000 characters/)).toBeTruthy();
  });

  it("counts characters as the user types", async () => {
    const { user, textarea } = setup();

    await user.type(textarea, "Python");

    expect(screen.getByText("6 / 15,000 characters")).toBeTruthy();
  });

  it("asks for a company before anything else, and focuses it", async () => {
    const api = mockApi({});
    const { user, company, textarea } = setup();

    await user.type(textarea, JD);
    await user.click(screen.getByRole("button", { name: "Download tailored resume" }));

    expect(screen.getByRole("alert").textContent).toBe("Enter the company you're applying to.");
    expect(document.activeElement).toBe(company);
    expect(api.calls).toHaveLength(0);
  });

  it("rejects a company name over 200 characters", async () => {
    mockApi({});
    const { user, company, textarea } = setup();

    await fillCompany(user, company, "x".repeat(201));
    await user.type(textarea, JD);
    await user.click(screen.getByRole("button", { name: /Download tailored resume/ }));

    expect(screen.getByRole("alert").textContent).toMatch(/under 200 characters/);
    expect(document.activeElement).toBe(company);
  });

  it("rejects a short description without calling the server", async () => {
    const api = mockApi({});
    const { user, company, textarea } = setup();

    await fillCompany(user, company);
    await user.type(textarea, "Engineer wanted.");
    await user.click(screen.getByRole("button", { name: /Download tailored resume/ }));

    expect(screen.getByRole("alert").textContent).toMatch(/This is 16 characters/);
    expect(document.activeElement).toBe(textarea);
    expect(api.calls).toHaveLength(0);
  });

  it("rejects a description over 15,000 characters and shows the count in error", async () => {
    mockApi({});
    const { user, company, textarea } = setup();

    await fillCompany(user, company);
    fireEvent.change(textarea, { target: { value: "x".repeat(15_250) } });
    await user.click(screen.getByRole("button", { name: /Download tailored resume/ }));

    expect(screen.getByRole("alert").textContent).toMatch(/250 characters over the 15,000 limit/);
    expect(screen.getByText("15,250 / 15,000 characters").className).toMatch(/countOver/);
  });

  it("saves the company and JD, runs the full pipeline, then hands off to the caller", async () => {
    const api = mockApi({
      "POST /jobs": accepted("t1", { job_id: "job-1" }),
      "GET /tasks/t1": task("t1", { job_id: "job-1" }),
      "POST /resumes/resume-1/jobs/job-1/evidence": accepted("t2"),
      "GET /tasks/t2": task("t2", sampleEvidence()),
      "POST /suggestions": accepted("t3"),
      "GET /tasks/t3": task("t3", sampleSuggestionsResult()),
    });
    const { user, company, textarea, onReady } = setup();

    await fillCompany(user, company, "Globex Corporation");
    fireEvent.change(textarea, { target: { value: JD } });
    await user.click(screen.getByRole("button", { name: /Download tailored resume/ }));

    await vi.waitFor(() => expect(onReady).toHaveBeenCalledWith("job-1"));
    expect(api.bodyOf("POST /jobs")).toEqual({ resume_id: "resume-1", text: JD, company: "Globex Corporation" });
    expect(api.bodyOf("POST /suggestions")).toEqual({ resume_id: "resume-1", job_id: "job-1" });
  });

  it("explains a failed analysis and lets the user try again", async () => {
    mockApi({
      "POST /jobs": accepted("t1", { job_id: "job-1" }),
      "GET /tasks/t1": failedTask("t1", "llm_timeout"),
    });
    const { user, company, textarea, onReady } = setup();

    await fillCompany(user, company);
    fireEvent.change(textarea, { target: { value: JD } });
    await user.click(screen.getByRole("button", { name: /Download tailored resume/ }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/took too long/);
    expect(onReady).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Download tailored resume/ })).toHaveProperty("disabled", false);
  });

  it("warns about a duplicate JD and lets the user continue anyway", async () => {
    mockApi({
      "POST /jobs": accepted("t1", { job_id: "job-1", duplicate: true }),
      "GET /tasks/t1": task("t1", { job_id: "job-1" }),
      "POST /resumes/resume-1/jobs/job-1/evidence": accepted("t2"),
      "GET /tasks/t2": task("t2", sampleEvidence()),
      "POST /suggestions": accepted("t3"),
      "GET /tasks/t3": task("t3", sampleSuggestionsResult()),
    });
    const { user, company, textarea, onReady } = setup();

    await fillCompany(user, company);
    fireEvent.change(textarea, { target: { value: JD } });
    await user.click(screen.getByRole("button", { name: /Download tailored resume/ }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/already added this exact job description/);
    expect(onReady).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Continue anyway" }));

    await vi.waitFor(() => expect(onReady).toHaveBeenCalledWith("job-1"));
  });

  it("fetches a pasted job link and fills in the description and company", async () => {
    const api = mockApi({
      "POST /jobs/fetch-url": {
        body: { text: "Senior Backend Engineer role requiring Python.", suggested_company: "Acme Corp" },
      },
    });
    const { user, company, textarea } = setup();

    await user.type(screen.getByLabelText("Job posting link (optional)"), "https://acme.com/careers/123");
    await user.click(screen.getByRole("button", { name: "Fetch" }));

    await vi.waitFor(() => expect(textarea.value).toBe("Senior Backend Engineer role requiring Python."));
    expect(company.value).toBe("Acme Corp");
    expect(api.bodyOf("POST /jobs/fetch-url")).toEqual({ url: "https://acme.com/careers/123" });
  });

  it("doesn't overwrite a company name the user already typed", async () => {
    mockApi({
      "POST /jobs/fetch-url": { body: { text: "Some job text.", suggested_company: "Acme Corp" } },
    });
    const { user, company } = setup();

    await fillCompany(user, company, "Globex");
    await user.type(screen.getByLabelText("Job posting link (optional)"), "https://acme.com/careers/123");
    await user.click(screen.getByRole("button", { name: "Fetch" }));

    await vi.waitFor(() => expect(company.value).toBe("Globex"));
  });

  it("shows a clear error when the link can't be fetched, without touching the description", async () => {
    mockApi({
      "POST /jobs/fetch-url": { status: 422, body: { error: { code: "fetch_failed", message: "x" } } },
    });
    const { user, textarea } = setup();

    await user.type(screen.getByLabelText("Job posting link (optional)"), "https://blocked.example/job");
    await user.click(screen.getByRole("button", { name: "Fetch" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/couldn't reach that page/i);
    expect(textarea.value).toBe("");
  });

  it("asks for a link before fetching", async () => {
    const api = mockApi({});
    const { user } = setup();

    await user.click(screen.getByRole("button", { name: "Fetch" }));

    expect(screen.getByRole("alert").textContent).toBe("Paste a job posting link first.");
    expect(api.calls).toHaveLength(0);
  });
});
