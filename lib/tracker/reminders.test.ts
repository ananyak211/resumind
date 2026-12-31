import { describe, expect, it } from "vitest";

import { isFollowUpReminderDueToday, isInterviewReminderDueToday, needsFollowUpReminder, upcomingInterview } from "@/lib/tracker/reminders";

const NOW = new Date("2026-01-15T00:00:00Z");

describe("needsFollowUpReminder", () => {
  it("is false for anything other than 'applied'", () => {
    expect(needsFollowUpReminder({ status: "saved", applied_on: "2026-01-01", created_at: "2026-01-01T00:00:00Z" }, null, NOW)).toBe(false);
  });

  it("is false when applied less than 7 days ago", () => {
    expect(needsFollowUpReminder({ status: "applied", applied_on: "2026-01-10", created_at: "2026-01-10T00:00:00Z" }, null, NOW)).toBe(false);
  });

  it("is true when applied 7+ days ago with no later event", () => {
    expect(needsFollowUpReminder({ status: "applied", applied_on: "2026-01-01", created_at: "2026-01-01T00:00:00Z" }, null, NOW)).toBe(true);
  });

  it("counts from the most recent event, not applied_on, when one exists", () => {
    const recentEvent = "2026-01-14T00:00:00Z"; // 1 day ago - too recent
    expect(needsFollowUpReminder({ status: "applied", applied_on: "2025-12-01", created_at: "2025-12-01T00:00:00Z" }, recentEvent, NOW)).toBe(false);
  });
});

describe("upcomingInterview", () => {
  it("is false with no scheduled time", () => {
    expect(upcomingInterview({ scheduled_at: null }, NOW)).toBe(false);
  });

  it("is true for a future time, false for a past one", () => {
    expect(upcomingInterview({ scheduled_at: "2026-01-20T00:00:00Z" }, NOW)).toBe(true);
    expect(upcomingInterview({ scheduled_at: "2026-01-10T00:00:00Z" }, NOW)).toBe(false);
  });
});

describe("isFollowUpReminderDueToday (the email cron, M9-6)", () => {
  it("is false before day 7", () => {
    expect(isFollowUpReminderDueToday({ status: "applied", applied_on: "2026-01-10", created_at: "2026-01-10T00:00:00Z" }, null, NOW)).toBe(false);
  });

  it("is true exactly on day 7", () => {
    expect(isFollowUpReminderDueToday({ status: "applied", applied_on: "2026-01-08", created_at: "2026-01-08T00:00:00Z" }, null, NOW)).toBe(true);
  });

  it("is false again on day 8+ - never re-fires on later cron runs", () => {
    expect(isFollowUpReminderDueToday({ status: "applied", applied_on: "2026-01-01", created_at: "2026-01-01T00:00:00Z" }, null, NOW)).toBe(false);
  });

  it("is false for anything other than 'applied'", () => {
    expect(isFollowUpReminderDueToday({ status: "saved", applied_on: "2026-01-08", created_at: "2026-01-08T00:00:00Z" }, null, NOW)).toBe(false);
  });
});

describe("isInterviewReminderDueToday (the email cron, M9-6)", () => {
  it("is false for an interview more than a day away", () => {
    expect(isInterviewReminderDueToday({ scheduled_at: "2026-01-20T00:00:00Z" }, NOW)).toBe(false);
  });

  it("is true for an interview about 24 hours away", () => {
    expect(isInterviewReminderDueToday({ scheduled_at: "2026-01-16T00:30:00Z" }, NOW)).toBe(true);
  });

  it("is false for an interview that's already happened", () => {
    expect(isInterviewReminderDueToday({ scheduled_at: "2026-01-10T00:00:00Z" }, NOW)).toBe(false);
  });

  it("is false with no scheduled time", () => {
    expect(isInterviewReminderDueToday({ scheduled_at: null }, NOW)).toBe(false);
  });
});
