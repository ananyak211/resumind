import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { companyFromUrl, JobForm, lengthProblem } from "@/components/JobForm";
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
    urlInput: screen.getByLabelText("Job posting link") as HTMLInputElement,
  };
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

describe("companyFromUrl", () => {
  it.each([
    ["https://acme.com/careers/123", "Acme"],
    ["https://www.globex.co/jobs/1", "Globex"],
    ["https://jobs.lendwise.io/role", "Jobs"],
  ])("derives a company name from %s", (url, expected) => {
    expect(companyFromUrl(url)).toBe(expected);
  });

  it("falls back for an unparsable url", () => {
    expect(companyFromUrl("not a url")).toBe("this company");
  });
});

describe("JobForm", () => {
  it("shows only the job posting link field", () => {
    const { urlInput } = setup();

    expect(urlInput.tagName).toBe("INPUT");
    expect(screen.queryByLabelText("Company")).toBeNull();
    expect(screen.queryByLabelText("Job description")).toBeNull();
    expect(screen.getByRole("button", { name: "Download tailored resume" })).toBeTruthy();
  });

  it("asks for a link before submitting", async () => {
    const api = mockApi({});
    const { user } = setup();

    await user.click(screen.getByRole("button", { name: "Download tailored resume" }));

    expect(screen.getByRole("alert").textContent).toBe("Paste a job posting link first.");
    expect(api.calls).toHaveLength(0);
  });

  it("fetches the link, derives the company, runs the full pipeline, then hands off to the caller", async () => {
    const api = mockApi({
      "POST /jobs/fetch-url": { body: { text: JD, suggested_company: "Acme Corp" } },
      "POST /jobs": accepted("t1", { job_id: "job-1" }),
      "GET /tasks/t1": task("t1", { job_id: "job-1" }),
      "POST /resumes/resume-1/jobs/job-1/evidence": accepted("t2"),
      "GET /tasks/t2": task("t2", sampleEvidence()),
      "POST /suggestions": accepted("t3"),
      "GET /tasks/t3": task("t3", sampleSuggestionsResult()),
    });
    const { user, urlInput, onReady } = setup();

    await user.type(urlInput, "https://acme.com/careers/123");
    await user.click(screen.getByRole("button", { name: "Download tailored resume" }));

    await vi.waitFor(() => expect(onReady).toHaveBeenCalledWith("job-1"));
    expect(api.bodyOf("POST /jobs/fetch-url")).toEqual({ url: "https://acme.com/careers/123" });
    expect(api.bodyOf("POST /jobs")).toEqual({ resume_id: "resume-1", text: JD, company: "Acme Corp" });
  });

  it("falls back to a domain-derived company when the page has none", async () => {
    const api = mockApi({
      "POST /jobs/fetch-url": { body: { text: JD, suggested_company: null } },
      "POST /jobs": accepted("t1", { job_id: "job-1" }),
      "GET /tasks/t1": task("t1", { job_id: "job-1" }),
      "POST /resumes/resume-1/jobs/job-1/evidence": accepted("t2"),
      "GET /tasks/t2": task("t2", sampleEvidence()),
      "POST /suggestions": accepted("t3"),
      "GET /tasks/t3": task("t3", sampleSuggestionsResult()),
    });
    const { user, urlInput, onReady } = setup();

    await user.type(urlInput, "https://acme.com/careers/123");
    await user.click(screen.getByRole("button", { name: "Download tailored resume" }));

    await vi.waitFor(() => expect(onReady).toHaveBeenCalledWith("job-1"));
    expect(api.bodyOf("POST /jobs")).toEqual({ resume_id: "resume-1", text: JD, company: "Acme" });
  });

  it("shows a clear error when the link can't be fetched", async () => {
    const api = mockApi({
      "POST /jobs/fetch-url": { status: 422, body: { error: { code: "fetch_failed", message: "x" } } },
    });
    const { user, urlInput } = setup();

    await user.type(urlInput, "https://blocked.example/job");
    await user.click(screen.getByRole("button", { name: "Download tailored resume" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/couldn't reach that page/i);
    expect(api.calls).toHaveLength(1);
  });

  it("rejects a fetched description that's too short", async () => {
    mockApi({ "POST /jobs/fetch-url": { body: { text: "Short posting.", suggested_company: "Acme" } } });
    const { user, urlInput } = setup();

    await user.type(urlInput, "https://acme.com/careers/123");
    await user.click(screen.getByRole("button", { name: "Download tailored resume" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/at least 100 characters/);
  });

  it("explains a failed analysis and lets the user try again", async () => {
    mockApi({
      "POST /jobs/fetch-url": { body: { text: JD, suggested_company: "Acme" } },
      "POST /jobs": accepted("t1", { job_id: "job-1" }),
      "GET /tasks/t1": failedTask("t1", "llm_timeout"),
    });
    const { user, urlInput, onReady } = setup();

    await user.type(urlInput, "https://acme.com/careers/123");
    await user.click(screen.getByRole("button", { name: "Download tailored resume" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/took too long/);
    expect(onReady).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Download tailored resume" })).toHaveProperty("disabled", false);
  });

  it("warns about a duplicate JD and lets the user continue anyway", async () => {
    mockApi({
      "POST /jobs/fetch-url": { body: { text: JD, suggested_company: "Acme" } },
      "POST /jobs": accepted("t1", { job_id: "job-1", duplicate: true }),
      "GET /tasks/t1": task("t1", { job_id: "job-1" }),
      "POST /resumes/resume-1/jobs/job-1/evidence": accepted("t2"),
      "GET /tasks/t2": task("t2", sampleEvidence()),
      "POST /suggestions": accepted("t3"),
      "GET /tasks/t3": task("t3", sampleSuggestionsResult()),
    });
    const { user, urlInput, onReady } = setup();

    await user.type(urlInput, "https://acme.com/careers/123");
    await user.click(screen.getByRole("button", { name: "Download tailored resume" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/already added this exact job description/);
    expect(onReady).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Continue anyway" }));

    await vi.waitFor(() => expect(onReady).toHaveBeenCalledWith("job-1"));
  });
});
