import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/** PRD 15 Abuse: "30 AI actions per hour per user". */
export const HOURLY_AI_ACTION_LIMIT = 30;

/** PRD 18 edge case: "Monthly AI usage limit reached". The PRD names the behaviour but not a
 * number - this is this app's own default, overridable per deployment via env (PRD 20 doesn't
 * list this var either; both are pragmatic additions, same reasoning as every other one in
 * this codebase). */
export const DEFAULT_MONTHLY_AI_ACTION_LIMIT = 300;

export function monthlyAiActionLimit(): number {
  const fromEnv = Number(process.env.AI_MONTHLY_ACTION_LIMIT);
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : DEFAULT_MONTHLY_AI_ACTION_LIMIT;
}

export class RateLimitError extends Error {
  constructor(
    message: string,
    readonly resetAt: Date,
  ) {
    super(message);
  }
}

export class MonthlyLimitError extends Error {
  constructor(
    message: string,
    readonly resetAt: Date,
  ) {
    super(message);
  }
}

/** The actual decision, as a pure function of the two counts - the only part worth unit
 * testing; the Supabase counting queries around it are just plumbing. Hourly is checked first
 * since it's the abuse guard (PRD 15); monthly is the product-usage ceiling (PRD 18). */
export function evaluateUsageLimits(
  hourlyCount: number,
  monthlyCount: number,
  now: Date,
  monthlyLimit: number = DEFAULT_MONTHLY_AI_ACTION_LIMIT,
): { blocked: false } | { blocked: true; reason: "hourly" | "monthly"; resetAt: Date } {
  if (hourlyCount >= HOURLY_AI_ACTION_LIMIT) {
    return { blocked: true, reason: "hourly", resetAt: new Date(now.getTime() + 60 * 60 * 1000) };
  }
  if (monthlyCount >= monthlyLimit) {
    const resetAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return { blocked: true, reason: "monthly", resetAt };
  }
  return { blocked: false };
}

/** Queries the real counts from `usage_events` (every model call already logs there - see
 * logUsageEvent in lib/llm/client.ts) and throws the matching error if either limit is hit.
 * Called before every model call, in lib/llm/client.ts, so it covers every AI action in the
 * app from one place rather than needing to be remembered at each call site. */
export async function assertWithinUsageLimits(userId: string, now: Date = new Date()): Promise<void> {
  const supabase = createAdminClient();
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

  const [{ count: hourlyCount }, { count: monthlyCount }] = await Promise.all([
    supabase.from("usage_events").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("at", hourAgo),
    supabase.from("usage_events").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("at", monthStart),
  ]);

  const result = evaluateUsageLimits(hourlyCount ?? 0, monthlyCount ?? 0, now, monthlyAiActionLimit());
  if (!result.blocked) return;

  if (result.reason === "hourly") {
    throw new RateLimitError("You've hit the hourly limit for AI actions. Try again in a few minutes.", result.resetAt);
  }
  throw new MonthlyLimitError(
    `You've used all your AI actions for this month. They'll reset on ${result.resetAt.toLocaleDateString()}. Everything else keeps working.`,
    result.resetAt,
  );
}
