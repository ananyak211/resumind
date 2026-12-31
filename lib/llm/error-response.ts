import "server-only";

import { NextResponse } from "next/server";

import { LLMConfigError, LLMRefusalError, LLMUnavailableError } from "@/lib/llm/client";
import { MonthlyLimitError, RateLimitError } from "@/lib/llm/usage-limits";

/**
 * Turns an error from any direct (synchronous, request/response) AI action into the right
 * HTTP response - PRD 15 Abuse (hourly rate limit) and PRD 18 ("Monthly AI usage limit
 * reached: clear message with reset date; non-AI features keep working") both need a
 * specific, user-readable response, not a generic 500. Returns null for anything else, so
 * callers fall through to their own catch-all error handling.
 *
 * Background (Inngest) jobs don't go through this - a thrown RateLimitError/MonthlyLimitError
 * there just fails that job's step, which Inngest retries per its own policy and which
 * eventually surfaces as that session/job's existing "failed" state. That's a real gap for a
 * background-triggered action specifically (the user doesn't see *why* it failed) - documented
 * here rather than silently assumed fixed.
 */
export function llmErrorToResponse(error: unknown): NextResponse | null {
  if (error instanceof RateLimitError) {
    return NextResponse.json({ error: { code: "rate_limited", message: error.message, reset_at: error.resetAt.toISOString() } }, { status: 429 });
  }
  if (error instanceof MonthlyLimitError) {
    return NextResponse.json({ error: { code: "monthly_limit_reached", message: error.message, reset_at: error.resetAt.toISOString() } }, { status: 429 });
  }
  if (error instanceof LLMUnavailableError) {
    return NextResponse.json({ error: { code: "llm_unavailable", message: "The AI service is temporarily unavailable. Try again shortly." } }, { status: 503 });
  }
  if (error instanceof LLMRefusalError) {
    return NextResponse.json({ error: { code: "llm_refused", message: "The AI couldn't complete this request. Try rephrasing." } }, { status: 422 });
  }
  if (error instanceof LLMConfigError) {
    return NextResponse.json({ error: { code: "llm_misconfigured", message: "The AI service isn't configured correctly." } }, { status: 500 });
  }
  return null;
}
