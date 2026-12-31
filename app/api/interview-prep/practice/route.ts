import { NextResponse } from "next/server";

import { llmErrorToResponse } from "@/lib/llm/error-response";
import { generatePracticeFeedback } from "@/lib/llm/interview-prep";
import { createClient } from "@/lib/supabase/server";
import { practiceRequestSchema } from "@/lib/types/interview-prep";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** POST /api/interview-prep/practice (PRD 16.5, M10-5): practice mode feedback. Stateless -
 * the PRD doesn't ask for practice attempts to be saved (only the generated prep itself, per
 * M10-7), so this doesn't persist anything, just scores the one answer given. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const parsed = practiceRequestSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "invalid_input", "A question and an answer are required.");

  try {
    const feedback = await generatePracticeFeedback({ question: parsed.data.question, answer: parsed.data.answer, userId: user.id });
    return NextResponse.json({ feedback });
  } catch (err) {
    return llmErrorToResponse(err) ?? errorResponse(500, "internal_error", "Could not get feedback on that answer.");
  }
}
