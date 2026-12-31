import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { suggestionDecisionSchema } from "@/lib/types/tailoring";
import { runValidation } from "@/lib/validator";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** POST /api/suggestions/:id/decision (PRD 16.5, M4-12): accept, reject, edit with text, or
 * revert to pending (the workspace's Undo - re-applies the pre-decision state rather than
 * needing its own endpoint). An edit runs V11 (warn, never block - PRD 7.7: "a user edit that
 * adds a new number, then a warning says it is not in the master; the user may keep it") and
 * returns the warning rather than refusing the save. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const body = await request.json().catch(() => null);
  const decision = suggestionDecisionSchema.safeParse(body);
  if (!decision.success) return errorResponse(422, "invalid_input", "A valid decision is required.");

  const { data: suggestion, error: loadError } = await supabase.from("suggestions").select("*").eq("id", id).maybeSingle();
  if (loadError || !suggestion) return errorResponse(404, "not_found", "That suggestion could not be found.");

  let warning: { rule: string; detail?: string } | null = null;
  const update: Record<string, unknown> =
    decision.data.status === "pending"
      ? { status: "pending", decided_at: null, user_text: null }
      : { status: decision.data.status, decided_at: new Date().toISOString() };

  if (decision.data.status === "edited") {
    const { data: session } = await supabase.from("tailor_sessions").select("base_version_id").eq("id", suggestion.session_id).single();
    const { data: version } = session
      ? await supabase.from("resume_versions").select("resume_id").eq("id", session.base_version_id).single()
      : { data: null };
    const { data: facts } = version
      ? await supabase.from("facts").select("*").eq("resume_id", version.resume_id).eq("bullet_id", suggestion.bullet_id)
      : { data: [] };

    const result = await runValidation({
      original: suggestion.original_text,
      proposed: decision.data.user_text,
      facts: facts ?? [],
      anchor: { line_budget_chars: 9999 }, // V7 doesn't apply to V11's rule set; a generous budget is a no-op here
      isUserEdit: true,
    });
    const rule = result.violations[0];
    if (rule) warning = { rule: rule.rule, detail: rule.detail };

    update.user_text = decision.data.user_text;
    update.validation = result;
  }

  const { error: updateError } = await supabase.from("suggestions").update(update).eq("id", id);
  if (updateError) return errorResponse(500, "internal_error", "Could not save this decision.");

  return NextResponse.json({ id, status: decision.data.status, warning });
}
