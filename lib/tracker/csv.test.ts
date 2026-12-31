import { describe, expect, it } from "vitest";

import { applicationsToCsv } from "@/lib/tracker/csv";
import type { Application } from "@/lib/types/tracker";

function app(overrides: Partial<Application> = {}): Application {
  return {
    id: "a1",
    user_id: "u1",
    job_id: "j1",
    version_id: null,
    cover_letter_id: null,
    status: "saved",
    applied_on: null,
    source: null,
    contacts: null,
    notes: null,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("applicationsToCsv", () => {
  it("includes a header row and one row per application", () => {
    const csv = applicationsToCsv([app()], () => ({ title: "Analyst", company: "Acme" }));
    const lines = csv.split("\n");
    expect(lines[0]).toBe("Status,Title,Company,Applied on,Source,Notes");
    expect(lines[1]).toBe("saved,Analyst,Acme,,,");
  });

  it("quotes a field containing a comma or newline", () => {
    const csv = applicationsToCsv([app({ notes: "Great fit, follow up\nnext week" })], () => ({ title: "x", company: "y" }));
    expect(csv).toContain('"Great fit, follow up\nnext week"');
  });

  it("escapes an embedded double quote", () => {
    const csv = applicationsToCsv([app({ notes: 'Said "yes" already' })], () => ({ title: "x", company: "y" }));
    expect(csv).toContain('"Said ""yes"" already"');
  });

  it("falls back to empty strings when the job can't be resolved", () => {
    const csv = applicationsToCsv([app()], () => undefined);
    expect(csv.split("\n")[1]).toBe("saved,,,,,");
  });
});
