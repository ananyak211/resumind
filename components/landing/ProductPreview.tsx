"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

const EASE = [0.22, 1, 0.36, 1] as const;
const STEP_MS = 2400;

const PHASES = [
  { id: "upload", label: "Upload resume" },
  { id: "match", label: "Match the job" },
  { id: "review", label: "Review suggestion" },
  { id: "download", label: "Download copy" },
] as const;

const REQUIREMENTS = [
  { text: "A/B testing experience", status: "Met", tone: "success" },
  { text: "Stakeholder management", status: "Partial", tone: "warning" },
  { text: "SQL", status: "Missing", tone: "danger" },
] as const;

/** PRD 3.1 "Product preview": a looping mock of the tailoring workspace. */
export function ProductPreview() {
  const reduced = useReducedMotion();
  const [step, setStep] = useState(reduced ? 3 : 0);

  useEffect(() => {
    if (reduced) {
      setStep(3);
      return;
    }
    const id = window.setInterval(() => {
      setStep((current) => (current + 1) % PHASES.length);
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [reduced]);

  return (
    <motion.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0.15 : 0.55, delay: reduced ? 0 : 0.12, ease: EASE }}
      className="paper mx-auto flex max-w-5xl flex-col gap-4 rounded-2xl border border-border p-4 shadow-[0_24px_60px_rgba(21,94,239,0.14)] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">How Resumind works</p>
        <ol className="flex flex-wrap gap-2" aria-label="Tailoring steps">
          {PHASES.map((phase, index) => (
            <li
              key={phase.id}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                index === step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              }`}
            >
              {phase.label}
            </li>
          ))}
        </ol>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-muted/60 p-3 sm:p-4">
        <div className="relative mb-4 h-16">
          <div className="absolute top-1/2 right-2 left-2 h-1 -translate-y-1/2 rounded-full bg-border" />
          <motion.div
            aria-hidden="true"
            className="absolute top-1/2 z-10 w-[132px] -translate-y-1/2 rounded-lg border border-border bg-white p-2 shadow-md"
            animate={{
              left: `${(step / (PHASES.length - 1)) * 100}%`,
              x: step === 0 ? 0 : step === PHASES.length - 1 ? "-100%" : "-50%",
              rotate: reduced ? 0 : step % 2 === 0 ? -3 : 3,
            }}
            transition={{ duration: reduced ? 0.15 : 0.7, ease: EASE }}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">Resume</p>
            <p className="mt-1 text-[11px] font-medium">Priya Shah</p>
            <p className="text-[10px] text-muted-foreground">Product Analyst</p>
          </motion.div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={PHASES[step].id}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -12 }}
            transition={{ duration: reduced ? 0.15 : 0.35, ease: EASE }}
            className="grid min-h-[168px] grid-cols-1 gap-4 sm:grid-cols-5"
          >
            {step === 0 && <UploadPhase />}
            {step === 1 && <MatchPhase reduced={Boolean(reduced)} />}
            {step === 2 && <ReviewPhase />}
            {step === 3 && <DownloadPhase />}
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

function UploadPhase() {
  return (
    <>
      <div className="rounded-lg border border-dashed border-primary/40 bg-white p-4 sm:col-span-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Master resume</p>
        <p className="mt-3 text-sm font-medium">Priya_Shah_Resume.docx</p>
        <p className="mt-1 text-xs text-muted-foreground">Original file stays untouched.</p>
      </div>
      <div className="rounded-lg border border-border bg-white p-4 sm:col-span-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reading your resume…</p>
        <div className="mt-3 space-y-2">
          <div className="h-2 w-4/5 rounded-full bg-secondary" />
          <div className="h-2 w-3/5 rounded-full bg-secondary" />
          <div className="h-2 w-2/3 rounded-full bg-secondary" />
        </div>
      </div>
    </>
  );
}

function MatchPhase({ reduced }: { reduced: boolean }) {
  return (
    <>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Requirements</p>
        {REQUIREMENTS.map((item, index) => (
          <motion.div
            key={item.text}
            initial={reduced ? { opacity: 1 } : { opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: reduced ? 0 : index * 0.12, duration: 0.3, ease: EASE }}
            className="flex items-center justify-between rounded-lg border border-border bg-white p-2.5 text-xs"
          >
            <span>{item.text}</span>
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${
                item.tone === "success"
                  ? "bg-success/10 text-success"
                  : item.tone === "warning"
                    ? "bg-warning/10 text-warning"
                    : "bg-danger/10 text-danger"
              }`}
            >
              {item.status}
            </span>
          </motion.div>
        ))}
      </div>
      <div className="rounded-lg border border-border bg-white p-4 sm:col-span-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Job description</p>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Looking for a product analyst who can run A/B experiments, manage stakeholders, and write SQL.
        </p>
      </div>
    </>
  );
}

function ReviewPhase() {
  return (
    <>
      <div className="flex flex-col gap-2 sm:col-span-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Suggestion</p>
        <div className="rounded-lg border border-border bg-white p-3 text-xs leading-relaxed">
          Ran 14 <span className="rounded-sm bg-diff-remove line-through">A/B tests</span>
          <span className="rounded-sm bg-diff-insert"> A/B experiments</span> on checkout; the winning flow cut drop-off by 9%.
        </div>
        <p className="text-[11px] text-muted-foreground">Matches your resume · cites 2 facts</p>
      </div>
      <div className="rounded-lg border border-border bg-white p-4 sm:col-span-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your approval</p>
        <p className="mt-3 text-xs text-muted-foreground">Nothing is applied until you accept it.</p>
        <div className="mt-3 flex gap-2">
          <span className="rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground">Accept</span>
          <span className="rounded-full border border-border px-3 py-1 text-[11px] font-semibold">Reject</span>
        </div>
      </div>
    </>
  );
}

function DownloadPhase() {
  return (
    <>
      <div className="rounded-lg border border-border bg-white p-4 sm:col-span-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Resume preview</p>
        <p className="mt-3 text-sm font-medium">Priya Shah · Product Analyst</p>
        <p className="mt-1 text-xs text-muted-foreground">Ran 14 A/B experiments on checkout; the winning flow cut drop-off by 9%.</p>
      </div>
      <div className="rounded-lg border border-border bg-white p-4 sm:col-span-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Download</p>
        <p className="mt-3 text-sm font-medium">Priya_Shah_Acme.docx</p>
        <p className="mt-1 text-xs text-muted-foreground">Fonts, styles, and margins stay as they were.</p>
      </div>
    </>
  );
}
