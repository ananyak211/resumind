import { allBullets } from "@/lib/tailoring/bullets";
import type { ResumeContent } from "@/lib/types/resume-content";

export interface BulletDiff {
  bulletId: string;
  original: string;
  proposed: string;
}

/**
 * M7-4/PRD 7.7's acceptance criterion ("its diff shows exactly the accepted changes and
 * nothing else"): every bullet whose text differs between the base master and this version.
 * Since Module 4 only ever rewrites bullet text (titles/employers/dates are locked, CLAUDE.md
 * rule 1) a bullet-by-bullet text comparison is the whole diff - there's nothing else in the
 * content shape that a tailored version is allowed to have changed.
 */
export function diffVersionAgainstBase(base: ResumeContent, version: ResumeContent): BulletDiff[] {
  const baseBullets = new Map(allBullets(base).map((b) => [b.id, b.text]));
  const diffs: BulletDiff[] = [];
  for (const bullet of allBullets(version)) {
    const original = baseBullets.get(bullet.id);
    if (original !== undefined && original !== bullet.text) {
      diffs.push({ bulletId: bullet.id, original, proposed: bullet.text });
    }
  }
  return diffs;
}
