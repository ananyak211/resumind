import { randomBytes } from "crypto";

import {
  DocxPackage,
  paragraphRuns,
  paragraphText,
  runBold,
  runFontSizePt,
  runText,
  styleOwnFontSizePt,
  type SectionGeometry,
  type StyleTable,
  type XmlElement,
} from "@/lib/doc/ooxml";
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
import type { Bullet, Contact, Entry, ParseWarning, Section } from "@/lib/types/resume-content";
import type { ParseResponse } from "@/lib/doc/types";

const MAX_CONTACT_SCAN_PARAGRAPHS = 6;
const DEFAULT_FONT_SIZE_PT = 11;
const AVG_CHAR_WIDTH_FACTOR = 0.52;

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(4).toString("hex")}`;
}

class Classifier {
  constructor(
    private readonly styles: StyleTable,
    private readonly geometry: SectionGeometry,
  ) {}

  styleName(p: XmlElement): string {
    return this.styles.paragraphStyle(p)?.name ?? "";
  }

  isBulletStyle(p: XmlElement): boolean {
    const name = this.styleName(p).toLowerCase();
    return name.includes("list") || name.includes("bullet");
  }

  isHeadingStyle(p: XmlElement): boolean {
    const name = this.styleName(p).toLowerCase();
    return name.includes("heading") || name === "title";
  }

  isBold(p: XmlElement): boolean {
    const first = paragraphRuns(p).find((r) => runText(r).trim());
    return first ? runBold(first) === true : false;
  }

  looksLikeSectionHeading(p: XmlElement): boolean {
    const text = paragraphText(p).trim();
    if (!text || looksLikeBulletText(text)) return false;
    if (this.isHeadingStyle(p)) return true;
    if ([...text].length > 40 || containsDate(text)) return false;
    const ratio = upperRatio(text);
    if (ratio === null) return false;
    return ratio > 0.7 && this.isBold(p);
  }

  looksLikeEntryHeader(p: XmlElement): boolean {
    const text = paragraphText(p).trim();
    if (!text || looksLikeBulletText(text)) return false;
    if (containsDate(text)) return true;
    return [...text].length <= 100 && this.isBold(p);
  }

  fontSizePt(p: XmlElement): number {
    for (const r of paragraphRuns(p)) {
      const size = runFontSizePt(r);
      if (size !== null) return size;
    }
    return styleOwnFontSizePt(this.styles.paragraphStyle(p)) ?? DEFAULT_FONT_SIZE_PT;
  }

  /** Approximate characters per line: usable width over an average glyph width. */
  lineBudgetChars(p: XmlElement): number {
    const { pageWidthTwips, marginTwips } = this.geometry;
    const usableWidthPt = (pageWidthTwips - marginTwips.left - marginTwips.right) / 20;
    return Math.max(20, Math.trunc(usableWidthPt / (this.fontSizePt(p) * AVG_CHAR_WIDTH_FACTOR)));
  }

  anchor(p: XmlElement, index: number): Bullet["anchor"] {
    return {
      paragraph: index,
      runs: paragraphRuns(p).map((_, i) => i),
      style: this.styleName(p) || "Normal",
      line_budget_chars: this.lineBudgetChars(p),
    };
  }
}

function parseContact(paragraphs: XmlElement[], classifier: Classifier): [Contact, number] {
  let name = "";
  let email = "";
  let phone = "";
  const links: string[] = [];
  let consumed = 0;

  for (const p of paragraphs.slice(0, MAX_CONTACT_SCAN_PARAGRAPHS)) {
    const text = paragraphText(p).trim();
    if (!text) {
      consumed += 1;
      continue;
    }
    if (classifier.looksLikeSectionHeading(p)) break;

    const foundEmail = EMAIL_RE.exec(text);
    const foundUrls = findUrls(text);
    const foundPhone = foundEmail ? null : PHONE_RE.exec(text);

    if (foundEmail) email = foundEmail[0];
    if (foundPhone) phone = foundPhone[0];
    links.push(...foundUrls);
    if (!name && !foundEmail && foundUrls.length === 0 && !foundPhone) name = text;
    consumed += 1;
  }
  return [{ name, email, phone, location: "", links }, consumed];
}

export async function parseDocx(bytes: Uint8Array): Promise<ParseResponse> {
  const pkg = await DocxPackage.open(bytes);
  const paragraphs = pkg.paragraphs();
  const classifier = new Classifier(pkg.styles, pkg.firstSectionGeometry());

  const [contact, startIndex] = parseContact(paragraphs, classifier);

  const sections: Section[] = [];
  const warnings: ParseWarning[] = [];
  let currentSection: Section | null = null;
  let currentEntry: Entry | null = null;
  let sectionOrder = 0;

  const ensureEntry = (): Entry => {
    if (!currentEntry) {
      currentEntry = { id: newId("ent"), title: "", org: "", location: "", start: "", end: "", bullets: [] };
      currentSection!.entries.push(currentEntry);
    }
    return currentEntry;
  };

  for (let index = startIndex; index < paragraphs.length; index++) {
    const p = paragraphs[index];
    const text = paragraphText(p).trim();
    if (!text) continue;

    if (classifier.looksLikeSectionHeading(p)) {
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
      warnings.push({ code: "content_before_heading", message: "Found content before any section heading.", section_id: currentSection.id });
    }

    if (classifier.isBulletStyle(p) || looksLikeBulletText(text)) {
      ensureEntry().bullets.push({ id: newId("b"), text: stripBulletGlyph(text), anchor: classifier.anchor(p, index) });
      continue;
    }

    if (classifier.looksLikeEntryHeader(p)) {
      const [title, org, location, start, end] = splitEntryHeader(text);
      const entry: Entry = { id: newId("ent"), title, org, location, start, end, bullets: [] };
      currentEntry = entry;
      currentSection.entries.push(entry);
      if (!start) {
        warnings.push({ code: "low_confidence_dates", message: `Could not find a date range in "${text}".`, entry_id: entry.id, field: "start" });
      }
      if (!org) {
        warnings.push({
          code: "low_confidence_org",
          message: `Could not split "${text}" into a title and an organisation.`,
          entry_id: entry.id,
          field: "org",
        });
      }
      continue;
    }

    const entry = ensureEntry();
    entry.bullets.push({ id: newId("b"), text, anchor: classifier.anchor(p, index) });
    warnings.push({
      code: "unclassified_line",
      message: `Line "${text}" did not clearly match a heading, entry, or bullet pattern.`,
      entry_id: entry.id,
    });
  }

  return { content: { contact, sections }, mode: "native", warnings };
}
