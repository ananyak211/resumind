import { NextResponse } from "next/server";
import { z } from "zod";

import { runAssistantTurn } from "@/lib/assistant/run-turn";
import { runAssistant } from "@/lib/llm/assistant";
import { createClient } from "@/lib/supabase/server";
import { allBullets } from "@/lib/tailoring/bullets";
import { assistantRequestSchema } from "@/lib/types/assistant";
import type { ResumeContent } from "@/lib/types/resume-content";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

async function loadContext(
  supabase: Awaited<ReturnType<typeof createClient>>,
  contextType: "resume" | "tailor_session",
  contextId: string,
) {
  if (contextType === "resume") {
    const { data: resume } = await supabase.from("resumes").select("*").eq("id", contextId).maybeSingle();
    if (!resume?.current_master_version_id) return null;
    const { data: version } = await supabase.from("resume_versions").select("content").eq("id", resume.current_master_version_id).single();
    const { data: facts } = await supabase.from("facts").select("*").eq("resume_id", resume.id);
    return { content: version?.content as ResumeContent, facts: facts ?? [], sourceFormat: resume.source_format as "docx" | "pdf", jobText: null as string | null };
  }

  const { data: session } = await supabase.from("tailor_sessions").select("base_version_id, job_id").eq("id", contextId).maybeSingle();
  if (!session) return null;
  const { data: version } = await supabase.from("resume_versions").select("content, resume_id").eq("id", session.base_version_id).single();
  if (!version) return null;
  const [{ data: resume }, { data: facts }, { data: job }] = await Promise.all([
    supabase.from("resumes").select("source_format").eq("id", version.resume_id).single(),
    supabase.from("facts").select("*").eq("resume_id", version.resume_id),
    supabase.from("jobs").select("raw_text").eq("id", session.job_id).single(),
  ]);
  return {
    content: version.content as ResumeContent,
    facts: facts ?? [],
    sourceFormat: (resume?.source_format as "docx" | "pdf") ?? "docx",
    jobText: job?.raw_text ?? null,
  };
}

function sseEvent(data: unknown): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}

/**
 * POST /api/assistant (PRD 16.5, M5-1..M5-5/M5-8/M5-7): one chat turn, streamed over SSE.
 * M5-7 asks for the reply to stream with a short status ("Reading your resume…", "Checking
 * facts…"); this streams those stages for real as the turn actually progresses (not a
 * client-side timer) and ends with one "done" event carrying the validated reply and
 * proposed changes - the structured output itself (and its validator pass) isn't something
 * that can be streamed token-by-token without losing the all-or-nothing JSON-schema
 * guarantee, so only the status narration is live; the payload lands atomically at the end.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = assistantRequestSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "A valid instruction is required.");
  const { context_type, context_id, instruction } = parsed.data;

  const context = await loadContext(supabase, context_type, context_id);
  if (!context) return errorResponse(404, "not_found", "That resume or session could not be found.");

  const { data: history } = await supabase
    .from("chat_messages")
    .select("*")
    .eq("user_id", user.id)
    .eq("context_type", context_type)
    .eq("context_id", context_id)
    .order("created_at", { ascending: true });

  await supabase.from("chat_messages").insert({ user_id: user.id, context_type, context_id, role: "user", content: instruction });

  const bullets = allBullets(context.content);

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      const emit = (data: unknown) => controller.enqueue(encoder.encode(sseEvent(data)));

      try {
        const result = await runAssistantTurn(
          {
            instruction,
            sourceFormat: context.sourceFormat,
            bullets,
            facts: context.facts,
            jobText: context.jobText,
            history: history ?? [],
            userId: user.id,
          },
          runAssistant,
          (text) => emit({ type: "status", text }),
        );

        await supabase.from("chat_messages").insert({ user_id: user.id, context_type, context_id, role: "assistant", content: result.reply });

        emit({ type: "done", ...result });
      } catch (err) {
        emit({ type: "error", message: err instanceof Error ? err.message : "Something went wrong." });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" },
  });
}

const historyQuerySchema = z.object({ context_type: z.enum(["resume", "tailor_session"]), context_id: z.uuid() });

/** GET /api/assistant?context_type=&context_id= (M5-6): the conversation history for this
 * context, plus this month's AI-action count (M5-9's usage counter). */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const url = new URL(request.url);
  const parsed = historyQuerySchema.safeParse({
    context_type: url.searchParams.get("context_type"),
    context_id: url.searchParams.get("context_id"),
  });
  if (!parsed.success) return errorResponse(422, "invalid_input", "context_type and context_id are required.");

  const { data: messages } = await supabase
    .from("chat_messages")
    .select("*")
    .eq("user_id", user.id)
    .eq("context_type", parsed.data.context_type)
    .eq("context_id", parsed.data.context_id)
    .order("created_at", { ascending: true });

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const { count } = await supabase
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("at", monthStart.toISOString());

  return NextResponse.json({ messages: messages ?? [], usage_this_month: count ?? 0 });
}

/** DELETE /api/assistant?context_type=&context_id= (M5-6's "Clear chat"). */
export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const url = new URL(request.url);
  const parsed = historyQuerySchema.safeParse({
    context_type: url.searchParams.get("context_type"),
    context_id: url.searchParams.get("context_id"),
  });
  if (!parsed.success) return errorResponse(422, "invalid_input", "context_type and context_id are required.");

  await supabase
    .from("chat_messages")
    .delete()
    .eq("user_id", user.id)
    .eq("context_type", parsed.data.context_type)
    .eq("context_id", parsed.data.context_id);

  return NextResponse.json({ cleared: true });
}
