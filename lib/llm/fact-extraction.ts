import "server-only";

import { z } from "zod";

import { completeJSON } from "@/lib/llm/client";
import { factSourceSchema } from "@/lib/types/enums";
import type { ResumeContent } from "@/lib/types/resume-content";

/** P1 (PRD 17.2): one fact per atomic claim, linked back to the bullet it came from. Output
 * shape mirrors the `facts` table (supabase/migrations/0004_facts.sql) directly - every item
 * here becomes one row with source="parsed". */
const factLedgerItemSchema = z.object({
  bullet_id: z.string(),
  type: z.enum(["action", "metric", "tool", "domain", "scope", "outcome", "team", "artefact"]),
  value: z.string(),
  unit: z.string().nullable().optional(),
  verb_tier: z.number().int().min(1).max(5).nullable().optional(),
});
const factLedgerSchema = z.object({ facts: z.array(factLedgerItemSchema) });

export interface ExtractedFact {
  bullet_id: string;
  type: string;
  value: string;
  unit: string | null;
  verb_tier: number | null;
  source: z.infer<typeof factSourceSchema>;
}

function allBullets(content: ResumeContent): { id: string; text: string }[] {
  return content.sections.flatMap((section) =>
    section.entries.flatMap((entry) => entry.bullets.map((bullet) => ({ id: bullet.id, text: bullet.text }))),
  );
}

/** Calls P1 over every bullet in a parsed resume and returns facts ready to insert. Facts are
 * never inferred beyond what the model extracts from the literal bullet text (CLAUDE.md rule 1
 * is enforced by the prompt itself: "Copy values exactly as written. Never infer, round or
 * combine numbers."). */
export async function extractFacts(content: ResumeContent, userId: string): Promise<ExtractedFact[]> {
  const bullets = allBullets(content);
  if (bullets.length === 0) return [];

  const output = await completeJSON({
    promptName: "fact-extraction",
    promptVersion: "v1",
    variables: { bullets_json: JSON.stringify(bullets) },
    schema: factLedgerSchema,
    schemaName: "FactLedger",
    role: "rewrite",
    userId,
  });

  const knownBulletIds = new Set(bullets.map((b) => b.id));
  return output.facts
    .filter((fact) => knownBulletIds.has(fact.bullet_id)) // never trust a bullet id the model invented
    .map((fact) => ({
      bullet_id: fact.bullet_id,
      type: fact.type,
      value: fact.value,
      unit: fact.unit ?? null,
      verb_tier: fact.verb_tier ?? null,
      source: "parsed" as const,
    }));
}
