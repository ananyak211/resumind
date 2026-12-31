"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

const EASE = [0.22, 1, 0.36, 1] as const;
const STEP_MS = 2200;

export const HOW_IT_WORKS = [
  { step: "1", title: "Drop in your resume", body: "DOCX is best, PDF works too. The original file stays untouched." },
  { step: "2", title: "Paste the job", body: "Resumind pulls the real requirements and marks each one Met, Partial, or Missing." },
  { step: "3", title: "Approve only what is true", body: "Every suggestion cites a line already in your resume. Nothing is applied until you say so." },
  { step: "4", title: "Download the same file, tailored", body: "DOCX exports edit text in the original document. Fonts, styles, and margins stay as they were." },
] as const;

/** How it works: four steps, with a moving resume card that walks the sequence. */
export function HowItWorks() {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const current = HOW_IT_WORKS[active];

  useEffect(() => {
    if (reduced || paused) return;
    const id = window.setInterval(() => {
      setActive((value) => (value + 1) % HOW_IT_WORKS.length);
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [paused, reduced]);

  return (
    <section id="how-it-works" className="mx-auto max-w-5xl scroll-mt-24 px-4">
      <h2 className="font-display mb-3 text-center text-3xl sm:text-4xl">How it works</h2>
      <p className="font-italic mx-auto mb-8 max-w-2xl text-center text-lg text-muted-foreground">
        From the resume you already have to a tailored copy you can defend in an interview.
      </p>

      <div className="relative mb-8 h-16" aria-hidden="true">
        <div className="absolute top-1/2 right-6 left-6 h-1 -translate-y-1/2 rounded-full bg-border" />
        <motion.div
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-primary"
          animate={{ width: `${((active + 1) / HOW_IT_WORKS.length) * 100}%` }}
          transition={{ duration: reduced ? 0.15 : 0.55, ease: EASE }}
          style={{ left: 0 }}
        />
        <motion.div
          className="absolute top-1/2 z-10 w-[108px] -translate-y-1/2 rounded-lg border border-border bg-white px-2 py-1.5 shadow-md"
          animate={{
            left: `${(active / (HOW_IT_WORKS.length - 1)) * 100}%`,
            x: active === 0 ? 0 : active === HOW_IT_WORKS.length - 1 ? "-100%" : "-50%",
          }}
          transition={{ duration: reduced ? 0.15 : 0.6, ease: EASE }}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">Resume</p>
          <p className="text-[11px] font-medium">Priya Shah</p>
        </motion.div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(16rem,0.8fr)]">
        <div className="min-h-[220px] rounded-[10px] bg-[#0B1F3A] px-6 py-8 text-white sm:px-10 sm:py-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.step}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: reduced ? 0.15 : 0.35, ease: EASE }}
              className="grid grid-cols-1 gap-6 sm:grid-cols-[auto_1fr] sm:gap-10"
            >
              <p className="font-display text-5xl text-[#7dd3fc] sm:text-7xl">0{current.step}</p>
              <div>
                <h3 className="font-display text-3xl sm:text-4xl">{current.title}</h3>
                <p className="font-italic mt-4 max-w-xl text-lg text-white/80">{current.body}</p>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        <ol className="flex flex-col">
          {HOW_IT_WORKS.map((item, index) => {
            const selected = index === active;
            return (
              <li key={item.step} className="border-b border-border first:border-t">
                <button
                  type="button"
                  onClick={() => {
                    setPaused(true);
                    setActive(index);
                  }}
                  aria-current={selected ? "step" : undefined}
                  className={`flex w-full items-baseline gap-4 py-4 text-left transition-colors ${
                    selected ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span className={`font-display text-sm ${selected ? "text-primary" : ""}`}>0{item.step}</span>
                  <span className="font-display text-lg">{item.title}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
