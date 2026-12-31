import "server-only";

import { PostHog } from "posthog-node";

let client: PostHog | null = null;

function getClient(): PostHog | null {
  const key = process.env.POSTHOG_KEY;
  if (!key) return null; // behind an env flag: no key, no client, nothing sent or queued
  client ??= new PostHog(key, { host: process.env.POSTHOG_HOST ?? "https://us.i.posthog.com" });
  return client;
}

/**
 * Server-only analytics capture (mirrors the discipline in the old backend's analytics.py):
 * resume and JD text must never reach an event property. Callers pass ids, counts, and type
 * names only - never raw user content.
 */
export function capture(distinctId: string, event: string, properties: Record<string, unknown> = {}): void {
  getClient()?.capture({ distinctId, event, properties });
}
