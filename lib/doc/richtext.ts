export interface InlineRun {
  text: string;
  bold: boolean;
  italic: boolean;
}

const BOLD_TAGS = new Set(["strong", "b"]);
const ITALIC_TAGS = new Set(["em", "i"]);
const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code = body[1].toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

/** The cover-letter editor's inline HTML: <strong>/<b> and <em>/<i> around plain text. One run
 * per contiguous text span; every other tag is ignored but its text is kept. */
export function parseInlineRuns(html: string): InlineRun[] {
  const runs: InlineRun[] = [];
  let bold = 0;
  let italic = 0;
  const tagRe = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*>/g;
  let last = 0;
  const pushText = (raw: string) => {
    if (raw) runs.push({ text: decodeEntities(raw), bold: bold > 0, italic: italic > 0 });
  };
  for (let match = tagRe.exec(html); match; match = tagRe.exec(html)) {
    pushText(html.slice(last, match.index));
    last = match.index + match[0].length;
    const name = match[1]?.toLowerCase();
    if (!name) continue;
    const closing = match[0][1] === "/";
    if (BOLD_TAGS.has(name)) bold = closing ? Math.max(0, bold - 1) : bold + 1;
    else if (ITALIC_TAGS.has(name)) italic = closing ? Math.max(0, italic - 1) : italic + 1;
  }
  pushText(html.slice(last));
  return runs;
}
