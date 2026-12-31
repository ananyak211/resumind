import { fontFaceCss, substituteFamily } from "@/lib/doc/fonts";
import { DocxPackage, onOff, parseXml, R_NS, wAttr, wChild, wChildren, type StyleDef, type XmlElement } from "@/lib/doc/ooxml";

const A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const WP_NS = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const EMU_PER_PT = 12700;

/** Chromium's `line-height: normal` for each substitute font, as a multiple of font size -
 * Word's "single" spacing is the font's own line height, so multiples scale from this. */
const NORMAL_LINE_HEIGHT: Record<string, number> = {
  Carlito: 1.22,
  Caladea: 1.15,
  Arimo: 1.15,
  Tinos: 1.15,
  Cousine: 1.13,
  Gelasio: 1.27,
};
const DEFAULT_LINE_HEIGHT = 1.2;
const SERIF_HINTS = ["georgia", "times", "garamond", "cambria", "serif", "book", "palatino", "baskerville", "minion"];

interface RunProps {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  caps?: boolean;
  smallCaps?: boolean;
  color?: string;
  sizePt?: number;
  font?: string;
  vertAlign?: string;
}

interface ParaProps {
  jc?: string;
  before?: number; // twips
  after?: number;
  line?: number;
  lineRule?: string;
  left?: number;
  right?: number;
  firstLine?: number;
  hanging?: number;
  numId?: string;
  ilvl?: number;
  contextual?: boolean;
  keepNext?: boolean;
  pageBreakBefore?: boolean;
  borderBottom?: string;
}

interface NumLevel {
  fmt: string;
  text: string;
  start: number;
  left?: number;
  hanging?: number;
  font?: string;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function twipsToPt(twips: number): number {
  return twips / 20;
}

function num(value: string | null): number | undefined {
  if (value === null) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/** Symbol-font bullet glyphs (Private Use Area) mapped to what they look like. */
function bulletGlyph(text: string, font?: string): string {
  const cp = text.codePointAt(0) ?? 0;
  if (cp === 0xf0b7 || cp === 0xf0a7 || cp === 0x2022) return "•";
  if (cp === 0xf0a8 || cp === 0xf06e || text === "§") return "▪";
  if (text === "o" && font && /courier/i.test(font)) return "◦";
  if (cp === 0xf0d8 || cp === 0xf0fc) return "➢";
  if (cp >= 0xf000 && cp <= 0xf0ff) return "•";
  return text || "•";
}

function toRoman(n: number): string {
  const map: [number, string][] = [
    [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
  ];
  let out = "";
  for (const [value, sym] of map) {
    while (n >= value) {
      out += sym;
      n -= value;
    }
  }
  return out;
}

function formatNumber(n: number, fmt: string): string {
  switch (fmt) {
    case "lowerLetter":
      return String.fromCharCode(96 + (((n - 1) % 26) + 1));
    case "upperLetter":
      return String.fromCharCode(64 + (((n - 1) % 26) + 1));
    case "lowerRoman":
      return toRoman(n);
    case "upperRoman":
      return toRoman(n).toUpperCase();
    default:
      return String(n);
  }
}

class Renderer {
  private readonly families = new Set<string>();
  private readonly counters = new Map<string, number[]>();
  private readonly numbering = new Map<string, Map<number, NumLevel>>();
  private readonly media = new Map<string, string>();

  constructor(private readonly pkg: DocxPackage) {}

  async load(): Promise<void> {
    const xml = await this.pkg.zip.file("word/numbering.xml")?.async("string");
    if (xml) {
      const root = parseXml(xml).documentElement;
      const abstracts = new Map<string, Map<number, NumLevel>>();
      for (const abs of wChildren(root, "abstractNum")) {
        const levels = new Map<number, NumLevel>();
        for (const lvl of wChildren(abs, "lvl")) {
          const ind = wChild(wChild(lvl, "pPr"), "ind");
          levels.set(Number(wAttr(lvl, "ilvl") ?? 0), {
            fmt: wAttr(wChild(lvl, "numFmt"), "val") ?? "bullet",
            text: wAttr(wChild(lvl, "lvlText"), "val") ?? "",
            start: Number(wAttr(wChild(lvl, "start"), "val") ?? 1),
            left: num(wAttr(ind, "left") ?? wAttr(ind, "start")),
            hanging: num(wAttr(ind, "hanging")),
            font: wAttr(wChild(wChild(lvl, "rPr"), "rFonts"), "ascii") ?? undefined,
          });
        }
        abstracts.set(wAttr(abs, "abstractNumId") ?? "", levels);
      }
      for (const numEl of wChildren(root, "num")) {
        const levels = abstracts.get(wAttr(wChild(numEl, "abstractNumId"), "val") ?? "");
        if (levels) this.numbering.set(wAttr(numEl, "numId") ?? "", levels);
      }
    }
    // Inline images referenced from the body, embedded as data URIs.
    const blips = this.pkg.document.getElementsByTagNameNS(A_NS, "blip");
    for (let i = 0; i < blips.length; i++) {
      const rId = blips[i].getAttributeNS(R_NS, "embed");
      if (!rId || this.media.has(rId)) continue;
      const target = this.pkg.relTarget(rId);
      const file = target ? this.pkg.zip.file(target) : null;
      if (!file || !target) continue;
      const ext = target.split(".").pop()?.toLowerCase() ?? "png";
      const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "gif" ? "image/gif" : ext === "svg" ? "image/svg+xml" : "image/png";
      this.media.set(rId, `data:${mime};base64,${await file.async("base64")}`);
    }
  }

  // --- property resolution ------------------------------------------------------------

  private readRunProps(rPr: XmlElement | null, into: RunProps): void {
    if (!rPr) return;
    const flag = (name: string) => onOff(wChild(rPr, name));
    const b = flag("b");
    if (b !== null) into.bold = b;
    const i = flag("i");
    if (i !== null) into.italic = i;
    const caps = flag("caps");
    if (caps !== null) into.caps = caps;
    const smallCaps = flag("smallCaps");
    if (smallCaps !== null) into.smallCaps = smallCaps;
    const strike = flag("strike");
    if (strike !== null) into.strike = strike;
    const u = wChild(rPr, "u");
    if (u) into.underline = (wAttr(u, "val") ?? "single") !== "none";
    const color = wAttr(wChild(rPr, "color"), "val");
    if (color) into.color = color === "auto" ? undefined : `#${color}`;
    const sz = num(wAttr(wChild(rPr, "sz"), "val"));
    if (sz !== undefined) into.sizePt = sz / 2;
    const fonts = wChild(rPr, "rFonts");
    if (fonts) {
      const theme = wAttr(fonts, "asciiTheme");
      const font = wAttr(fonts, "ascii") ?? (theme ? (theme.startsWith("major") ? this.pkg.theme.major : this.pkg.theme.minor) : null);
      if (font) into.font = font;
    }
    const vert = wAttr(wChild(rPr, "vertAlign"), "val");
    if (vert) into.vertAlign = vert;
  }

  private styleChainRoot(style: StyleDef | null): StyleDef[] {
    return this.pkg.styles.chain(style).reverse();
  }

  private paragraphStyle(p: XmlElement): StyleDef | null {
    return this.pkg.styles.paragraphStyle(p);
  }

  paragraphRunBase(p: XmlElement): RunProps {
    const props: RunProps = {};
    this.readRunProps(this.pkg.styles.docDefaultRPr, props);
    for (const style of this.styleChainRoot(this.paragraphStyle(p))) this.readRunProps(style.rPr, props);
    return props;
  }

  runProps(r: XmlElement, base: RunProps): RunProps {
    const props: RunProps = { ...base };
    const rPr = wChild(r, "rPr");
    const rStyleId = wAttr(wChild(rPr, "rStyle"), "val");
    if (rStyleId) {
      for (const style of this.styleChainRoot(this.pkg.styles.byId.get(rStyleId) ?? null)) this.readRunProps(style.rPr, props);
    }
    this.readRunProps(rPr, props);
    return props;
  }

  private readParaProps(pPr: XmlElement | null, into: ParaProps): void {
    if (!pPr) return;
    const jc = wAttr(wChild(pPr, "jc"), "val");
    if (jc) into.jc = jc;
    const spacing = wChild(pPr, "spacing");
    if (spacing) {
      into.before = num(wAttr(spacing, "before")) ?? into.before;
      into.after = num(wAttr(spacing, "after")) ?? into.after;
      into.line = num(wAttr(spacing, "line")) ?? into.line;
      into.lineRule = wAttr(spacing, "lineRule") ?? into.lineRule;
    }
    const ind = wChild(pPr, "ind");
    if (ind) {
      into.left = num(wAttr(ind, "left") ?? wAttr(ind, "start")) ?? into.left;
      into.right = num(wAttr(ind, "right") ?? wAttr(ind, "end")) ?? into.right;
      const firstLine = num(wAttr(ind, "firstLine"));
      const hanging = num(wAttr(ind, "hanging"));
      if (firstLine !== undefined) {
        into.firstLine = firstLine;
        into.hanging = undefined;
      }
      if (hanging !== undefined) {
        into.hanging = hanging;
        into.firstLine = undefined;
      }
    }
    const numPr = wChild(pPr, "numPr");
    if (numPr) {
      const numId = wAttr(wChild(numPr, "numId"), "val");
      if (numId !== null) into.numId = numId;
      const ilvl = num(wAttr(wChild(numPr, "ilvl"), "val"));
      if (ilvl !== undefined) into.ilvl = ilvl;
    }
    const contextual = onOff(wChild(pPr, "contextualSpacing"));
    if (contextual !== null) into.contextual = contextual;
    const keepNext = onOff(wChild(pPr, "keepNext"));
    if (keepNext !== null) into.keepNext = keepNext;
    const pbb = onOff(wChild(pPr, "pageBreakBefore"));
    if (pbb !== null) into.pageBreakBefore = pbb;
    const bottom = wChild(wChild(pPr, "pBdr"), "bottom");
    if (bottom && wAttr(bottom, "val") !== "nil" && wAttr(bottom, "val") !== "none") {
      const sz = Number(wAttr(bottom, "sz") ?? 4) / 8;
      const color = wAttr(bottom, "color");
      into.borderBottom = `${sz}pt solid ${color && color !== "auto" ? `#${color}` : "#000"}`;
    }
  }

  paraProps(p: XmlElement): ParaProps {
    const props: ParaProps = {};
    this.readParaProps(this.pkg.styles.docDefaultPPr, props);
    for (const style of this.styleChainRoot(this.paragraphStyle(p))) this.readParaProps(style.pPr, props);
    this.readParaProps(wChild(p, "pPr"), props);
    return props;
  }

  // --- rendering ----------------------------------------------------------------------

  private cssFamily(font?: string): string {
    const substitute = substituteFamily(font);
    if (substitute) {
      this.families.add(substitute);
      return `'${substitute}'`;
    }
    const generic = font && SERIF_HINTS.some((hint) => font.toLowerCase().includes(hint)) ? "serif" : "sans-serif";
    if (!font) {
      this.families.add("Carlito");
      return `'Carlito', ${generic}`;
    }
    return `'${font.replace(/['"<>;]/g, "")}', ${generic}`;
  }

  private lineHeightRatio(font?: string): number {
    const substitute = substituteFamily(font);
    return (substitute && NORMAL_LINE_HEIGHT[substitute]) || DEFAULT_LINE_HEIGHT;
  }

  private runStyle(props: RunProps, base: RunProps): string {
    const css: string[] = [];
    if (props.font !== base.font) css.push(`font-family:${this.cssFamily(props.font)}`);
    if (props.sizePt !== base.sizePt && props.sizePt) css.push(`font-size:${props.sizePt}pt`);
    if (!!props.bold !== !!base.bold) css.push(`font-weight:${props.bold ? 700 : 400}`);
    if (!!props.italic !== !!base.italic) css.push(`font-style:${props.italic ? "italic" : "normal"}`);
    const decorations = [props.underline && "underline", props.strike && "line-through"].filter(Boolean);
    if (decorations.length) css.push(`text-decoration:${decorations.join(" ")}`);
    if (props.color !== base.color) css.push(`color:${props.color ?? "#000"}`);
    if (props.caps) css.push("text-transform:uppercase");
    if (props.smallCaps) css.push("font-variant:small-caps");
    if (props.vertAlign === "superscript") css.push("vertical-align:super;font-size:smaller");
    if (props.vertAlign === "subscript") css.push("vertical-align:sub;font-size:smaller");
    return css.join(";");
  }

  private renderRunContent(r: XmlElement): { html: string; pageBreak: boolean } {
    let html = "";
    let pageBreak = false;
    for (const child of wChildren(r)) {
      switch (child.localName) {
        case "t":
          html += escapeHtml(child.textContent ?? "");
          break;
        case "tab":
        case "ptab":
          html += "\t";
          break;
        case "br": {
          const type = wAttr(child, "type");
          if (type === "page" || type === "column") pageBreak = true;
          else html += "<br>";
          break;
        }
        case "cr":
          html += "<br>";
          break;
        case "noBreakHyphen":
          html += "&#8209;";
          break;
        case "softHyphen":
          html += "&shy;";
          break;
        case "sym": {
          const char = wAttr(child, "char");
          if (char) html += escapeHtml(bulletGlyph(String.fromCodePoint(parseInt(char, 16))));
          break;
        }
        case "drawing":
          html += this.renderDrawing(child);
          break;
      }
    }
    return { html, pageBreak };
  }

  private renderDrawing(drawing: XmlElement): string {
    const inline = drawing.getElementsByTagNameNS(WP_NS, "inline")[0] ?? drawing.getElementsByTagNameNS(WP_NS, "anchor")[0];
    if (!inline) return "";
    const extent = inline.getElementsByTagNameNS(WP_NS, "extent")[0];
    const blip = inline.getElementsByTagNameNS(A_NS, "blip")[0];
    const src = blip ? this.media.get(blip.getAttributeNS(R_NS, "embed") ?? "") : undefined;
    if (!src || !extent) return "";
    const w = Number(extent.getAttribute("cx")) / EMU_PER_PT;
    const h = Number(extent.getAttribute("cy")) / EMU_PER_PT;
    return `<img src="${src}" style="width:${w}pt;height:${h}pt;vertical-align:bottom" alt="">`;
  }

  private renderRuns(container: XmlElement, base: RunProps): { html: string; pageBreak: boolean } {
    let html = "";
    let pageBreak = false;
    for (const child of wChildren(container)) {
      if (child.localName === "r") {
        const props = this.runProps(child, base);
        const content = this.renderRunContent(child);
        pageBreak ||= content.pageBreak;
        if (!content.html) continue;
        const style = this.runStyle(props, base);
        html += style ? `<span style="${style}">${content.html}</span>` : content.html;
      } else if (["hyperlink", "smartTag", "ins", "fldSimple", "customXml"].includes(child.localName ?? "")) {
        const inner = this.renderRuns(child, base);
        html += inner.html;
        pageBreak ||= inner.pageBreak;
      } else if (child.localName === "sdt") {
        const inner = this.renderRuns(wChild(child, "sdtContent") ?? child, base);
        html += inner.html;
        pageBreak ||= inner.pageBreak;
      }
    }
    return { html, pageBreak };
  }

  private numberingMarker(props: ParaProps): { marker: string; level: NumLevel } | null {
    if (!props.numId || props.numId === "0") return null;
    const levels = this.numbering.get(props.numId);
    const ilvl = props.ilvl ?? 0;
    const level = levels?.get(ilvl);
    if (!level || level.fmt === "none") return null;
    if (level.fmt === "bullet") return { marker: bulletGlyph(level.text, level.font), level };

    const counts = this.counters.get(props.numId) ?? [];
    counts[ilvl] = (counts[ilvl] ?? level.start - 1) + 1;
    counts.length = ilvl + 1;
    this.counters.set(props.numId, counts);
    const marker = level.text.replace(/%(\d)/g, (_, d: string) => {
      const lvlIndex = Number(d) - 1;
      const lvl = levels?.get(lvlIndex);
      return formatNumber(counts[lvlIndex] ?? lvl?.start ?? 1, lvl?.fmt ?? "decimal");
    });
    return { marker, level };
  }

  renderParagraph(p: XmlElement, prev: { styleId: string | null; contextual: boolean } | null, nextStyleId: string | null): string {
    const props = this.paraProps(p);
    const base = this.paragraphRunBase(p);
    const styleId = this.paragraphStyle(p)?.id ?? null;
    const numbering = this.numberingMarker(props);

    const left = props.left ?? numbering?.level.left ?? 0;
    const hanging = props.hanging ?? (props.firstLine === undefined ? numbering?.level.hanging : undefined) ?? 0;
    const firstLine = props.firstLine ?? 0;

    let before = props.before ?? 0;
    let after = props.after ?? 0;
    if (props.contextual && prev?.styleId === styleId) before = 0;
    if (props.contextual && nextStyleId === styleId) after = 0;

    const sizePt = base.sizePt ?? 10;
    const multiple = props.lineRule === "auto" || !props.lineRule ? (props.line ?? 240) / 240 : null;
    const lineHeight = multiple !== null ? `${(multiple * this.lineHeightRatio(base.font)).toFixed(3)}` : `${twipsToPt(props.line ?? 240)}pt`;

    const css = [
      `font-family:${this.cssFamily(base.font)}`,
      `font-size:${sizePt}pt`,
      `line-height:${lineHeight}`,
      `margin-top:${twipsToPt(before)}pt`,
      `margin-bottom:${twipsToPt(after)}pt`,
    ];
    if (base.bold) css.push("font-weight:700");
    if (base.italic) css.push("font-style:italic");
    if (base.color) css.push(`color:${base.color}`);
    if (base.caps) css.push("text-transform:uppercase");
    if (left) css.push(`margin-left:${twipsToPt(left)}pt`);
    if (props.right) css.push(`margin-right:${twipsToPt(props.right)}pt`);
    if (hanging) css.push(`text-indent:${-twipsToPt(hanging)}pt`);
    else if (firstLine) css.push(`text-indent:${twipsToPt(firstLine)}pt`);
    const align = { center: "center", right: "right", end: "right", both: "justify", distribute: "justify" }[props.jc ?? ""];
    if (align) css.push(`text-align:${align}`);
    if (props.keepNext) css.push("break-after:avoid");
    if (props.pageBreakBefore) css.push("break-before:page");
    if (props.borderBottom) css.push(`border-bottom:${props.borderBottom}`);

    const runs = this.renderRuns(p, base);
    if (runs.pageBreak) css.push("break-after:page");

    let markerHtml = "";
    if (numbering) {
      const width = hanging ? `${twipsToPt(hanging)}pt` : "18pt";
      markerHtml = `<span style="display:inline-block;min-width:${width};text-indent:0">${escapeHtml(numbering.marker)}</span>`;
    }
    const content = runs.html || markerHtml ? `${markerHtml}${runs.html}` : "<br>";
    return `<p style="${css.join(";")}">${content || "<br>"}</p>`;
  }

  private renderTable(tbl: XmlElement): string {
    const borders = wChild(wChild(tbl, "tblPr"), "tblBorders");
    const hasBorders = !!borders && wChildren(borders).some((b) => !["nil", "none"].includes(wAttr(b, "val") ?? "nil"));
    const cellBorder = hasBorders ? "border:0.5pt solid #000;" : "";
    let html = `<table style="border-collapse:collapse;table-layout:auto">`;
    for (const tr of wChildren(tbl, "tr")) {
      html += "<tr>";
      for (const tc of wChildren(tr, "tc")) {
        const tcPr = wChild(tc, "tcPr");
        const width = num(wAttr(wChild(tcPr, "tcW"), "w"));
        const span = num(wAttr(wChild(tcPr, "gridSpan"), "val"));
        const widthCss = width && wAttr(wChild(tcPr, "tcW"), "type") === "dxa" ? `width:${twipsToPt(width)}pt;` : "";
        html += `<td${span ? ` colspan="${span}"` : ""} style="${cellBorder}${widthCss}vertical-align:top;padding:0 5.4pt">${this.renderBlocks(tc)}</td>`;
      }
      html += "</tr>";
    }
    return `${html}</table>`;
  }

  renderBlocks(container: XmlElement): string {
    const blocks: XmlElement[] = [];
    for (const child of wChildren(container)) {
      if (child.localName === "sdt") blocks.push(...wChildren(wChild(child, "sdtContent") ?? child).filter((c) => c.localName === "p" || c.localName === "tbl"));
      else if (child.localName === "p" || child.localName === "tbl") blocks.push(child);
    }
    let html = "";
    let prev: { styleId: string | null; contextual: boolean } | null = null;
    blocks.forEach((block, index) => {
      if (block.localName === "tbl") {
        html += this.renderTable(block);
        prev = null;
        return;
      }
      const next = blocks[index + 1];
      const nextStyleId = next?.localName === "p" ? (this.paragraphStyle(next)?.id ?? null) : null;
      html += this.renderParagraph(block, prev, nextStyleId);
      prev = { styleId: this.paragraphStyle(block)?.id ?? null, contextual: !!this.paraProps(block).contextual };
    });
    return html;
  }

  document(): string {
    const { pageWidthTwips, pageHeightTwips, marginTwips } = this.pkg.firstSectionGeometry();
    const body = this.renderBlocks(this.pkg.body);
    const inch = (twips: number) => `${(twips / 1440).toFixed(4)}in`;
    return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFaceCss(this.families)}
@page{size:${inch(pageWidthTwips)} ${inch(pageHeightTwips)};margin:${inch(marginTwips.top)} ${inch(marginTwips.right)} ${inch(marginTwips.bottom)} ${inch(marginTwips.left)}}
html,body{margin:0;padding:0;background:#fff;color:#000}
body{-webkit-print-color-adjust:exact;print-color-adjust:exact;font-kerning:normal}
p{margin:0;white-space:pre-wrap;tab-size:36pt;overflow-wrap:break-word;orphans:2;widows:2}
table{margin:0}
</style></head><body>${body}</body></html>`;
  }
}

/** DOCX -> self-contained print HTML (page size, margins, fonts, spacing, lists, tables). */
export async function docxToHtml(bytes: Uint8Array): Promise<string> {
  const pkg = await DocxPackage.open(bytes);
  const renderer = new Renderer(pkg);
  await renderer.load();
  return renderer.document();
}
