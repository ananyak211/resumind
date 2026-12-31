"use client";

import { motion, useReducedMotion } from "framer-motion";

/** PRD 3.1 "Product preview": a mock of the tailoring workspace. Rendered on a light
 * paper surface so Met / Partial / Missing and diffs stay readable on the dark marketing canvas. */
export function ProductPreview() {
  const reduced = useReducedMotion();

  return (
    <motion.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0.15 : 0.55, delay: reduced ? 0 : 0.12, ease: [0.22, 1, 0.36, 1] }}
      className="paper mx-auto grid max-w-5xl grid-cols-1 gap-4 rounded-2xl border border-white/10 p-4 shadow-[0_24px_80px_rgba(0,0,0,0.45)] sm:grid-cols-5 sm:p-5"
    >
      <div className="flex flex-col gap-2 sm:col-span-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Requirements</p>
        <div className="flex items-center justify-between rounded-lg border border-border bg-white p-2.5 text-xs">
          <span>A/B testing experience</span>
          <span className="rounded-full bg-success/10 px-2 py-0.5 font-medium text-success">Met</span>
        </div>
        <div className="flex items-center justify-between rounded-lg border border-border bg-white p-2.5 text-xs">
          <span>Stakeholder management</span>
          <span className="rounded-full bg-warning/10 px-2 py-0.5 font-medium text-warning">Partial</span>
        </div>
        <div className="flex items-center justify-between rounded-lg border border-border bg-white p-2.5 text-xs">
          <span>SQL</span>
          <span className="rounded-full bg-danger/10 px-2 py-0.5 font-medium text-danger">Missing</span>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:col-span-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Suggestion</p>
        <div className="rounded-lg border border-border bg-white p-3 text-xs leading-relaxed">
          Ran 14 <span className="rounded-sm bg-diff-remove line-through">A/B tests</span>
          <span className="rounded-sm bg-diff-insert"> A/B experiments</span> on checkout; the winning flow cut drop-off by 9%.
        </div>
        <p className="text-[11px] text-muted-foreground">Matches your resume · cites 2 facts</p>
        <div className="mt-1 rounded-lg border border-border bg-[#fafaf9] p-3 text-xs leading-relaxed">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Resume preview</p>
          <p className="font-medium">Priya Shah · Product Analyst</p>
          <p className="mt-1 text-muted-foreground">Ran 14 A/B experiments on checkout; the winning flow cut drop-off by 9%.</p>
        </div>
      </div>
    </motion.div>
  );
}
