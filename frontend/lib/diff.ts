/** Word-level diff for showing original/suggested text side by side with changes highlighted. */

export interface DiffToken {
  text: string;
  changed: boolean;
}

/** Splits on whitespace while keeping the whitespace itself as its own token. */
function tokenize(text: string): string[] {
  return text.split(/(\s+)/).filter((token) => token.length > 0);
}

/**
 * Longest-common-subsequence word diff. Tokens shared by both sides (in order) are
 * `changed: false`; everything else is `changed: true`. Whitespace-only tokens are never
 * marked changed, since highlighting a space is invisible and only adds noise.
 */
export function diffWords(original: string, suggested: string): { left: DiffToken[]; right: DiffToken[] } {
  const a = tokenize(original);
  const b = tokenize(suggested);
  const n = a.length;
  const m = b.length;

  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const left: DiffToken[] = [];
  const right: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      left.push({ text: a[i], changed: false });
      right.push({ text: b[j], changed: false });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      left.push({ text: a[i], changed: true });
      i++;
    } else {
      right.push({ text: b[j], changed: true });
      j++;
    }
  }
  while (i < n) {
    left.push({ text: a[i], changed: true });
    i++;
  }
  while (j < m) {
    right.push({ text: b[j], changed: true });
    j++;
  }

  const isWhitespace = (t: DiffToken) => t.changed && /^\s+$/.test(t.text);
  return {
    left: left.map((t) => (isWhitespace(t) ? { ...t, changed: false } : t)),
    right: right.map((t) => (isWhitespace(t) ? { ...t, changed: false } : t)),
  };
}
