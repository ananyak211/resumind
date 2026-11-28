"use client";

import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import { CheckShieldIcon, DocumentIcon } from "@/components/LandingIcons";
import { UploadIcon } from "@/components/UploadIcon";

import styles from "./LandingPage.module.css";

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0 },
};

const STEPS: { title: string; description: string; icon: ReactNode }[] = [
  {
    title: "Upload your resume",
    description: "DOCX or PDF. Your original file is never changed — tailored copies are always separate.",
    icon: <UploadIcon />,
  },
  {
    title: "Paste the job description",
    description: "We read what it actually asks for — only what's written there, nothing guessed.",
    icon: <DocumentIcon />,
  },
  {
    title: "Download the tailored copy",
    description: "Your own words, matched to the job's wording. Checked twice before you ever see it.",
    icon: <CheckShieldIcon />,
  },
];

// Illustrative only - not a real user's resume. Click a term to see the same kind of
// rewording the real tool does: the job's own word, the candidate's own facts unchanged.
const EXAMPLES: { label: string; jd: string; original: string; tailored: string }[] = [
  {
    label: "Release management",
    jd: "a job asking for release management",
    original: "Helped coordinate releases across two teams.",
    tailored: "Coordinated releases across two teams.",
  },
  {
    label: "LOS integration",
    jd: "a lending job asking for LOS integration",
    original: "Defined API integration specs across 5 lender partners for loan onboarding.",
    tailored: "Defined LOS integration specs across 5 lender partners for loan onboarding.",
  },
  {
    label: "Decisioning engine",
    jd: "a job asking for decisioning engine experience",
    original: "Skills: Workflow automation, BRE, SQL.",
    tailored: "Skills: Operational automation, decisioning engine, SQL.",
  },
];

const FAQS: { question: string; answer: string }[] = [
  {
    question: "Will it ever make something up about my experience?",
    answer:
      "No. Every rewrite is checked twice before you see it — once by a rule-based checker, once by a second AI pass — and anything that adds a fact you didn't already state is thrown out, not shown to you.",
  },
  {
    question: "Do I need to create an account?",
    answer:
      "No sign-up, no password. Your browser gets a private session id the first time you use it, and that's what keeps your data yours — no email, no login screen.",
  },
  {
    question: "What happens to my original resume file?",
    answer:
      "It's never changed. Every tailored version is a separate copy, and you can permanently delete everything tied to your session at any time.",
  },
  {
    question: "What file types can I upload?",
    answer: "DOCX, or PDF — a PDF is converted to DOCX automatically so the rest of the process works the same way.",
  },
];

export function LandingPage() {
  const [exampleIndex, setExampleIndex] = useState(0);
  const example = EXAMPLES[exampleIndex];

  return (
    <>
      <header className={styles.nav}>
        <span className={styles.logo}>Resumind</span>
        <nav className={styles.navLinks}>
          <Link href="/library">Resume Library</Link>
          <Link href="/app" className="button button-primary">
            Open the app
          </Link>
        </nav>
      </header>

      <section className={styles.heroPanel}>
        <div className={styles.hero}>
          <motion.p
            initial="hidden"
            animate="visible"
            variants={fadeUp}
            transition={{ duration: 0.4 }}
            className={styles.heroBadges}
          >
            <span className={styles.badge}>No sign-up required</span>
            <span className={styles.badge}>Fact-checked twice, every time</span>
          </motion.p>
          <motion.h1
            initial="hidden"
            animate="visible"
            variants={fadeUp}
            transition={{ duration: 0.5, delay: 0.05 }}
            className={styles.heroTitle}
          >
            Your experience is enough. Your wording isn&apos;t.
          </motion.h1>
          <motion.p
            initial="hidden"
            animate="visible"
            variants={fadeUp}
            transition={{ duration: 0.5, delay: 0.15 }}
            className={styles.heroSubtitle}
          >
            Recruiters and applicant tracking systems scan for the job posting&apos;s own words. Say it differently
            and you can look like a non-match — even with the right experience. We fix the wording. Never the
            facts.
          </motion.p>
          <motion.div
            initial="hidden"
            animate="visible"
            variants={fadeUp}
            transition={{ duration: 0.5, delay: 0.25 }}
            className={styles.heroActions}
          >
            <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.98 }} style={{ display: "inline-block" }}>
              <Link href="/app" className={`button button-primary ${styles.heroCta}`}>
                Try it now — no sign-up
              </Link>
            </motion.div>
            <a href="#how-it-works" className={styles.heroSecondary}>
              See how it works
            </a>
          </motion.div>

          <motion.div
            className={styles.previewCard}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.4 }}
          >
            <div className={styles.previewTop}>
              <span className={styles.previewLabel}>Try an example</span>
              <div className={styles.previewTabs} role="tablist" aria-label="Example job requirement">
                {EXAMPLES.map((item, index) => (
                  <button
                    key={item.label}
                    type="button"
                    role="tab"
                    aria-selected={index === exampleIndex}
                    className={`${styles.previewTab} ${index === exampleIndex ? styles.previewTabActive : ""}`}
                    onClick={() => setExampleIndex(index)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <AnimatePresence mode="wait">
              <motion.div
                key={example.label}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <p className={styles.previewOriginal}>&ldquo;{example.original}&rdquo;</p>
                <p className={styles.previewArrow}>↓ reworded to match {example.jd}</p>
                <p className={styles.previewTailored}>&ldquo;{example.tailored}&rdquo;</p>
              </motion.div>
            </AnimatePresence>
            <p className={styles.previewFootnote}>Same facts, every time. No new scope, title, or outcome added.</p>
          </motion.div>
        </div>
      </section>

      <section id="how-it-works" className={styles.steps} aria-label="How it works">
        {STEPS.map((step, index) => (
          <motion.div
            key={step.title}
            className={styles.step}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.4 }}
            whileHover={{ y: -4 }}
            transition={{ duration: 0.5, delay: index * 0.1 }}
          >
            <div className={styles.stepIcon}>{step.icon}</div>
            <h2 className={styles.stepTitle}>{step.title}</h2>
            <p className={styles.stepDescription}>{step.description}</p>
          </motion.div>
        ))}
      </section>

      <motion.section
        className={styles.principle}
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.6 }}
      >
        <h2>It can reword what&apos;s already there. It can never add to it.</h2>
        <p>
          No rewrite can add a number, tool, employer, title, or outcome you didn&apos;t already write. Every one is
          checked twice — once by a rule-based checker, once by a second, independent AI pass — before you see it.
          Anything that fails either check is thrown out quietly; you just see your original wording instead.
        </p>
      </motion.section>

      <motion.section
        className={styles.faq}
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.6 }}
        aria-label="Frequently asked questions"
      >
        <h2 className={styles.faqHeading}>Before you try it</h2>
        <dl className={styles.faqList}>
          {FAQS.map((item) => (
            <div key={item.question} className={styles.faqItem}>
              <dt className={styles.faqQuestion}>{item.question}</dt>
              <dd className={styles.faqAnswer}>{item.answer}</dd>
            </div>
          ))}
        </dl>
      </motion.section>

      <motion.section
        className={styles.finalCta}
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
      >
        <h2>Ready to see it on your own resume?</h2>
        <Link href="/app" className="button button-primary">
          Upload your resume
        </Link>
      </motion.section>

      <footer className={styles.footer}>
        <span>Resumind</span>
        <Link href="/library">Resume Library</Link>
      </footer>
    </>
  );
}
