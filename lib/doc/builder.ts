import { readFileSync } from "fs";
import { join } from "path";

import JSZip from "jszip";

import { DOCUMENT_PART, parseXml, serializeXml, W_NS, wAttr, wChild, wChildren, type XmlElement } from "@/lib/doc/ooxml";

// python-docx's default template (MIT licensed): Letter page and the built-in styles,
// including "List Bullet" with its bullet numbering.
const BASE_TEMPLATE = join(process.cwd(), "lib/doc/assets/base.docx");

export interface RunSpec {
  text: string;
  bold?: boolean;
  italic?: boolean;
  sizePt?: number;
}

export interface ParagraphSpec {
  runs: RunSpec[];
  styleId?: string;
  align?: "left" | "center";
  spaceBeforePt?: number;
  spaceAfterPt?: number;
}

export interface DocumentSpec {
  fontName: string;
  fontSizePt: number;
  marginIn: number;
  paragraphs: ParagraphSpec[];
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function runContentXml(text: string): string {
  let xml = "";
  for (const part of text.split(/(\t|\r?\n)/)) {
    if (part === "\t") xml += "<w:tab/>";
    else if (part === "\n" || part === "\r\n") xml += "<w:br/>";
    else if (part) xml += `<w:t${/^\s|\s$/.test(part) ? ' xml:space="preserve"' : ""}>${escapeXml(part)}</w:t>`;
  }
  return xml;
}

function runXml(run: RunSpec): string {
  const props: string[] = [];
  if (run.bold !== undefined) props.push(run.bold ? "<w:b/>" : '<w:b w:val="0"/>');
  if (run.italic !== undefined) props.push(run.italic ? "<w:i/>" : '<w:i w:val="0"/>');
  if (run.sizePt !== undefined) props.push(`<w:sz w:val="${Math.round(run.sizePt * 2)}"/>`);
  return `<w:r>${props.length ? `<w:rPr>${props.join("")}</w:rPr>` : ""}${runContentXml(run.text)}</w:r>`;
}

function paragraphXml(p: ParagraphSpec): string {
  const props: string[] = [];
  if (p.styleId) props.push(`<w:pStyle w:val="${escapeXml(p.styleId)}"/>`);
  if (p.spaceBeforePt !== undefined || p.spaceAfterPt !== undefined) {
    const before = p.spaceBeforePt !== undefined ? ` w:before="${Math.round(p.spaceBeforePt * 20)}"` : "";
    const after = p.spaceAfterPt !== undefined ? ` w:after="${Math.round(p.spaceAfterPt * 20)}"` : "";
    props.push(`<w:spacing${before}${after}/>`);
  }
  if (p.align) props.push(`<w:jc w:val="${p.align}"/>`);
  return `<w:p>${props.length ? `<w:pPr>${props.join("")}</w:pPr>` : ""}${p.runs.map(runXml).join("")}</w:p>`;
}

/** Builds a fresh DOCX from the base template: Normal style font/size, uniform margins, body. */
export async function buildDocx(spec: DocumentSpec): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(readFileSync(BASE_TEMPLATE));

  const stylesDoc = parseXml(await zip.file("word/styles.xml")!.async("string"));
  const normal = wChildren(stylesDoc.documentElement, "style").find((s) => wAttr(s, "styleId") === "Normal")!;
  let rPr = wChild(normal, "rPr");
  if (!rPr) {
    rPr = stylesDoc.createElementNS(W_NS, "w:rPr");
    normal.appendChild(rPr);
  }
  for (const child of wChildren(rPr)) if (child.localName === "rFonts" || child.localName === "sz") rPr.removeChild(child);
  const rFonts = stylesDoc.createElementNS(W_NS, "w:rFonts");
  rFonts.setAttributeNS(W_NS, "w:ascii", spec.fontName);
  rFonts.setAttributeNS(W_NS, "w:hAnsi", spec.fontName);
  const sz = stylesDoc.createElementNS(W_NS, "w:sz");
  sz.setAttributeNS(W_NS, "w:val", String(Math.round(spec.fontSizePt * 2)));
  rPr.insertBefore(sz, rPr.firstChild);
  rPr.insertBefore(rFonts, rPr.firstChild);
  zip.file("word/styles.xml", serializeXml(stylesDoc));

  const doc = parseXml(await zip.file(DOCUMENT_PART)!.async("string"));
  const body = wChild(doc.documentElement, "body")!;
  const sectPr = wChild(body, "sectPr")!;
  const pgMar = wChild(sectPr, "pgMar")!;
  const margin = String(Math.round(spec.marginIn * 1440));
  for (const side of ["top", "right", "bottom", "left"]) pgMar.setAttributeNS(W_NS, `w:${side}`, margin);

  const fragment = parseXml(`<root xmlns:w="${W_NS}">${spec.paragraphs.map(paragraphXml).join("")}</root>`);
  for (const p of wChildren(fragment.documentElement, "p")) body.insertBefore(doc.importNode(p, true) as XmlElement, sectPr);
  zip.file(DOCUMENT_PART, serializeXml(doc));

  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
