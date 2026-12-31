export type DiffOp = { type: "equal" | "insert" | "delete"; text: string };

function splitWords(text: string): string[] {
  return text.match(/\S+|\s+/g) ?? [];
}

/** Word-level diff (PRD M4-11: proposed text shown "with word-level diff"; §3.6's diff colour
 * tokens are for rendering this). A straightforward LCS over whitespace-split tokens - fine at
 * single-bullet length, no external dependency needed. */
export function wordDiff(original: string, proposed: string): DiffOp[] {
  const a = splitWords(original);
  const b = splitWords(proposed);
  const n = a.length;
  const m = b.length;

  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ type: "equal", text: a[i] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      ops.push({ type: "delete", text: a[i] });
      i++;
    } else {
      ops.push({ type: "insert", text: b[j] });
      j++;
    }
  }
  while (i < n) ops.push({ type: "delete", text: a[i++] });
  while (j < m) ops.push({ type: "insert", text: b[j++] });

  return mergeAdjacent(ops);
}

function mergeAdjacent(ops: DiffOp[]): DiffOp[] {
  const merged: DiffOp[] = [];
  for (const op of ops) {
    const last = merged[merged.length - 1];
    if (last && last.type === op.type) last.text += op.text;
    else merged.push({ ...op });
  }
  return merged;
}
