import type { Anchor, ResumeContent } from "@/lib/types/resume-content";

export interface FlatBullet {
  id: string;
  text: string;
  anchor: Anchor;
}

/** Flattens every bullet across every section/entry - the shape matching, generation and the
 * editor's diff all need, rather than each walking `content.sections` themselves. */
export function allBullets(content: ResumeContent): FlatBullet[] {
  return content.sections.flatMap((section) =>
    section.entries.flatMap((entry) => entry.bullets.map((bullet) => ({ id: bullet.id, text: bullet.text, anchor: bullet.anchor }))),
  );
}

/** Every entry's "title at org" label, used as P5's `{roles}` (PRD 17.2) so a clarifying
 * question can anchor to a specific role ("At PayNest, did you write user stories?"). */
export function roleLabels(content: ResumeContent): string[] {
  return content.sections.flatMap((section) =>
    section.entries.filter((entry) => entry.title || entry.org).map((entry) => [entry.title, entry.org].filter(Boolean).join(" at ")),
  );
}
