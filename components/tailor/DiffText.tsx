import { wordDiff } from "@/lib/diff/word-diff";

interface Props {
  original: string;
  proposed: string;
}

/** M4-11's "word-level diff", using §3.6's diff colour tokens (insert: green highlight,
 * delete: red strikethrough). */
export function DiffText({ original, proposed }: Props) {
  const ops = wordDiff(original, proposed);
  return (
    <p className="text-sm leading-relaxed">
      {ops.map((op, i) => {
        if (op.type === "equal") return <span key={i}>{op.text}</span>;
        if (op.type === "insert") {
          return (
            <span key={i} className="rounded-sm bg-diff-insert">
              {op.text}
            </span>
          );
        }
        return (
          <span key={i} className="rounded-sm bg-diff-remove line-through">
            {op.text}
          </span>
        );
      })}
    </p>
  );
}
