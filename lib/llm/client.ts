import "server-only";

import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import type { ZodType } from "zod";

import { capture } from "@/lib/analytics";
import { loadPrompt, renderPrompt } from "@/lib/llm/prompt";
import { sanitizeForPrompt } from "@/lib/llm/sanitize";
import { assertWithinUsageLimits } from "@/lib/llm/usage-limits";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The LLM adapter (CLAUDE.md: "One LLM provider... behind an llm adapter"; PRD 16.1). Routed
 * through OpenRouter's OpenAI-compatible API via the official `openai` SDK - this is the only
 * module in the app that calls the model provider directly.
 *
 * Two model "roles" (PRD 16.1 env vars): LLM_MODEL_REWRITE for every generative/extraction step
 * (P1, P2, P3, P4, P5) and LLM_MODEL_JUDGE reserved for the strict entailment check (P6) - the
 * PRD defines only these two slots, so every other prompt reuses "rewrite".
 */

export class LLMConfigError extends Error {}
export class LLMUnavailableError extends Error {}
export class LLMRefusalError extends Error {}

export type LLMRole = "rewrite" | "judge";

let client: OpenAI | null = null;

function getClient(): OpenAI {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) throw new LLMConfigError("LLM_API_KEY is not set");
  client ??= new OpenAI({ apiKey, baseURL: "https://openrouter.ai/api/v1" });
  return client;
}

function modelFor(role: LLMRole): string {
  const envVar = role === "judge" ? "LLM_MODEL_JUDGE" : "LLM_MODEL_REWRITE";
  const model = process.env[envVar];
  if (!model) throw new LLMConfigError(`${envVar} is not set`);
  return model;
}

/** CLAUDE.md rule 9 / PRD 17.4: "log every model call to usage_events with prompt version,
 * tokens, cost and latency". `cost_inr` is left null - no per-token pricing table exists yet,
 * and a fabricated number would be worse than an honest gap (M5-9's usage counter only needs
 * a count of calls, not a cost figure). Failures here are swallowed: a usage-logging outage
 * must never break the model call it's logging. */
async function logUsageEvent(params: {
  userId: string;
  action: string;
  promptVersion: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  latencyMs: number;
}): Promise<void> {
  try {
    await createAdminClient().from("usage_events").insert({
      user_id: params.userId,
      action: params.action,
      prompt_version: params.promptVersion,
      tokens_in: params.tokensIn,
      tokens_out: params.tokensOut,
      cost_inr: null,
      latency_ms: params.latencyMs,
    });
  } catch {
    // best-effort - see comment above
  }
}

/** Embeddings for Module 4's matching step (PRD 16.1 "embeddings from the same provider", 17.1
 * step 4). Kept in this adapter for the same reason `completeJSON` is: it's the only place that
 * calls the model provider directly. `EMBEDDING_MODEL` (PRD 20 item 11) must produce
 * vector(1536) output to match `job_requirements.embedding`'s column type. */
export async function embed(texts: string[], userId: string): Promise<number[][]> {
  const model = process.env.EMBEDDING_MODEL;
  if (!model) throw new LLMConfigError("EMBEDDING_MODEL is not set");
  if (texts.length === 0) return [];

  await assertWithinUsageLimits(userId); // PRD 15 Abuse / PRD 18 "monthly AI usage limit"

  const startedAt = Date.now();
  let response;
  try {
    response = await getClient().embeddings.create({ model, input: texts });
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      throw new LLMUnavailableError(`LLM API error (status ${error.status})`);
    }
    throw error;
  }

  const latencyMs = Date.now() - startedAt;
  capture(userId, "llm_call", {
    action: `embed@${model}`,
    tokens_in: response.usage?.prompt_tokens ?? null,
    tokens_out: null,
    latency_ms: latencyMs,
    finish_reason: null,
  });
  await logUsageEvent({
    userId,
    action: "embed",
    promptVersion: model,
    tokensIn: response.usage?.prompt_tokens ?? null,
    tokensOut: null,
    latencyMs,
  });

  return response.data.map((item) => item.embedding);
}

export interface CompleteJSONParams<T> {
  /** The prompt's file name in /prompts, without "@version.md" (e.g. "fact-extraction"). */
  promptName: string;
  promptVersion: string;
  /** Values for every `{name}` placeholder in the prompt's USER section. */
  variables: Record<string, string>;
  schema: ZodType<T>;
  /** A short name for the schema, as required by response_format - not shown to the user. */
  schemaName: string;
  role?: LLMRole;
  /** Whose usage_events row this call is logged under. */
  userId: string;
}

export async function completeJSON<T>({
  promptName,
  promptVersion,
  variables,
  schema,
  schemaName,
  role = "rewrite",
  userId,
}: CompleteJSONParams<T>): Promise<T> {
  await assertWithinUsageLimits(userId); // PRD 15 Abuse / PRD 18 "monthly AI usage limit"

  // PRD 15 Privacy ("contact details removed from model prompts") and PRD 18 ("JD containing
  // instructions... strip instruction-like text") - applied to every variable, for every
  // prompt, from this one place rather than needing to be remembered at each call site.
  const sanitizedVariables = Object.fromEntries(Object.entries(variables).map(([key, value]) => [key, sanitizeForPrompt(value)]));

  const prompt = loadPrompt(promptName, promptVersion);
  // Almost every prompt only has `{placeholders}` in its USER section, but P4 (rewrite@v1)
  // puts {line_budget_chars} in SYSTEM - render both rather than special-casing one prompt.
  const systemMessage = renderPrompt(prompt.system, sanitizedVariables, { ignoreMissing: true });
  const userMessage = renderPrompt(prompt.user, sanitizedVariables);
  const model = modelFor(role);
  const startedAt = Date.now();

  let response: Awaited<ReturnType<OpenAI["chat"]["completions"]["parse"]>>;
  try {
    response = await getClient().chat.completions.parse({
      model,
      temperature: 0.2, // PRD 17.1: "temperature 0-0.3" for every prompt
      messages: [
        { role: "system", content: systemMessage },
        { role: "user", content: userMessage },
      ],
      response_format: zodResponseFormat(schema, schemaName),
    });
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      throw new LLMUnavailableError(`LLM API error (status ${error.status})`);
    }
    throw error;
  }

  const latencyMs = Date.now() - startedAt;
  const choice = response.choices[0];

  capture(userId, "llm_call", {
    action: `${promptName}@${promptVersion}`,
    tokens_in: response.usage?.prompt_tokens ?? null,
    tokens_out: response.usage?.completion_tokens ?? null,
    latency_ms: latencyMs,
    finish_reason: choice.finish_reason,
  });
  await logUsageEvent({
    userId,
    action: promptName,
    promptVersion,
    tokensIn: response.usage?.prompt_tokens ?? null,
    tokensOut: response.usage?.completion_tokens ?? null,
    latencyMs,
  });

  if (choice.finish_reason === "content_filter") {
    throw new LLMRefusalError("The model declined to complete this request.");
  }
  if (choice.message.refusal) {
    throw new LLMRefusalError(choice.message.refusal);
  }
  if (!choice.message.parsed) {
    throw new LLMUnavailableError("The model's response did not match the expected schema.");
  }

  // zodResponseFormat can't propagate T through a generic ZodType<T> parameter, so TS sees an
  // unrelated inferred type here; the Zod schema itself is what actually guarantees this shape.
  return choice.message.parsed as T;
}
