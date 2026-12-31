import { existsSync, readFileSync } from "fs";

import JSZip from "jszip";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { chromium } from "playwright-core";

import { DOCUMENT_PART, DocxPackage, paragraphRuns, paragraphText, parseXml, runBold, serializeXml, W_NS, wAttr, wChild, type XmlDocument } from "@/lib/doc/ooxml";

export const SAMPLE_DOCX_PATH = "tests/fixtures/sample-resume.docx";
export const SAMPLE_PDF_PATH = "tests/fixtures/sample-resume.pdf";

export function sampleDocx(): Uint8Array {
  return new Uint8Array(readFileSync(SAMPLE_DOCX_PATH));
}

export function samplePdf(): Uint8Array {
  return new Uint8Array(readFileSync(SAMPLE_PDF_PATH));
}

/** True when a local Chromium exists for the PDF tests (`npx playwright install chromium`). */
export const chromiumAvailable = (() => {
  try {
    return existsSync(process.env.CHROMIUM_EXECUTABLE_PATH || chromium.executablePath());
  } catch {
    return false;
  }
})();

/** Rewrites one XML part of a DOCX. */
export async function editPart(docx: Uint8Array, part: string, edit: (doc: XmlDocument, zip: JSZip) => void | Promise<void>): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(docx);
  const doc = parseXml(await zip.file(part)!.async("string"));
  await edit(doc, zip);
  zip.file(part, serializeXml(doc));
  return zip.generateAsync({ type: "uint8array" });
}

/** Appends raw body XML (in the w: namespace) just before the body's sectPr. */
export async function appendBodyXml(docx: Uint8Array, xml: string): Promise<Uint8Array> {
  return editPart(docx, DOCUMENT_PART, (doc) => {
    const body = wChild(doc.documentElement, "body")!;
    const fragment = parseXml(`<root xmlns:w="${W_NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">${xml}</root>`);
    const sectPr = wChild(body, "sectPr");
    for (let node = fragment.documentElement!.firstChild; node; node = node.nextSibling) {
      if (node.nodeType === 1) body.insertBefore(doc.importNode(node, true), sectPr);
    }
  });
}

export interface ParagraphSnapshot {
  text: string;
  style: string;
  runs: { text: string; bold: boolean | null; font: string | null }[];
}

export async function snapshot(docx: Uint8Array): Promise<ParagraphSnapshot[]> {
  const pkg = await DocxPackage.open(docx);
  return pkg.paragraphs().map((p) => ({
    text: paragraphText(p),
    style: pkg.styles.paragraphStyle(p)?.name ?? "",
    runs: paragraphRuns(p).map((r) => ({
      text: r.textContent ?? "",
      bold: runBold(r),
      font: wAttr(wChild(wChild(r, "rPr"), "rFonts"), "ascii"),
    })),
  }));
}

export async function normalStyle(docx: Uint8Array): Promise<{ font: string | null; sizePt: number | null; leftMarginIn: number }> {
  const pkg = await DocxPackage.open(docx);
  const normal = [...pkg.styles.byId.values()].find((s) => s.name === "Normal")!;
  const sz = wAttr(wChild(normal.rPr, "sz"), "val");
  return {
    font: wAttr(wChild(normal.rPr, "rFonts"), "ascii"),
    sizePt: sz ? Number(sz) / 2 : null,
    leftMarginIn: pkg.firstSectionGeometry().marginTwips.left / 1440,
  };
}

export async function textPdf(lines: string[], pages = 1): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let n = 0; n < pages; n++) {
    const page = doc.addPage([612, 792]);
    lines.forEach((line, i) => page.drawText(line.replace("{n}", String(n + 1)), { x: 72, y: 720 - i * 16, size: 11, font }));
  }
  return doc.save();
}

export async function imageOnlyPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]).drawRectangle({ x: 72, y: 600, width: 200, height: 100, color: rgb(0.2, 0.2, 0.2) });
  return doc.save();
}
