import { buildDocx, type ParagraphSpec } from "@/lib/doc/builder";
import { DocxPackage, styleOwnFontName, styleOwnFontSizePt } from "@/lib/doc/ooxml";
import { parseInlineRuns } from "@/lib/doc/richtext";

const DEFAULT_FONT_NAME = "Calibri";
const DEFAULT_FONT_SIZE_PT = 11;
const DEFAULT_MARGIN_IN = 1;

/** The master DOCX's Normal style font name and size, so a cover letter can match it. Nulls
 * for anything that isn't a readable DOCX. */
export async function masterFont(docx: Uint8Array): Promise<{ name: string | null; sizePt: number | null }> {
  try {
    const pkg = await DocxPackage.open(docx);
    const normal = [...pkg.styles.byId.values()].find((s) => s.type === "paragraph" && s.name === "Normal") ?? null;
    return { name: styleOwnFontName(normal), sizePt: styleOwnFontSizePt(normal) };
  } catch {
    return { name: null, sizePt: null };
  }
}

/** Cover letters are always built fresh. Body paragraphs may carry the editor's inline HTML. */
export async function renderCoverLetterDocx(params: {
  contactName: string;
  contactLine: string;
  bodyParagraphs: string[];
  fontName?: string | null;
  fontSizePt?: number | null;
  marginIn?: number | null;
}): Promise<Uint8Array> {
  const fontName = params.fontName || DEFAULT_FONT_NAME;
  const size = params.fontSizePt || DEFAULT_FONT_SIZE_PT;
  const paragraphs: ParagraphSpec[] = [];

  if (params.contactName) paragraphs.push({ align: "left", runs: [{ text: params.contactName, bold: true, sizePt: size + 4 }] });
  if (params.contactLine) paragraphs.push({ runs: [{ text: params.contactLine }] });
  paragraphs.push({ runs: [] });

  for (const html of params.bodyParagraphs) {
    const runs = parseInlineRuns(html);
    if (!runs.some((r) => r.text.trim())) continue;
    paragraphs.push({ spaceAfterPt: size * 0.8, runs: runs.map((r) => ({ text: r.text, bold: r.bold, italic: r.italic })) });
  }

  return buildDocx({ fontName, fontSizePt: size, marginIn: params.marginIn ?? DEFAULT_MARGIN_IN, paragraphs });
}
