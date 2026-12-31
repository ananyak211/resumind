import { describe, expect, it } from "vitest";

import { renderReminderEmail } from "@/lib/inngest/functions/send-reminder-emails";

describe("renderReminderEmail (M9-6's email channel)", () => {
  it("lists follow-ups and upcoming interviews together", () => {
    const html = renderReminderEmail(
      [{ jobTitle: "Business Analyst", company: "Acme" }],
      [{ jobTitle: "Business Analyst", company: "Acme", scheduledAt: "2026-02-01T10:00:00Z", round: "Final" }],
    );
    expect(html).toContain("Business Analyst at Acme");
    expect(html).toContain("Final");
    expect(html).toContain("Follow up on");
    expect(html).toContain("Coming up");
  });

  it("omits the follow-up section when there are none", () => {
    const html = renderReminderEmail([], [{ jobTitle: "Analyst", company: "Acme", scheduledAt: "2026-02-01T10:00:00Z", round: null }]);
    expect(html).not.toContain("Follow up on");
    expect(html).toContain("Coming up");
  });

  it("omits the interviews section when there are none", () => {
    const html = renderReminderEmail([{ jobTitle: "Analyst", company: "Acme" }], []);
    expect(html).toContain("Follow up on");
    expect(html).not.toContain("Coming up");
  });

  it("falls back to generic wording when job details are missing", () => {
    const html = renderReminderEmail([{ jobTitle: null, company: null }], []);
    expect(html).toContain("An application");
  });
});
