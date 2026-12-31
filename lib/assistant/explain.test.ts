import { describe, expect, it } from "vitest";

import { explainBlockedChange } from "@/lib/assistant/explain";

describe("explainBlockedChange", () => {
  it("explains a V1 (unsupported number) failure with the PRD's own phrasing", () => {
    const message = explainBlockedChange([{ rule: "V1", passed: false, detail: "30%" }]);
    expect(message).toContain("isn't in your resume");
    expect(message).toContain("30%");
  });

  it("falls back to a generic message for an unlisted rule", () => {
    expect(explainBlockedChange([{ rule: "V99", passed: false }])).toContain("can't make that change");
  });

  it("falls back to a generic message when there are no violations", () => {
    expect(explainBlockedChange([])).toContain("can't make that change");
  });
});
