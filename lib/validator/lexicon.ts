/** Verb tier lexicon (PRD 17.3 V4, mirrors P1's own tier definitions in 17.2):
 * 1 assisted/supported, 2 contributed/helped, 3 did/ran/built/wrote, 4 owned/led,
 * 5 headed/drove strategy. A few common synonyms are added per tier (this app's own
 * extension, not PRD-mandated) so real resumes aren't constantly flagged "unknown verb". */
export const VERB_TIERS: Record<number, string[]> = {
  1: ["assisted", "supported"],
  2: ["contributed", "helped", "aided"],
  3: [
    "did", "ran", "built", "wrote", "created", "developed", "managed", "conducted",
    "implemented", "delivered", "designed", "analyzed", "analysed", "authored",
    "partnered", "modelled", "modeled", "coordinated", "maintained",
  ],
  4: ["owned", "led"],
  5: ["headed", "drove"],
};

const VERB_TO_TIER: Map<string, number> = new Map();
for (const [tier, verbs] of Object.entries(VERB_TIERS)) {
  for (const verb of verbs) VERB_TO_TIER.set(verb.toLowerCase(), Number(tier));
}

/** Returns the tier of the first recognised verb in `text`, or null if none is recognised -
 * callers should treat "unrecognised" as "don't block" (V4 only fires when both the original's
 * and the proposed's verb are known and the proposed's tier is strictly higher). */
export function verbTierOf(text: string): number | null {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  for (const word of words) {
    const tier = VERB_TO_TIER.get(word);
    if (tier) return tier;
  }
  return null;
}

/** V5: inflation words that must never appear without a fact backing them (PRD 17.3's exact
 * list - "comprehensive, end-to-end, spearheaded, seamless, world-class"). */
export const INFLATION_WORDS = ["comprehensive", "end-to-end", "spearheaded", "seamless", "world-class"];

export function findInflationWords(text: string): string[] {
  const lowered = text.toLowerCase();
  return INFLATION_WORDS.filter((word) => lowered.includes(word));
}
