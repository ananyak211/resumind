import type { PDFPageProxy } from "pdfjs-dist/types/src/display/api";

import { newId } from "@/lib/doc/parse-docx";
import {
  classifySectionKind,
  containsDate,
  EMAIL_RE,
  findUrls,
  looksLikeBulletText,
  PHONE_RE,
  splitEntryHeader,
  stripBulletGlyph,
  upperRatio,
} from "@/lib/doc/patterns";
import { openPdf } from "@/lib/doc/pdfjs";
import type { ParseResponse } from "@/lib/doc/types";
import type { Bullet, Contact, Entry, ParseWarning, Section } from "@/lib/types/resume-content";

const MAX_CONTACT_SCAN_LINES = 6;
// Template mode re-lays content into one of the app's own templates, so this is a provisional
// budget for a typical single-column template - recomputed once a template is chosen.
const TEMPLATE_LINE_BUDGET_CHARS = 95;
const COLUMN_GAP_RATIO = 0.08;
// pdfjs gives no block structure, so these rebuild it from geometry.
const BLOCK_BREAK_LINE_STEP = 1.8; // baseline-to-baseline step, in font sizes
const BLOCK_SIZE_CHANGE = 0.1;
const SEGMENT_GAP = 0.9; // horizontal gap inside a row that splits it, in font sizes

interface PdfItem {
  text: string;
  x: number;
  right: number;
  baseline: number;
  size: number;
  bold: boolean;
  /** Width but no text: a glyph pdfjs couldn't map to Unicode (often a bullet symbol). */
  unmappedGlyph: boolean;
}

/** One visual run of text on a row (text separated from its neighbours by a wide gap). */
interface RawLine {
  text: string;
  bold: boolean;
  size: number;
  x0: number;
  right: number;
  y0: number;
  baseline: number;
  marker: boolean;
}

interface Line {
  text: string;
  bold: boolean;
  size: number;
  x0: number;
  y0: number;
  isBullet: boolean;
}

/** A line that is only a bullet glyph: 1-2 characters, all punctuation/symbols or Private Use Area. */
export function isGlyphMarker(text: string): boolean {
  const t = text.trim();
  const chars = [...t];
  if (chars.length === 0 || chars.length > 2) return false;
  return chars.every((ch) => {
    const cp = ch.codePointAt(0)!;
    return (cp >= 0xe000 && cp <= 0xf8ff) || /[\p{P}\p{S}]/u.test(ch);
  });
}

async function pageItems(page: PDFPageProxy): Promise<PdfItem[]> {
  await page.getOperatorList(); // resolves fonts so their real names are available
  const content = await page.getTextContent();
  const items: PdfItem[] = [];
  for (const raw of content.items) {
    if (!("str" in raw)) continue;
    const [a, b, c, d, e, f] = raw.transform as number[];
    const size = Math.hypot(c, d) || Math.hypot(a, b);
    if (!size) continue;
    if (raw.str === "" && raw.width === 0) continue;
    let fontName = "";
    try {
      fontName = (page.commonObjs.get(raw.fontName) as { name?: string } | undefined)?.name ?? "";
    } catch {
      // font not resolved; bold falls back to false
    }
    items.push({
      text: raw.str,
      x: e,
      right: e + raw.width,
      baseline: f,
      size,
      bold: fontName.toLowerCase().includes("bold"),
      unmappedGlyph: raw.str === "" && raw.width > 0,
    });
  }
  return items;
}

function joinItems(items: PdfItem[]): string {
  let text = "";
  let prevRight: number | null = null;
  for (const item of items) {
    if (prevRight !== null && item.x - prevRight > item.size * 0.2 && !/\s$/.test(text) && !/^\s/.test(item.text)) text += " ";
    text += item.text;
    if (item.text.trim() || item.unmappedGlyph) prevRight = item.right;
  }
  return text.trim();
}

/** Rows (shared baseline) split into segments wherever a wide horizontal gap appears. */
function rawLines(items: PdfItem[], pageHeight: number): RawLine[][] {
  const sorted = [...items].sort((p, q) => q.baseline - p.baseline || p.x - q.x);
  const rows: PdfItem[][] = [];
  for (const item of sorted) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].baseline - item.baseline) <= row[0].size * 0.3) row.push(item);
    else rows.push([item]);
  }

  return rows.map((row) => {
    row.sort((p, q) => p.x - q.x);
    const segments: PdfItem[][] = [];
    let current: PdfItem[] = [];
    let currentRight: number | null = null;
    for (const item of row) {
      const visible = item.text.trim() !== "" || item.unmappedGlyph;
      if (visible && currentRight !== null && item.x - currentRight > item.size * SEGMENT_GAP) {
        segments.push(current);
        current = [];
        currentRight = null;
      }
      current.push(item);
      if (visible) currentRight = item.right;
    }
    if (current.length) segments.push(current);

    return segments
      .map((segment): RawLine | null => {
        const visible = segment.filter((i) => i.text.trim() !== "" || i.unmappedGlyph);
        if (visible.length === 0) return null;
        const text = joinItems(segment);
        const size = Math.max(...visible.map((i) => i.size));
        const baseline = segment[0].baseline;
        return {
          text,
          bold: visible.some((i) => i.bold),
          size,
          x0: Math.min(...visible.map((i) => i.x)),
          right: Math.max(...visible.map((i) => i.right)),
          y0: pageHeight - baseline - size,
          baseline,
          marker: (text === "" && visible.every((i) => i.unmappedGlyph)) || isGlyphMarker(text),
        };
      })
      .filter((line): line is RawLine => line !== null);
  });
}

/** Groups segments into blocks: same column, similar size, ordinary line spacing. */
function blocks(rows: RawLine[][]): RawLine[][] {
  const out: RawLine[][] = [];
  const open: { lines: RawLine[]; left: number; right: number }[] = [];
  for (const row of rows) {
    for (const line of row) {
      const target = open.find((block) => {
        const last = block.lines[block.lines.length - 1];
        const step = last.baseline - line.baseline;
        const sameRow = step === 0;
        const overlaps = line.x0 <= block.right && line.right >= block.left;
        return (
          !sameRow &&
          overlaps &&
          step > 0 &&
          step <= last.size * BLOCK_BREAK_LINE_STEP &&
          Math.abs(line.size - last.size) <= last.size * BLOCK_SIZE_CHANGE
        );
      });
      const continuesMarkerRow =
        !target &&
        open.find((block) => {
          const last = block.lines[block.lines.length - 1];
          return last.marker && last.baseline === line.baseline && line.x0 >= last.right;
        });
      const block = target || continuesMarkerRow;
      if (block) {
        block.lines.push(line);
        block.left = Math.min(block.left, line.x0);
        block.right = Math.max(block.right, line.right);
      } else {
        const created = { lines: [line], left: line.x0, right: line.right };
        open.push(created);
        out.push(created.lines);
      }
    }
  }
  return out;
}

/** One logical line per paragraph/bullet: a block with no markers is one line (wrapped lines
 * rejoined); a block with markers splits at each marker. */
function extractLines(page: RawLine[][]): Line[] {
  const lines: Line[] = [];
  for (const block of blocks(page)) {
    const hasMarker = block.some((l) => l.marker);
    const groups: { items: RawLine[]; isBullet: boolean }[] = [];
    if (!hasMarker) {
      groups.push({ items: block.filter((l) => l.text), isBullet: false });
    } else {
      for (const line of block) {
        if (line.marker) groups.push({ items: [], isBullet: true });
        else if (groups.length) groups[groups.length - 1].items.push(line);
        else groups.push({ items: [line], isBullet: false });
      }
    }
    for (const group of groups) {
      if (group.items.length === 0) continue;
      const text = group.items.map((l) => l.text).join(" ").trim();
      if (!text) continue;
      lines.push({
        text,
        bold: group.items.some((l) => l.bold),
        size: Math.max(...group.items.map((l) => l.size)),
        x0: Math.min(...group.items.map((l) => l.x0)),
        y0: group.items[0].y0,
        isBullet: group.isBullet,
      });
    }
  }
  return lines;
}

function stableSortByY(lines: Line[]): Line[] {
  return lines.map((line, i) => ({ line, i })).sort((p, q) => p.line.y0 - q.line.y0 || p.i - q.i).map((x) => x.line);
}

function reorderForColumns(lines: Line[], pageWidth: number): [Line[], boolean] {
  if (lines.length === 0) return [lines, false];
  const xs = [...new Set(lines.map((l) => l.x0))].sort((a, b) => a - b);
  const clusters: number[][] = [[xs[0]]];
  for (const x of xs.slice(1)) {
    const last = clusters[clusters.length - 1];
    if (x - last[last.length - 1] > pageWidth * COLUMN_GAP_RATIO) clusters.push([x]);
    else last.push(x);
  }
  if (clusters.length < 2) return [stableSortByY(lines), false];

  const boundaries = clusters.map((c) => Math.min(...c));
  const columnOf = (x: number) => {
    let col = 0;
    boundaries.forEach((b, i) => {
      if (x >= b) col = i;
    });
    return col;
  };
  const counts = new Array(clusters.length).fill(0);
  for (const line of lines) counts[columnOf(line.x0)] += 1;
  const realColumns = counts.map((count, i) => [count, i]).filter(([count]) => count >= Math.max(3, lines.length * 0.15)).map(([, i]) => i);
  if (realColumns.length < 2) return [stableSortByY(lines), false];

  const ordered: Line[] = [];
  for (const col of realColumns.sort((a, b) => a - b)) ordered.push(...stableSortByY(lines.filter((l) => columnOf(l.x0) === col)));
  return [ordered, true];
}

function looksLikeHeading(line: Line, bodySize: number): boolean {
  if (!line.text || line.isBullet) return false;
  if (containsDate(line.text) || [...line.text].length > 50) return false;
  if (line.size >= bodySize * 1.15) return true;
  return line.bold && (upperRatio(line.text) ?? 0) > 0.7;
}

function looksLikeEntryHeader(line: Line): boolean {
  if (!line.text || line.isBullet) return false;
  if (containsDate(line.text)) return true;
  return [...line.text].length <= 100 && line.bold;
}

export async function parsePdf(bytes: Uint8Array): Promise<ParseResponse> {
  const doc = await openPdf(bytes);
  const allLines: Line[] = [];
  let multiColumnPages = 0;
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      const [ordered, isMultiColumn] = reorderForColumns(extractLines(rawLines(await pageItems(page), height)), width);
      if (isMultiColumn) multiColumnPages += 1;
      allLines.push(...ordered);
    }
  } finally {
    await doc.loadingTask.destroy();
  }

  const sizes = allLines.map((l) => l.size).filter(Boolean).sort((a, b) => a - b);
  const bodySize = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 10;

  const warnings: ParseWarning[] = [];
  if (multiColumnPages) warnings.push({ code: "multi_column_pdf", message: "Detected a multi-column layout; reading order was inferred." });

  let name = "";
  let email = "";
  let phone = "";
  const links: string[] = [];
  let startIndex = 0;
  for (const line of allLines.slice(0, MAX_CONTACT_SCAN_LINES)) {
    if (looksLikeHeading(line, bodySize)) break;
    const foundEmail = EMAIL_RE.exec(line.text);
    const foundUrls = findUrls(line.text);
    const foundPhone = foundEmail ? null : PHONE_RE.exec(line.text);
    if (foundEmail) email = foundEmail[0];
    if (foundPhone) phone = foundPhone[0];
    links.push(...foundUrls);
    if (!name && !foundEmail && foundUrls.length === 0 && !foundPhone) name = line.text;
    startIndex += 1;
  }
  const contact: Contact = { name, email, phone, location: "", links };

  const sections: Section[] = [];
  let currentSection: Section | null = null;
  let currentEntry: Entry | null = null;
  let sectionOrder = 0;
  let syntheticParagraph = 0;

  const ensureEntry = (): Entry => {
    if (!currentEntry) {
      currentEntry = { id: newId("ent"), title: "", org: "", location: "", start: "", end: "", bullets: [] };
      currentSection!.entries.push(currentEntry);
    }
    return currentEntry;
  };
  const makeBullet = (text: string): Bullet => ({
    id: newId("b"),
    text,
    anchor: { paragraph: syntheticParagraph++, runs: [0], style: "Normal", line_budget_chars: TEMPLATE_LINE_BUDGET_CHARS },
  });

  for (const line of allLines.slice(startIndex)) {
    const text = line.text;
    if (!text) continue;

    if (looksLikeHeading(line, bodySize)) {
      sectionOrder += 1;
      currentSection = { id: newId("sec"), kind: classifySectionKind(text), heading: text, order: sectionOrder, entries: [] };
      sections.push(currentSection);
      currentEntry = null;
      continue;
    }

    if (!currentSection) {
      sectionOrder += 1;
      currentSection = { id: newId("sec"), kind: "other", heading: "", order: sectionOrder, entries: [] };
      sections.push(currentSection);
    }

    if (line.isBullet || looksLikeBulletText(text)) {
      ensureEntry().bullets.push(makeBullet(stripBulletGlyph(text)));
      continue;
    }

    if (looksLikeEntryHeader(line)) {
      const [title, org, location, start, end] = splitEntryHeader(text);
      const entry: Entry = { id: newId("ent"), title, org, location, start, end, bullets: [] };
      currentEntry = entry;
      currentSection.entries.push(entry);
      if (!start) {
        warnings.push({ code: "low_confidence_dates", message: `Could not find a date range in "${text}".`, entry_id: entry.id, field: "start" });
      }
      continue;
    }

    ensureEntry().bullets.push(makeBullet(text));
  }

  return { content: { contact, sections }, mode: "template", warnings };
}
