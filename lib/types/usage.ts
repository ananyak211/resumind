import { z } from "zod";

// usage_events (PRD 16.3, 17.4) - supabase/migrations/0017_usage_events.sql
// Append-only: written once by lib/llm after each model call, never updated.

export const usageEventSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  action: z.string(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  cost_inr: z.number().nullable(),
  prompt_version: z.string().nullable(),
  latency_ms: z.number().int().nullable(),
  at: z.iso.datetime({ offset: true }),
});
export type UsageEvent = z.infer<typeof usageEventSchema>;
