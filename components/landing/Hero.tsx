"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";

import { ProductPreview } from "@/components/landing/ProductPreview";
import { Button } from "@/components/ui/button";

const EASE = [0.22, 1, 0.36, 1] as const;

/** PRD 3.1 hero: locked headline and CTAs, with the product mock in the first screen. */
export function LandingHero() {
  const reduced = useReducedMotion();
  const enter = reduced ? { opacity: 0 } : { opacity: 0, y: 18 };

  return (
    <section className="mx-auto flex max-w-6xl flex-col gap-10 px-4 pt-14 sm:pt-20">
      <div className="mx-auto flex max-w-4xl flex-col items-center gap-6 text-center">
        <motion.p
          initial={enter}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0.15 : 0.4, ease: EASE }}
          className="font-italic rounded-full border border-border bg-secondary px-3 py-1 text-sm text-muted-foreground"
        >
          Free during beta
        </motion.p>
        <motion.h1
          initial={enter}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0.15 : 0.5, delay: reduced ? 0 : 0.05, ease: EASE }}
          className="font-display text-[40px] leading-[0.95] tracking-tight sm:text-6xl lg:text-7xl"
        >
          One resume. Tailored for every job. Nothing made up.
        </motion.h1>
        <motion.p
          initial={enter}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0.15 : 0.45, delay: reduced ? 0 : 0.1, ease: EASE }}
          className="font-italic max-w-2xl text-lg text-muted-foreground sm:text-xl"
        >
          Upload your resume once, paste a job description, and review suggestions that keep your original format.
          Every change uses only facts already in the file.
        </motion.p>
        <motion.div
          initial={enter}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0.15 : 0.45, delay: reduced ? 0 : 0.16, ease: EASE }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <motion.div whileTap={reduced ? undefined : { scale: 0.98 }}>
            <Button asChild size="lg">
              <Link href="/signup">Tailor my resume free</Link>
            </Button>
          </motion.div>
          <motion.div whileTap={reduced ? undefined : { scale: 0.98 }}>
            <Button asChild size="lg" variant="outline">
              <Link href="/demo">Try with a sample resume</Link>
            </Button>
          </motion.div>
        </motion.div>
      </div>
      <ProductPreview />
    </section>
  );
}
