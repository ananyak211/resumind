import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, Briefcase, FileText, Layers, MessageCircle, Sparkles, Target, Timer, TrendingUp } from "lucide-react";

import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site-metadata";

import { Faq } from "@/components/landing/Faq";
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

const FEATURES = [
  {
    icon: Target,
    title: "Tailor for one job",
    id: "personalization",
    body: "Rewrite only the lines that matter for this role, and show the source sentence on every suggestion.",
    span: "sm:col-span-3 sm:row-span-2",
    lead: true,
  },
  {
    icon: BarChart3,
    title: "Score the resume",
    id: "analysis",
    body: "A quality score out of 100, with issues you can fix in the file.",
    span: "sm:col-span-3",
    lead: false,
  },
  {
    icon: MessageCircle,
    title: "Ask for an edit",
    id: "assistant",
    body: "Request a change in plain language. The same truth rules still apply.",
    span: "sm:col-span-3",
    lead: false,
  },
  {
    icon: FileText,
    title: "Write the letter",
    id: "cover-letters",
    body: "A cover letter built from the tailored resume, using facts already in the file.",
    span: "sm:col-span-2",
    lead: false,
  },
  {
    icon: Layers,
    title: "Keep every version",
    id: "version-library",
    body: "Master and tailored copies stay separate, with a diff for what changed.",
    span: "sm:col-span-2",
    lead: false,
  },
  {
    icon: Briefcase,
    title: "Find matching roles",
    id: "job-recommendations",
    body: "Open jobs ranked by how well your master resume covers the requirements.",
    span: "sm:col-span-2",
    lead: false,
  },
  {
    icon: TrendingUp,
    title: "Track what you sent",
    id: "tracker",
    body: "Each application stays linked to the resume version that went out.",
    span: "sm:col-span-2",
    lead: false,
  },
  {
    icon: Sparkles,
    title: "Prep from your work",
    id: "interview-prep",
    body: "Likely questions and talking points drawn from facts already on the resume.",
    span: "sm:col-span-2",
    lead: false,
  },
  {
    icon: Timer,
    title: "See what gets replies",
    id: "insights",
    body: "Which roles, versions, and coverage levels are actually getting responses.",
    span: "sm:col-span-2",
    lead: false,
  },
] as const;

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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
            {FEATURES.map((feature) => (
              <a
                key={feature.id}
                id={feature.id}
                href={`#${feature.id}`}
                className={`flex scroll-mt-24 flex-col justify-between gap-6 rounded-[10px] p-6 transition-colors ${feature.span} ${
                  feature.lead
                    ? "min-h-[240px] bg-[#0B1F3A] text-white hover:bg-[#132a4d] sm:min-h-[320px]"
                    : "border border-border bg-white hover:border-primary/40"
                }`}
              >
                <feature.icon className={`size-5 ${feature.lead ? "text-[#7dd3fc]" : "text-primary"}`} aria-hidden="true" />
                <div>
                  <h3 className={`font-display ${feature.lead ? "text-3xl sm:text-4xl" : "text-xl"}`}>{feature.title}</h3>
                  <p className={`mt-2 text-sm leading-relaxed ${feature.lead ? "max-w-md text-white/80" : "text-muted-foreground"}`}>
                    {feature.body}
                  </p>
                </div>
              </a>
            ))}
          </div>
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
