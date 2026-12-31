/** PRD 3.1 "Product preview": a static mock of the tailoring workspace - requirement list,
 * a suggestion diff card, resume preview. PRD explicitly allows a static image for v1; this is
 * a static markup mock instead of a binary asset, so it needs no image file and stays in sync
 * with the real design tokens automatically. */
export function ProductPreview() {
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-3 rounded-xl border border-border bg-card p-4 shadow-sm sm:grid-cols-5">
      <div className="flex flex-col gap-2 sm:col-span-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Requirements</p>
        <div className="flex items-center justify-between rounded-md border border-border p-2 text-xs">
          <span>A/B testing experience</span>
          <span className="rounded-full bg-success/10 px-2 py-0.5 font-medium text-success">Met</span>
        </div>
        <div className="flex items-center justify-between rounded-md border border-border p-2 text-xs">
          <span>Stakeholder management</span>
          <span className="rounded-full bg-warning/5 px-2 py-0.5 font-medium text-warning">Partial</span>
        </div>
        <div className="flex items-center justify-between rounded-md border border-border p-2 text-xs">
          <span>SQL</span>
          <span className="rounded-full bg-danger/10 px-2 py-0.5 font-medium text-danger">Missing</span>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:col-span-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Suggestion</p>
        <div className="rounded-md border border-border p-3 text-xs leading-relaxed">
          Ran 14 <span className="rounded-sm bg-diff-remove line-through">A/B tests</span>
          <span className="rounded-sm bg-diff-insert"> A/B experiments</span> on checkout; the winning flow cut drop-off by 9%.
        </div>
        <p className="text-[11px] text-muted-foreground">Matches your resume · cites 2 facts</p>
      </div>
    </div>
  );
}
