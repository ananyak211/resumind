import Link from "next/link";
import { BarChart3, Briefcase, FileText, Layers, MessageCircle, Sparkles, Target, Timer, TrendingUp } from "lucide-react";

import { Faq } from "@/components/landing/Faq";
import { LandingHeader } from "@/components/landing/Header";
import { LandingHero } from "@/components/landing/Hero";
import { MarketingFooter } from "@/components/marketing/Footer";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { Button } from "@/components/ui/button";

const PROBLEMS = [
  {
    title: "Generic resumes get ignored",
    body: "Sending the same resume to every job reads as generic to ATS filters and to the person who opens the file.",
  },
  {
    title: "AI tools invent claims",
    body: "Most rewrite tools add numbers, titles, or skills you never claimed. That becomes a problem the moment someone asks about them.",
  },
  {
    title: "Versions get lost",
    body: "After a few applications, it is hard to remember which resume went to which company, or what changed.",
  },
];

const HOW_IT_WORKS = [
  { step: "1", title: "Upload your resume", body: "DOCX recommended, PDF supported. Your original file stays untouched." },
  { step: "2", title: "Paste a job description", body: "Resumind extracts the real requirements and marks each one Met, Partial, or Missing." },
  { step: "3", title: "Review and accept suggestions", body: "Every suggestion cites a line already in your resume. Nothing is applied until you approve it." },
  { step: "4", title: "Download in your own format", body: "DOCX exports edit text in the original file. Fonts, styles, and margins stay as they were." },
];

const FEATURES = [
  { icon: Target, title: "Personalization", body: "Fact-checked rewrites for one job at a time, with the source line shown on every card." },
  { icon: BarChart3, title: "Analysis", body: "A quality score out of 100, with issues you can fix in the resume." },
  { icon: MessageCircle, title: "Assistant", body: "Ask for an edit. The same truth rules still apply." },
  { icon: FileText, title: "Cover letters", body: "A letter built from the facts in the tailored resume, not from invented claims." },
  { icon: Layers, title: "Version library", body: "Master and tailored versions, with diffs, kept as separate records." },
  { icon: Briefcase, title: "Job recommendations", body: "Open roles ranked by how well your master resume covers their requirements." },
  { icon: TrendingUp, title: "Tracker", body: "Each application stays linked to the resume version you sent." },
  { icon: Sparkles, title: "Interview prep", body: "Likely questions and talking points drawn from your own facts." },
  { icon: Timer, title: "Insights", body: "See which roles, versions, and coverage levels are getting responses." },
];

function featureId(title: string) {
  return title.toLowerCase().replace(/\s+/g, "-");
}

export default function LandingPage() {
  return (
    <MarketingShell>
      <LandingHeader />
      <main id="main" className="flex flex-col gap-24 pb-24">
        <LandingHero />

        <section className="mx-auto grid max-w-5xl grid-cols-1 gap-4 px-4 sm:grid-cols-3">
          {PROBLEMS.map((p) => (
            <div key={p.title} className="rounded-[10px] border border-border bg-card p-5">
              <h2 className="text-lg">{p.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.body}</p>
            </div>
          ))}
        </section>

        <section id="how-it-works" className="mx-auto max-w-5xl px-4">
          <h2 className="font-display mb-3 text-center text-3xl sm:text-4xl">How it works</h2>
          <p className="mx-auto mb-8 max-w-2xl text-center text-muted-foreground">
            Four steps from the resume you already have to a tailored copy you can defend in an interview.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            {HOW_IT_WORKS.map((s) => (
              <div key={s.step} className="flex flex-col gap-2 rounded-[10px] border border-border bg-card p-4">
                <span className="text-xs font-semibold text-muted-foreground">Step {s.step}</span>
                <h3 className="text-base">{s.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{s.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className="mx-auto max-w-5xl px-4">
          <h2 className="font-display mb-3 text-center text-3xl sm:text-4xl">Everything you need to apply well</h2>
          <p className="mx-auto mb-8 max-w-2xl text-center text-muted-foreground">
            Tailoring is the core. Analysis, versions, and the rest of the search stay tied to the same resume and the same facts.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {FEATURES.map((f) => (
              <a
                key={f.title}
                id={featureId(f.title)}
                href={`#${featureId(f.title)}`}
                className="flex flex-col gap-2 rounded-[10px] border border-border bg-card p-5 transition-colors hover:border-white/20"
              >
                <f.icon className="size-5 text-foreground" aria-hidden="true" />
                <h3 className="text-base">{f.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{f.body}</p>
              </a>
            ))}
          </div>
        </section>

        <section className="mx-auto grid max-w-5xl grid-cols-1 gap-4 px-4 sm:grid-cols-3">
          <div className="rounded-[10px] border border-border bg-card p-5">
            <h2 className="text-lg">Every change shows its source</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Each suggestion points back to a line in your master resume, so you can see exactly where the rewrite came from.
            </p>
          </div>
          <div className="rounded-[10px] border border-border bg-card p-5">
            <h2 className="text-lg">Your file stays yours</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              The original upload is never rewritten. Tailored copies are separate records, and you approve every change before export.
            </p>
          </div>
          <div className="rounded-[10px] border border-border bg-card p-5">
            <h2 className="text-lg">Private by default</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Contact details are stripped before any text reaches a model, and your data is never used to train one.{" "}
              <Link href="/privacy" className="underline underline-offset-4">
                Read our privacy policy
              </Link>
              .
            </p>
          </div>
        </section>

        <section id="pricing" className="mx-auto max-w-3xl px-4 text-center">
          <h2 className="font-display text-3xl sm:text-4xl">Pricing</h2>
          <p className="mt-3 text-muted-foreground">Free during beta. No card required to tailor your first resume.</p>
        </section>

        <section id="faq" className="px-4">
          <h2 className="font-display mb-8 text-center text-3xl sm:text-4xl">Frequently asked questions</h2>
          <Faq />
        </section>

        <section className="mx-auto flex max-w-2xl flex-col items-center gap-4 px-4 text-center">
          <h2 className="font-display text-3xl sm:text-4xl">Ready to stop sending the same resume everywhere?</h2>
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
