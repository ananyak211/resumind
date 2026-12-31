import { buildDocx, type ParagraphSpec } from "@/lib/doc/builder";
import type { TemplateName } from "@/lib/doc/types";
import type { ResumeContent } from "@/lib/types/resume-content";

interface TemplateDefaults {
  fontName: string;
  fontSizePt: number;
  marginIn: number;
  headingUpper: boolean;
}

export const TEMPLATES: Record<TemplateName, TemplateDefaults> = {
  classic: { fontName: "Georgia", fontSizePt: 11, marginIn: 1.0, headingUpper: true },
  modern: { fontName: "Calibri", fontSizePt: 10.5, marginIn: 0.75, headingUpper: true },
  compact: { fontName: "Calibri", fontSizePt: 9.5, marginIn: 0.5, headingUpper: false },
};

/** Template mode: a PDF-sourced master has no original DOCX to edit, so output is built fresh
 * into one of three ATS-safe layouts. Font, size and margin override the template defaults. */
export async function renderTemplateDocx(
  content: ResumeContent,
  template: TemplateName = "modern",
  options: { fontName?: string | null; fontSizePt?: number | null; marginIn?: number | null } = {},
): Promise<Uint8Array> {
  const defaults = TEMPLATES[template];
  const fontName = options.fontName || defaults.fontName;
  const size = options.fontSizePt || defaults.fontSizePt;
  const marginIn = options.marginIn ?? defaults.marginIn;
  const paragraphs: ParagraphSpec[] = [];

  const { contact } = content;
  if (contact.name) {
    paragraphs.push({ align: template === "classic" ? "left" : "center", runs: [{ text: contact.name, bold: true, sizePt: size + 6 }] });
  }
  const contactLine = [contact.email, contact.phone, contact.location, ...contact.links].filter(Boolean).join(" | ");
  if (contactLine) paragraphs.push({ align: template === "classic" ? undefined : "center", runs: [{ text: contactLine }] });

  for (const section of [...content.sections].sort((a, b) => a.order - b.order)) {
    paragraphs.push({
      spaceBeforePt: size * 0.8,
      spaceAfterPt: 2,
      runs: [{ text: defaults.headingUpper ? section.heading.toUpperCase() : section.heading, bold: true, sizePt: size + 1 }],
    });
    for (const entry of section.entries) {
      const headerParts = [entry.title, entry.org, entry.location].filter(Boolean);
      const dates = [entry.start, entry.end].filter(Boolean).join(" – ");
      if (headerParts.length || dates) {
        const runs = [];
        if (headerParts.length) runs.push({ text: headerParts.join(", "), bold: true });
        if (dates) runs.push({ text: `  ${dates}` });
        paragraphs.push({ spaceAfterPt: 1, runs });
      }
      for (const bullet of entry.bullets) paragraphs.push({ styleId: "ListBullet", spaceAfterPt: 1, runs: [{ text: bullet.text }] });
    }
  }

  return buildDocx({ fontName, fontSizePt: size, marginIn, paragraphs });
}
