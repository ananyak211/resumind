import Link from "next/link";
import { BarChart3, Briefcase, FileText, Layers, MessageCircle, Sparkles, Target, Timer, TrendingUp } from "lucide-react";

import { Faq } from "@/components/landing/Faq";
import { LandingHeader } from "@/components/landing/Header";
import { ProductPreview } from "@/components/landing/ProductPreview";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { Button } from "@/components/ui/button";

const PROBLEMS = [
  { title: "Generic resumes get ignored", body: "The same resume for every job reads as generic to both ATS systems and hiring managers." },
  { title: "AI tools invent claims", body: "Most AI resume tools add numbers and skills you never had - a risk once someone asks about them." },
  { title: "Versions get lost", body: "Which resume did you send to which company? Without a library, nobody remembers." },
];

const HOW_IT_WORKS = [
  { step: "1", title: "Upload your resume", body: "DOCX or PDF, in under a minute." },
  { step: "2", title: "Paste a job description", body: "We extract its real requirements." },
  { step: "3", title: "Review and accept suggestions", body: "Every change cites a fact already in your resume." },
  { step: "4", title: "Download in your own format", body: "Same fonts, same layout, every time." },
];

const FEATURES = [
  { icon: Target, title: "Personalization", body: "Validated, fact-checked rewrites for every job." },
  { icon: BarChart3, title: "Analysis", body: "A quality score with prioritised, fixable issues." },
  { icon: MessageCircle, title: "Assistant", body: "Ask Resumind to edit, under the same truth rules." },
  { icon: FileText, title: "Cover letters", body: "Written from the facts in your tailored resume." },
  { icon: Layers, title: "Version library", body: "Every master and tailored version, with diffs." },
  { icon: Briefcase, title: "Job recommendations", body: "Open roles ranked by how well you cover them." },
  { icon: TrendingUp, title: "Tracker", body: "Every application linked to the resume you sent." },
  { icon: Sparkles, title: "Interview prep", body: "Likely questions, grounded in your own facts." },
  { icon: Timer, title: "Insights", body: "What's working in your search, over time." },
];

export default function LandingPage() {
  return (
    <MarketingShell>
      <LandingHeader />
      <main className="flex flex-col gap-24 pb-24">
        <section className="mx-auto flex max-w-4xl flex-col items-center gap-6 px-4 pt-16 text-center sm:pt-24">
          <p className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">Free during beta</p>
          <h1 className="font-display text-[40px] leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
            One resume. Tailored for every job. Nothing made up.
          </h1>
          <p className="max-w-xl text-base text-muted-foreground sm:text-lg">
            Resumind keeps your resume&apos;s format exactly as it is and only ever suggests changes backed by facts
            already in your resume.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link href="/signup">Tailor my resume free</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/demo">Try with a sample resume</Link>
            </Button>
          </div>
        </section>

        <section className="px-4">
          <ProductPreview />
        </section>

        <section className="mx-auto grid max-w-5xl grid-cols-1 gap-4 px-4 sm:grid-cols-3">
          {PROBLEMS.map((p) => (
            <div key={p.title} className="rounded-[10px] border border-border bg-card p-5">
              <h2 className="font-semibold">{p.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{p.body}</p>
            </div>
          ))}
        </section>

        <section id="how-it-works" className="mx-auto max-w-5xl px-4">
          <h2 className="font-display mb-8 text-center text-3xl sm:text-4xl">How it works</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            {HOW_IT_WORKS.map((s) => (
              <div key={s.step} className="flex flex-col gap-2 rounded-[10px] border border-border bg-card p-4">
                <span className="text-xs font-semibold text-muted-foreground">Step {s.step}</span>
                <h3 className="font-medium">{s.title}</h3>
                <p className="text-sm text-muted-foreground">{s.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className="mx-auto max-w-5xl px-4">
          <h2 className="font-display mb-8 text-center text-3xl sm:text-4xl">Everything you need to apply well</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {FEATURES.map((f) => (
              <a
                key={f.title}
                href={`#${f.title.toLowerCase().replace(/\s+/g, "-")}`}
                className="flex flex-col gap-2 rounded-[10px] border border-border bg-card p-5 transition-colors hover:border-white/20"
              >
                <f.icon className="size-5 text-foreground" aria-hidden="true" />
                <h3 className="font-medium">{f.title}</h3>
                <p className="text-sm text-muted-foreground">{f.body}</p>
              </a>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-4 text-center">
          <h2 className="font-display text-3xl sm:text-4xl">Every change shows its source</h2>
          <p className="mt-3 text-muted-foreground">
            Your file stays yours. We never add a claim your resume doesn&apos;t already support, and your data is
            never used to train any model.{" "}
            <Link href="/privacy" className="underline underline-offset-4">
              Read our privacy policy
            </Link>
            .
          </p>
        </section>

        <section id="pricing" className="mx-auto max-w-3xl px-4 text-center">
          <h2 className="font-display text-3xl sm:text-4xl">Pricing</h2>
          <p className="mt-3 text-muted-foreground">Free during beta.</p>
        </section>

        <section id="faq" className="px-4">
          <h2 className="font-display mb-8 text-center text-3xl sm:text-4xl">Frequently asked questions</h2>
          <Faq />
        </section>

        <section className="mx-auto flex max-w-2xl flex-col items-center gap-4 px-4 text-center">
          <h2 className="font-display text-3xl sm:text-4xl">Ready to stop sending the same resume everywhere?</h2>
          <Button asChild size="lg">
            <Link href="/signup">Tailor my resume free</Link>
          </Button>
        </section>
      </main>

      <footer className="border-t border-border px-4 py-8">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-3 text-sm text-muted-foreground sm:flex-row sm:justify-between">
          <span>&copy; {new Date().getFullYear()} Resumind</span>
          <div className="flex gap-4">
            <Link href="/privacy" className="hover:text-foreground">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-foreground">
              Terms
            </Link>
            <a href="mailto:hello@resumind.app" className="hover:text-foreground">
              Contact
            </a>
          </div>
        </div>
      </footer>
    </MarketingShell>
  );
}
