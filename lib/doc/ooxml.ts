import { DOMParser, XMLSerializer, type Document as XmlDocument, type Element as XmlElement } from "@xmldom/xmldom";
import JSZip from "jszip";

import { DocError } from "@/lib/doc/errors";

export type { XmlDocument, XmlElement };

export const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const WP_NS = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";

export const DOCUMENT_PART = "word/document.xml";

const INVALID_DOCX = () => new DocError("invalid_docx", "This file could not be read. It may be damaged.");

export function parseXml(xml: string): XmlDocument {
  let failed = false;
  const doc = new DOMParser({
    onError: (level) => {
      if (level === "fatalError") failed = true;
    },
  }).parseFromString(xml, "text/xml");
  if (failed || !doc.documentElement) throw INVALID_DOCX();
  return doc;
}

export function serializeXml(doc: XmlDocument): string {
  return new XMLSerializer().serializeToString(doc);
}

/** Direct element children in the `w:` namespace, optionally filtered by local name. */
export function wChildren(el: XmlElement | null | undefined, localName?: string): XmlElement[] {
  const out: XmlElement[] = [];
  if (!el) return out;
  for (let node = el.firstChild; node; node = node.nextSibling) {
    if (node.nodeType !== 1) continue;
    const child = node as XmlElement;
    if (child.namespaceURI !== W_NS) continue;
    if (localName && child.localName !== localName) continue;
    out.push(child);
  }
  return out;
}

export function wChild(el: XmlElement | null | undefined, localName: string): XmlElement | null {
  if (!el) return null;
  return wChildren(el, localName)[0] ?? null;
}

export function wAttr(el: XmlElement | null | undefined, name: string): string | null {
  if (!el) return null;
  const value = el.getAttributeNS(W_NS, name);
  return value === "" && !el.hasAttributeNS(W_NS, name) ? null : value;
}

/** A `w:b`/`w:i`-style on/off property: absent = null, present with no or a truthy val = true. */
export function onOff(el: XmlElement | null): boolean | null {
  if (!el) return null;
  const val = wAttr(el, "val");
  if (val === null) return true;
  return !["0", "false", "off", "none"].includes(val.toLowerCase());
}

function halfPointsToPt(el: XmlElement | null): number | null {
  const val = wAttr(el, "val");
  if (val === null) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n / 2 : null;
}

// ---------------------------------------------------------------------------------------
// Runs and paragraphs, matching python-docx 1.x semantics (the anchors stored in resume
// content were produced by those semantics, so parse and export must agree on them).

/** Run text: w:t, w:tab/w:ptab -> "\t", w:br (text wrapping) / w:cr -> "\n", w:noBreakHyphen -> "-". */
export function runText(r: XmlElement): string {
  let text = "";
  for (const child of wChildren(r)) {
    switch (child.localName) {
      case "t":
        text += child.textContent ?? "";
        break;
      case "tab":
      case "ptab":
        text += "\t";
        break;
      case "br": {
        const type = wAttr(child, "type");
        if (type === null || type === "textWrapping") text += "\n";
        break;
      }
      case "cr":
        text += "\n";
        break;
      case "noBreakHyphen":
        text += "-";
        break;
    }
  }
  return text;
}

/** Replaces all run content except w:rPr with `text` (tabs and newlines become w:tab / w:br). */
export function setRunText(r: XmlElement, text: string): void {
  const doc = r.ownerDocument!;
  for (const child of wChildren(r)) {
    if (child.localName !== "rPr") r.removeChild(child);
  }
  // Non-element children (whitespace text nodes) carry no content in a run.
  for (let node = r.firstChild; node; ) {
    const next = node.nextSibling;
    if (node.nodeType !== 1) r.removeChild(node);
    node = next;
  }
  let buffer = "";
  const flush = () => {
    if (!buffer) return;
    const t = doc.createElementNS(W_NS, "w:t");
    if (/^\s|\s$/.test(buffer)) t.setAttribute("xml:space", "preserve");
    t.appendChild(doc.createTextNode(buffer));
    r.appendChild(t);
    buffer = "";
  };
  for (const ch of text) {
    if (ch === "\t") {
      flush();
      r.appendChild(doc.createElementNS(W_NS, "w:tab"));
    } else if (ch === "\n" || ch === "\r") {
      flush();
      r.appendChild(doc.createElementNS(W_NS, "w:br"));
    } else {
      buffer += ch;
    }
  }
  flush();
}

/** python-docx `Paragraph.runs`: direct-child w:r only. */
export function paragraphRuns(p: XmlElement): XmlElement[] {
  return wChildren(p, "r");
}

/** python-docx `Paragraph.text`: direct w:r plus w:hyperlink's own w:r children. */
export function paragraphText(p: XmlElement): string {
  let text = "";
  for (const child of wChildren(p)) {
    if (child.localName === "r") text += runText(child);
    else if (child.localName === "hyperlink") text += wChildren(child, "r").map(runText).join("");
  }
  return text;
}

export function runBold(r: XmlElement): boolean | null {
  return onOff(wChild(wChild(r, "rPr"), "b"));
}

export function runFontSizePt(r: XmlElement): number | null {
  return halfPointsToPt(wChild(wChild(r, "rPr"), "sz"));
}

// ---------------------------------------------------------------------------------------
// Styles

/** python-docx's BabelFish: the few built-in styles whose styles.xml name differs from the UI name. */
const UI_STYLE_NAMES: Record<string, string> = {
  caption: "Caption",
  footer: "Footer",
  header: "Header",
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`heading ${i + 1}`, `Heading ${i + 1}`])),
};

export interface StyleDef {
  id: string;
  name: string;
  type: string;
  basedOn: string | null;
  isDefault: boolean;
  pPr: XmlElement | null;
  rPr: XmlElement | null;
}

export class StyleTable {
  readonly byId = new Map<string, StyleDef>();
  readonly docDefaultRPr: XmlElement | null;
  readonly docDefaultPPr: XmlElement | null;

  constructor(stylesDoc: XmlDocument | null) {
    const root = stylesDoc?.documentElement ?? null;
    const docDefaults = root ? wChild(root, "docDefaults") : null;
    this.docDefaultRPr = wChild(wChild(docDefaults, "rPrDefault"), "rPr");
    this.docDefaultPPr = wChild(wChild(docDefaults, "pPrDefault"), "pPr");
    if (!root) return;
    for (const style of wChildren(root, "style")) {
      const id = wAttr(style, "styleId");
      if (!id) continue;
      const rawName = wAttr(wChild(style, "name"), "val") ?? id;
      this.byId.set(id, {
        id,
        name: UI_STYLE_NAMES[rawName] ?? rawName,
        type: wAttr(style, "type") ?? "paragraph",
        basedOn: wAttr(wChild(style, "basedOn"), "val"),
        isDefault: ["1", "true", "on"].includes((wAttr(style, "default") ?? "").toLowerCase()),
        pPr: wChild(style, "pPr"),
        rPr: wChild(style, "rPr"),
      });
    }
  }

  defaultStyle(type: string): StyleDef | null {
    for (const style of this.byId.values()) if (style.type === type && style.isDefault) return style;
    return null;
  }

  /** python-docx `paragraph.style`: the w:pStyle target if it's a paragraph style, else the default. */
  paragraphStyle(p: XmlElement): StyleDef | null {
    const id = wAttr(wChild(wChild(p, "pPr"), "pStyle"), "val");
    const style = id ? this.byId.get(id) : undefined;
    if (style && style.type === "paragraph") return style;
    return this.defaultStyle("paragraph");
  }

  /** The style chain from the most specific style up through w:basedOn ancestors. */
  chain(style: StyleDef | null): StyleDef[] {
    const out: StyleDef[] = [];
    const seen = new Set<string>();
    for (let s = style; s && !seen.has(s.id); s = s.basedOn ? (this.byId.get(s.basedOn) ?? null) : null) {
      seen.add(s.id);
      out.push(s);
    }
    return out;
  }
}

/** A style's own w:sz (no inheritance), as python-docx `style.font.size` reads it. */
export function styleOwnFontSizePt(style: StyleDef | null): number | null {
  return halfPointsToPt(wChild(style?.rPr, "sz"));
}

/** A style's own w:rFonts/@w:ascii, as python-docx `style.font.name` reads it. */
export function styleOwnFontName(style: StyleDef | null): string | null {
  return wAttr(wChild(style?.rPr, "rFonts"), "ascii");
}

// ---------------------------------------------------------------------------------------
// The package

export interface SectionGeometry {
  pageWidthTwips: number;
  pageHeightTwips: number;
  marginTwips: { top: number; right: number; bottom: number; left: number };
}

export interface ThemeFonts {
  major: string | null;
  minor: string | null;
}

export class DocxPackage {
  private constructor(
    readonly zip: JSZip,
    readonly document: XmlDocument,
    readonly body: XmlElement,
    readonly styles: StyleTable,
    readonly theme: ThemeFonts,
    private readonly relsDoc: XmlDocument | null,
  ) {}

  static async open(bytes: Uint8Array): Promise<DocxPackage> {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(bytes);
    } catch {
      throw INVALID_DOCX();
    }
    const documentFile = zip.file(DOCUMENT_PART);
    if (!documentFile) throw INVALID_DOCX();
    const document = parseXml(await documentFile.async("string"));
    const body = wChild(document.documentElement, "body");
    if (!body) throw INVALID_DOCX();

    const stylesXml = await zip.file("word/styles.xml")?.async("string");
    const styles = new StyleTable(stylesXml ? parseXml(stylesXml) : null);

    const themeXml = await zip.file("word/theme/theme1.xml")?.async("string");
    const theme: ThemeFonts = { major: null, minor: null };
    if (themeXml) {
      const themeDoc = parseXml(themeXml);
      const latin = (fontTag: string) => {
        const font = themeDoc.getElementsByTagNameNS(A_NS, fontTag)[0];
        const typeface = font?.getElementsByTagNameNS(A_NS, "latin")[0]?.getAttribute("typeface");
        return typeface || null;
      };
      theme.major = latin("majorFont");
      theme.minor = latin("minorFont");
    }

    const relsXml = await zip.file("word/_rels/document.xml.rels")?.async("string");
    return new DocxPackage(zip, document, body, styles, theme, relsXml ? parseXml(relsXml) : null);
  }

  /** python-docx `document.paragraphs`: direct w:p children of w:body - the anchor index space. */
  paragraphs(): XmlElement[] {
    return wChildren(this.body, "p");
  }

  tables(): XmlElement[] {
    return wChildren(this.body, "tbl");
  }

  /** python-docx `document.inline_shapes`: //w:p/w:r/w:drawing/wp:inline anywhere in the body. */
  inlineShapeCount(): number {
    let count = 0;
    const drawings = this.document.getElementsByTagNameNS(W_NS, "drawing");
    for (let i = 0; i < drawings.length; i++) {
      const drawing = drawings[i];
      const r = drawing.parentNode as XmlElement | null;
      const p = r?.parentNode as XmlElement | null;
      if (r?.localName !== "r" || p?.localName !== "p") continue;
      for (let node = drawing.firstChild; node; node = node.nextSibling) {
        if (node.nodeType === 1 && (node as XmlElement).namespaceURI === WP_NS && (node as XmlElement).localName === "inline") count++;
      }
    }
    return count;
  }

  /** Every w:sectPr in document order (paragraph-level ones first, then the body's own). */
  sectPrs(): XmlElement[] {
    const out: XmlElement[] = [];
    for (const p of this.paragraphs()) {
      const sectPr = wChild(wChild(p, "pPr"), "sectPr");
      if (sectPr) out.push(sectPr);
    }
    const bodySectPr = wChild(this.body, "sectPr");
    if (bodySectPr) out.push(bodySectPr);
    return out;
  }

  firstSectionGeometry(): SectionGeometry {
    const sectPr = this.sectPrs()[0] ?? null;
    const pgSz = wChild(sectPr, "pgSz");
    const pgMar = wChild(sectPr, "pgMar");
    const num = (el: XmlElement | null, name: string, fallback: number) => {
      const v = Number(wAttr(el, name));
      return Number.isFinite(v) && wAttr(el, name) !== null ? v : fallback;
    };
    return {
      pageWidthTwips: num(pgSz, "w", 12240),
      pageHeightTwips: num(pgSz, "h", 15840),
      marginTwips: {
        top: num(pgMar, "top", 1440),
        right: num(pgMar, "right", 1440),
        bottom: num(pgMar, "bottom", 1440),
        left: num(pgMar, "left", 1440),
      },
    };
  }

  /** The part path a relationship id in document.xml.rels points to (e.g. "word/header1.xml"). */
  relTarget(rId: string): string | null {
    const rels = this.relsDoc?.getElementsByTagNameNS(REL_NS, "Relationship");
    if (!rels) return null;
    for (let i = 0; i < rels.length; i++) {
      if (rels[i].getAttribute("Id") !== rId) continue;
      const target = rels[i].getAttribute("Target") ?? "";
      if (rels[i].getAttribute("TargetMode") === "External") return null;
      return target.startsWith("/") ? target.slice(1) : `word/${target}`;
    }
    return null;
  }

  async partDocument(path: string): Promise<XmlDocument | null> {
    const xml = await this.zip.file(path)?.async("string");
    return xml ? parseXml(xml) : null;
  }

  /** Re-zips with only word/document.xml replaced; every other entry is copied unchanged. */
  async saveWithDocument(): Promise<Uint8Array> {
    this.zip.file(DOCUMENT_PART, serializeXml(this.document));
    return this.zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  }
}

export { R_NS };
