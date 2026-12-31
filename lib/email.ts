import "server-only";

import { Resend } from "resend";

/** Resend wrapper, behind an env flag the same way lib/analytics.ts is: no RESEND_API_KEY, no
 * client, nothing sent - reminders are "email optional" per PRD M9-6, and this is where that
 * optionality actually lives. `RESEND_FROM_ADDRESS` needs a domain verified with Resend in
 * production; this falls back to Resend's own sandbox sender for local testing. */

let client: Resend | null = null;

function getClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  client ??= new Resend(apiKey);
  return client;
}

export async function sendEmail(params: { to: string; subject: string; html: string }): Promise<void> {
  const resend = getClient();
  if (!resend) return;

  const from = process.env.RESEND_FROM_ADDRESS ?? "Resumind <onboarding@resend.dev>";
  await resend.emails.send({ from, to: params.to, subject: params.subject, html: params.html });
}
