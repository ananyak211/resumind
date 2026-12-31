import { DocxPackage, paragraphRuns, setRunText, W_NS, wChildren, type XmlElement } from "@/lib/doc/ooxml";
import type { ExportDocxChange, ExportWarning } from "@/lib/doc/types";

const MULTI_RUN_MESSAGE =
  "This bullet had more than one run (e.g. a bold or linked word mid-sentence); inline formatting after the first run was replaced by the first run's formatting.";

/** Runs inside the paragraph's w:hyperlink children - their text is part of the paragraph's
 * text, so an edit has to clear them too or the old link text would survive. */
function hyperlinkRuns(p: XmlElement): XmlElement[] {
  return wChildren(p, "hyperlink").flatMap((link) => wChildren(link, "r"));
}

/** Edits text inside the original DOCX's existing paragraphs (never regenerates the document).
 * Unchanged paragraphs, and every part other than word/document.xml, stay exactly as they were. */
export async function applyChanges(
  original: Uint8Array,
  changes: ExportDocxChange[],
): Promise<{ docx: Uint8Array; warnings: ExportWarning[] }> {
  const pkg = await DocxPackage.open(original);
  const paragraphs = pkg.paragraphs();
  const warnings: ExportWarning[] = [];

  for (const change of changes) {
    const bulletId = change.bullet_id ?? null;
    if (!Number.isInteger(change.paragraph) || change.paragraph < 0 || change.paragraph >= paragraphs.length) {
      warnings.push({ paragraph: change.paragraph, bullet_id: bulletId, applied: false, message: "No such paragraph in the original document." });
      continue;
    }

    const p = paragraphs[change.paragraph];
    const runs = paragraphRuns(p);
    const linkRuns = hyperlinkRuns(p);

    if (runs.length === 0) {
      // An empty-but-styled paragraph: add one run rather than leaving the text unformatted.
      const r = pkg.document.createElementNS(W_NS, "w:r");
      setRunText(r, change.text);
      p.appendChild(r);
    } else {
      setRunText(runs[0], change.text);
      for (const r of runs.slice(1)) setRunText(r, "");
    }
    for (const r of linkRuns) setRunText(r, "");

    if (runs.length + linkRuns.length > 1) {
      warnings.push({ paragraph: change.paragraph, bullet_id: bulletId, applied: true, message: MULTI_RUN_MESSAGE });
    }
  }

  return { docx: changes.length ? await pkg.saveWithDocument() : original, warnings };
}
