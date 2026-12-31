import type { Authorship, Block, ResumeTree, Section, SectionType, Suggestion } from "@/lib/types";

const SECTION_TYPE_LABEL: Record<SectionType, string> = {
  summary: "Summary",
  experience: "Experience",
  education: "Education",
  skills: "Skills",
  projects: "Projects",
  other: "Other",
};

/** Where in the resume a bullet lives, for showing alongside a suggestion (e.g. "Experience —
 * Senior PM, Acme Corp"). Falls back to just the section name when a bullet isn't under a role. */
export function locationFor(tree: ResumeTree, bulletId: string): string | null {
  for (const section of tree.sections) {
    const sectionLabel = section.heading?.text.trim() || SECTION_TYPE_LABEL[section.type];
    if (section.blocks.some((b) => b.id === bulletId)) return sectionLabel;
    for (const role of section.roles) {
      if (role.bullets.some((b) => b.id === bulletId) || role.header.some((b) => b.id === bulletId)) {
        const roleLabel = role.header.map((b) => b.text.trim()).filter(Boolean).join(", ");
        return roleLabel ? `${sectionLabel} — ${roleLabel}` : sectionLabel;
      }
    }
  }
  return null;
}

export type SuggestionDecision =
  | { status: "pending" }
  | { status: "accepted" }
  | { status: "rejected" }
  | { status: "edited"; text: string };

export type Decisions = Record<string, SuggestionDecision>;

export function initialDecisions(suggestions: Suggestion[]): Decisions {
  return Object.fromEntries(suggestions.map((s) => [s.bullet_id, { status: "pending" } as SuggestionDecision]));
}

export function decisionFor(decisions: Decisions, bulletId: string): SuggestionDecision {
  return decisions[bulletId] ?? { status: "pending" };
}

/** The text currently shown as the candidate for this bullet (what accepting/saving would use). */
export function candidateText(suggestion: Suggestion, decision: SuggestionDecision): string {
  return decision.status === "edited" ? decision.text : suggestion.suggested;
}

export interface ChangeEntry {
  text: string;
  author: Authorship;
}

/** Every bullet with a decided (non-pending, non-rejected) change, keyed by bullet id. */
export function resolvedChanges(suggestions: Suggestion[], decisions: Decisions): Record<string, ChangeEntry> {
  const result: Record<string, ChangeEntry> = {};
  for (const suggestion of suggestions) {
    const decision = decisionFor(decisions, suggestion.bullet_id);
    if (decision.status === "accepted") {
      result[suggestion.bullet_id] = { text: suggestion.suggested, author: "ai" };
    } else if (decision.status === "edited") {
      result[suggestion.bullet_id] = { text: decision.text, author: "user" };
    }
  }
  return result;
}

export function decisionCounts(suggestions: Suggestion[], decisions: Decisions) {
  const counts = { pending: 0, accepted: 0, edited: 0, rejected: 0 };
  for (const suggestion of suggestions) {
    counts[decisionFor(decisions, suggestion.bullet_id).status] += 1;
  }
  return counts;
}

/** Apply every resolved change to a copy of the resume tree, for the live preview. Blocks with
 * no decided change (pending or rejected) keep their original text. */
export function applyChangesToTree(tree: ResumeTree, changes: Record<string, ChangeEntry>): ResumeTree {
  const replace = (block: Block): Block => {
    const change = changes[block.id];
    return change ? { ...block, text: change.text } : block;
  };
  const replaceSection = (section: Section): Section => ({
    ...section,
    blocks: section.blocks.map(replace),
    roles: section.roles.map((role) => ({
      ...role,
      header: role.header.map(replace),
      bullets: role.bullets.map(replace),
    })),
  });
  return { ...tree, sections: tree.sections.map(replaceSection) };
}
