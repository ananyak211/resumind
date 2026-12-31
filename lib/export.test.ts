import { describe, expect, it } from "vitest";

import { defaultFileName } from "@/lib/export";

describe("defaultFileName", () => {
  it("builds Firstname-Lastname-Company-Role per PRD M2-8", () => {
    expect(defaultFileName("Priya Shah", "PayNest", "Associate PM", "docx")).toBe("Priya-Shah-PayNest-Associate-PM.docx");
  });

  it("falls back gracefully with no linked job (a master export, not a tailored one)", () => {
    expect(defaultFileName("Priya Shah", null, null, "pdf")).toBe("Priya-Shah.pdf");
  });

  it("falls back gracefully with no name on file yet", () => {
    expect(defaultFileName(null, "PayNest", "Associate PM", "docx")).toBe("Resume-Tailored-PayNest-Associate-PM.docx");
  });

  it("never produces spaces in the file name", () => {
    expect(defaultFileName("Priya Shah", "Big Co", "Senior Associate PM", "docx")).not.toMatch(/\s/);
  });
});
