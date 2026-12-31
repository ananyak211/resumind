import type { Application, Interview } from "@/lib/types/tracker";

const FOLLOW_UP_DAYS = 7; // PRD M9-6: "follow up after 7 days in Applied with no change"

function daysSince(timestamp: string, now: Date): number {
  return (now.getTime() - new Date(timestamp).getTime()) / (1000 * 60 * 60 * 24);
}

/** M9-6, in-app badge (tracker table/dashboard - derived, not a persisted reminder/
 * notification): true for as long as an application has sat in "applied" for a week or more
 * with no status change since. `lastEventAt` is the most recent application_events row's `at`
 * for this application, or `null` if there is none yet (so `applied_on`/`created_at` is the
 * only timestamp to compare against). Stays true every day after the threshold - this is a
 * persistent UI flag, unlike isFollowUpReminderDueToday below. */
export function needsFollowUpReminder(application: Pick<Application, "status" | "applied_on" | "created_at">, lastEventAt: string | null, now: Date): boolean {
  if (application.status !== "applied") return false;
  const since = lastEventAt ?? application.applied_on ?? application.created_at;
  return daysSince(since, now) >= FOLLOW_UP_DAYS;
}

/** M9-6's email reminder (lib/inngest/functions/send-reminder-emails.ts): true only on the
 * day the application crosses the 7-day threshold, not every day after - a daily cron calling
 * `needsFollowUpReminder` directly would re-email the same application every day forever.
 * There's no `reminder_sent_at` column to make this exact against a missed/late cron run; a
 * roughly-24h window is the deliberate, documented tradeoff for that. */
export function isFollowUpReminderDueToday(application: Pick<Application, "status" | "applied_on" | "created_at">, lastEventAt: string | null, now: Date): boolean {
  if (application.status !== "applied") return false;
  const since = lastEventAt ?? application.applied_on ?? application.created_at;
  const since_ = daysSince(since, now);
  return since_ >= FOLLOW_UP_DAYS && since_ < FOLLOW_UP_DAYS + 1;
}

/** M9-6: an interview reminder is simply "it's scheduled and hasn't happened yet" - in-app
 * only, so there's nothing to schedule ahead of time, just something to show on the drawer. */
export function upcomingInterview(interview: Pick<Interview, "scheduled_at">, now: Date): boolean {
  if (!interview.scheduled_at) return false;
  return new Date(interview.scheduled_at).getTime() > now.getTime();
}

/** The email equivalent of `upcomingInterview` above: true only when the interview is about a
 * day away (a ~24-25h window, same once-a-day-cron reasoning as isFollowUpReminderDueToday),
 * not "any time in the future" - that would email on every run until the interview happens. */
export function isInterviewReminderDueToday(interview: Pick<Interview, "scheduled_at">, now: Date): boolean {
  if (!interview.scheduled_at) return false;
  const hoursUntil = (new Date(interview.scheduled_at).getTime() - now.getTime()) / (1000 * 60 * 60);
  return hoursUntil >= 24 && hoursUntil < 25;
}
