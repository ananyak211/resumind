import type { Metadata } from "next";
import Link from "next/link";

import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site-metadata";

import { Faq } from "@/components/landing/Faq";
import { FeatureGrid } from "@/components/landing/FeatureGrid";
import { LandingHeader } from "@/components/landing/Header";
import { LandingHero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { MarketingFooter } from "@/components/marketing/Footer";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
};

const PROBLEMS = [
  {
    index: "01",
    title: "The same resume, sent everywhere",
    body: "A file written for no job in particular reads as generic to the filter and to the person who opens it.",
  },
  {
    index: "02",
    title: "Rewrites that add claims",
    body: "Most AI tools invent numbers, titles, and skills. That falls apart the moment someone asks about them.",
  },
  {
    index: "03",
    title: "No record of what you sent",
    body: "After a few applications, the versions blur together and nobody remembers which resume went where.",
  },
];

const TRUST = [
  {
    index: "01",
    title: "Every rewrite cites a line you already wrote",
    body: "A suggestion points back to the master resume, so you can see exactly where it came from.",
  },
  {
    index: "02",
    title: "The original file is never overwritten",
    body: "Tailored copies are separate records. You approve every change before anything is exported.",
  },
  {
    index: "03",
    title: "Contact details never go to the model",
    body: "Your data stays private and is never used to train a model.",
    privacy: true,
  },
] as const;

export default function LandingPage() {
  return (
    <MarketingShell>
      <LandingHeader />
      <main id="main" className="flex flex-col gap-24 pb-24">
        <LandingHero />

        <section className="mx-auto w-full max-w-5xl px-4">
          <p className="font-italic mb-2 text-lg text-muted-foreground">Why the usual approach fails</p>
          {PROBLEMS.map((problem, index) => (
            <article
              key={problem.title}
              className={`grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 py-8 sm:grid-cols-[7rem_1fr] sm:gap-x-10 ${
                index === 0 ? "border-t border-border" : ""
              } border-b border-border`}
            >
              <p className="font-display text-3xl text-primary sm:text-5xl">{problem.index}</p>
              <div>
                <h2 className="font-display text-2xl sm:text-4xl">{problem.title}</h2>
                <p className="font-italic mt-3 max-w-2xl text-lg text-muted-foreground">{problem.body}</p>
              </div>
            </article>
          ))}
        </section>

        <HowItWorks />

        <section id="features" className="mx-auto max-w-5xl scroll-mt-24 px-4">
          <h2 className="font-display mb-3 text-center text-3xl sm:text-4xl">The search, tied to one resume</h2>
          <p className="font-italic mx-auto mb-8 max-w-2xl text-center text-lg text-muted-foreground">
            Tailoring is the core. Analysis, versions, and everything after stay attached to the same facts.
          </p>
          <FeatureGrid />
        </section>

        <section className="mx-auto w-full max-w-5xl px-4">
          <p className="font-italic mb-2 text-lg text-muted-foreground">What stays true</p>
          {TRUST.map((item, index) => (
            <article
              key={item.title}
              className={`grid grid-cols-1 gap-3 py-8 sm:grid-cols-[7rem_1fr] sm:gap-10 ${
                index === 0 ? "border-t border-border" : ""
              } border-b border-border`}
            >
              <p className="font-display text-3xl text-primary sm:text-5xl">{item.index}</p>
              <div>
                <h2 className="font-display text-2xl sm:text-4xl">{item.title}</h2>
                <p className="font-italic mt-3 max-w-2xl text-lg text-muted-foreground">
                  {item.body}
                  {"privacy" in item && item.privacy ? (
                    <>
                      {" "}
                      <Link href="/privacy" className="underline underline-offset-4">
                        Read our privacy policy
                      </Link>
                      .
                    </>
                  ) : null}
                </p>
              </div>
            </article>
          ))}
        </section>

        <section id="pricing" className="mx-auto max-w-3xl scroll-mt-24 px-4 text-center">
          <h2 className="font-display text-3xl sm:text-4xl">Pricing</h2>
          <p className="font-italic mt-3 text-lg text-muted-foreground">Free during beta. No card required to tailor your first resume.</p>
        </section>

        <section id="faq" className="scroll-mt-24 px-4">
          <h2 className="font-display mb-8 text-center text-3xl sm:text-4xl">Questions before you start</h2>
          <Faq />
        </section>

        <section className="mx-auto flex max-w-2xl flex-col items-center gap-4 px-4 text-center">
          <h2 className="font-display text-3xl sm:text-4xl">Stop sending the same resume everywhere</h2>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link href="/signup">Tailor my resume free</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/demo">Try with a sample resume</Link>
            </Button>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </MarketingShell>
  );
}
