import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { extractFacts } from "@/lib/llm/fact-extraction";
import { triggerAnalysis } from "@/lib/inngest/functions/run-analysis";
import type { ResumeContent } from "@/lib/types/resume-content";

/**
 * Inserts a new immutable master version (CLAUDE.md rule 2: resume_versions is insert-only -
 * see supabase/migrations/0003) and refreshes the fact ledger from its content (M2-3). Shared
 * by the onboarding review confirm (PATCH /review) and the editor save (PUT /content) - both
 * are "the user just confirmed this is the resume's true current content", just at different
 * points in the product.
 */
export async function saveNewMasterVersion(
  supabase: SupabaseClient,
  resumeId: string,
  userId: string,
  content: ResumeContent,
): Promise<{ versionId: string; factCount: number }> {
  const { data: version, error: versionError } = await supabase
    .from("resume_versions")
    .insert({ resume_id: resumeId, kind: "master", content })
    .select("id")
    .single();
  if (versionError || !version) throw new Error("Could not save the resume.");

  await supabase.from("resumes").update({ current_master_version_id: version.id }).eq("id", resumeId);

  const facts = await extractFacts(content, userId);
  await supabase.from("facts").delete().eq("resume_id", resumeId);
  if (facts.length > 0) {
    await supabase.from("facts").insert(facts.map((f) => ({ ...f, resume_id: resumeId })));
  }

  await triggerAnalysis(resumeId, userId); // M3-7: "analysis also runs after each master save"

  return { versionId: version.id, factCount: facts.length };
}

/** Replaces one bullet's text, leaving everything else in the content untouched - shared by
 * the assistant's Accept (M5-3) and analysis's accepted fixes (M3-6), both of which apply one
 * already-validated bullet rewrite rather than a full content replace. */
export function withBulletText(content: ResumeContent, bulletId: string, text: string): ResumeContent {
  return {
    ...content,
    sections: content.sections.map((section) => ({
      ...section,
      entries: section.entries.map((entry) => ({
        ...entry,
        bullets: entry.bullets.map((bullet) => (bullet.id === bulletId ? { ...bullet, text } : bullet)),
      })),
    })),
  };
}

/** Which bullets actually changed between a version and its parent (walking
 * parent_version_id) - only these should ever be sent to /export-docx, since sending an
 * unchanged bullet would still collapse its multi-run formatting to the first run for no
 * reason (see services/doc/app/export.py's documented compromise). No parent (the very first
 * master, straight from parsing) means nothing has been edited yet: no changes at all. */
export function diffBulletsAgainstParent(
  content: ResumeContent,
  parentContent: ResumeContent | null,
): { bullet_id: string; paragraph: number; text: string }[] {
  if (!parentContent) return [];

  const parentTextById = new Map<string, string>();
  for (const section of parentContent.sections) {
    for (const entry of section.entries) {
      for (const bullet of entry.bullets) parentTextById.set(bullet.id, bullet.text);
    }
  }

  const changes: { bullet_id: string; paragraph: number; text: string }[] = [];
  for (const section of content.sections) {
    for (const entry of section.entries) {
      for (const bullet of entry.bullets) {
        const parentText = parentTextById.get(bullet.id);
        if (parentText !== undefined && parentText !== bullet.text) {
          changes.push({ bullet_id: bullet.id, paragraph: bullet.anchor.paragraph, text: bullet.text });
        }
      }
    }
  }
  return changes;
}
