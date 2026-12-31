import "server-only";

import { sendEmail } from "@/lib/email";
import { inngest } from "@/lib/inngest";
import { createAdminClient } from "@/lib/supabase/admin";
import { isFollowUpReminderDueToday, isInterviewReminderDueToday } from "@/lib/tracker/reminders";

interface FollowUpItem {
  jobTitle: string | null;
  company: string | null;
}

interface InterviewItem {
  jobTitle: string | null;
  company: string | null;
  scheduledAt: string;
  round: string | null;
}

/**
 * M9-6's email channel ("in-app; email optional"): a daily Inngest cron that finds every
 * application due a 7-day follow-up today and every interview about 24h away, groups them by
 * user, and sends one summary email per user via Resend (lib/email.ts - a no-op if
 * RESEND_API_KEY isn't set). The in-app badges (lib/tracker/reminders.ts's
 * `needsFollowUpReminder`/`upcomingInterview`, already shown on the tracker and dashboard) are
 * the primary channel and don't depend on this job at all - this only adds the email on top.
 *
 * Runs across every user with the admin client (RLS has no "the whole system" role), which is
 * why this lives in an Inngest function rather than a route a browser could ever call.
 */
export const sendReminderEmailsFunction = inngest.createFunction(
  { id: "send-reminder-emails", retries: 1, triggers: { cron: "0 8 * * *" } },
  async ({ step }) => {
    const supabase = createAdminClient();
    const now = new Date();

    const followUpsByUser = await step.run("find-due-follow-ups", async () => {
      const { data: applications, error } = await supabase
        .from("applications")
        .select("id, user_id, status, applied_on, created_at, jobs(title, company)")
        .eq("status", "applied");
      if (error) throw new Error("Could not load applications for follow-up reminders");

      const { data: events } = await supabase
        .from("application_events")
        .select("application_id, at")
        .in("application_id", (applications ?? []).map((a) => a.id))
        .order("at", { ascending: false });

      const lastEventByApplication = new Map<string, string>();
      for (const event of events ?? []) {
        if (!lastEventByApplication.has(event.application_id)) lastEventByApplication.set(event.application_id, event.at);
      }

      const byUser = new Map<string, FollowUpItem[]>();
      for (const application of applications ?? []) {
        const lastEventAt = lastEventByApplication.get(application.id) ?? null;
        if (!isFollowUpReminderDueToday(application, lastEventAt, now)) continue;
        const job = application.jobs as unknown as { title: string | null; company: string | null } | null;
        const items = byUser.get(application.user_id) ?? [];
        items.push({ jobTitle: job?.title ?? null, company: job?.company ?? null });
        byUser.set(application.user_id, items);
      }
      return [...byUser.entries()];
    });

    const interviewsByUser = await step.run("find-due-interviews", async () => {
      const { data: interviews, error } = await supabase
        .from("interviews")
        .select("round, scheduled_at, applications(user_id, jobs(title, company))")
        .not("scheduled_at", "is", null);
      if (error) throw new Error("Could not load interviews for reminders");

      const byUser = new Map<string, InterviewItem[]>();
      for (const interview of interviews ?? []) {
        if (!isInterviewReminderDueToday(interview, now)) continue;
        const application = interview.applications as unknown as {
          user_id: string;
          jobs: { title: string | null; company: string | null } | null;
        } | null;
        if (!application) continue;
        const items = byUser.get(application.user_id) ?? [];
        items.push({
          jobTitle: application.jobs?.title ?? null,
          company: application.jobs?.company ?? null,
          scheduledAt: interview.scheduled_at as string,
          round: interview.round,
        });
        byUser.set(application.user_id, items);
      }
      return [...byUser.entries()];
    });

    const userIds = new Set([...followUpsByUser.map(([id]) => id), ...interviewsByUser.map(([id]) => id)]);

    let emailsSent = 0;
    await step.run("send-emails", async () => {
      const followUpMap = new Map(followUpsByUser);
      const interviewMap = new Map(interviewsByUser);

      for (const userId of userIds) {
        const followUps = followUpMap.get(userId) ?? [];
        const interviews = interviewMap.get(userId) ?? [];
        if (followUps.length === 0 && interviews.length === 0) continue;

        const { data: userData } = await supabase.auth.admin.getUserById(userId);
        const email = userData?.user?.email;
        if (!email) continue;

        await sendEmail({
          to: email,
          subject: "Resumind: your application reminders",
          html: renderReminderEmail(followUps, interviews),
        });
        emailsSent++;
      }
    });

    return { followUpUsers: followUpsByUser.length, interviewUsers: interviewsByUser.length, emailsSent };
  },
);

export function renderReminderEmail(followUps: FollowUpItem[], interviews: InterviewItem[]): string {
  const followUpList = followUps
    .map((f) => `<li>${[f.jobTitle, f.company].filter(Boolean).join(" at ") || "An application"} - it's been a week with no update. Consider following up.</li>`)
    .join("");
  const interviewList = interviews
    .map(
      (i) =>
        `<li>${[i.round, i.jobTitle, i.company].filter(Boolean).join(" · ") || "An interview"} - ${new Date(i.scheduledAt).toLocaleString()}.</li>`,
    )
    .join("");

  return `
    <h2>Your Resumind reminders</h2>
    ${followUps.length > 0 ? `<p>Follow up on:</p><ul>${followUpList}</ul>` : ""}
    ${interviews.length > 0 ? `<p>Coming up:</p><ul>${interviewList}</ul>` : ""}
  `.trim();
}
