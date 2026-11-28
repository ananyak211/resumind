import { describe, expect, it } from "vitest";

import { applyFilters, filterOptions, roleLabel } from "@/lib/library";
import type { LibraryVersion } from "@/lib/types";

function row(overrides: Partial<LibraryVersion>): LibraryVersion {
  return {
    id: "v1",
    resume_id: "r1",
    resume_filename: "jordan.docx",
    job_id: "j1",
    company: "Acme Corp",
    role_title: "Backend Engineer",
    accepted_changes: 2,
    application_status: "none",
    locked: false,
    download_url: "/versions/v1/download",
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("roleLabel", () => {
  it("falls back to a placeholder when the role wasn't extracted", () => {
    expect(roleLabel(row({ role_title: null }))).toBe("Unspecified role");
  });

  it("uses the role title otherwise", () => {
    expect(roleLabel(row({ role_title: "Staff Engineer" }))).toBe("Staff Engineer");
  });
});

describe("filterOptions", () => {
  it("returns the distinct companies and roles, sorted, with duplicates collapsed", () => {
    const versions = [
      row({ id: "v1", company: "Beta LLC", role_title: "Engineer" }),
      row({ id: "v2", company: "Acme Corp", role_title: "Engineer" }),
      row({ id: "v3", company: "Acme Corp", role_title: null }),
    ];

    expect(filterOptions(versions)).toEqual({
      companies: ["Acme Corp", "Beta LLC"],
      roles: ["Engineer", "Unspecified role"],
    });
  });
});

describe("applyFilters", () => {
  const versions = [
    row({ id: "v1", company: "Acme Corp", role_title: "Backend Engineer" }),
    row({ id: "v2", company: "Acme Corp", role_title: "Frontend Engineer" }),
    row({ id: "v3", company: "Beta LLC", role_title: "Backend Engineer" }),
  ];

  it("returns everything when no filter is set", () => {
    expect(applyFilters(versions, { search: "", company: "", role: "" }).map((v) => v.id)).toEqual([
      "v1",
      "v2",
      "v3",
    ]);
  });

  it("filters by exact company", () => {
    expect(applyFilters(versions, { search: "", company: "Beta LLC", role: "" }).map((v) => v.id)).toEqual(["v3"]);
  });

  it("filters by exact role", () => {
    expect(applyFilters(versions, { search: "", company: "", role: "Frontend Engineer" }).map((v) => v.id)).toEqual([
      "v2",
    ]);
  });

  it("combines company and role filters", () => {
    const result = applyFilters(versions, { search: "", company: "Acme Corp", role: "Backend Engineer" });
    expect(result.map((v) => v.id)).toEqual(["v1"]);
  });

  it("searches company and role, case-insensitively", () => {
    expect(applyFilters(versions, { search: "beta", company: "", role: "" }).map((v) => v.id)).toEqual(["v3"]);
    expect(applyFilters(versions, { search: "FRONTEND", company: "", role: "" }).map((v) => v.id)).toEqual(["v2"]);
  });

  it("search and the dropdown filters are combined", () => {
    const result = applyFilters(versions, { search: "engineer", company: "Acme Corp", role: "" });
    expect(result.map((v) => v.id)).toEqual(["v1", "v2"]);
  });

  it("returns nothing when no row matches", () => {
    expect(applyFilters(versions, { search: "nope", company: "", role: "" })).toEqual([]);
  });
});
