import type { Metadata } from "next";
import Link from "next/link";

import { pageMetadata } from "@/lib/site-metadata";

import { DiffText } from "@/components/tailor/DiffText";
import { LandingHeader } from "@/components/landing/Header";
import { RequirementsList } from "@/components/tailor/RequirementsList";
import { MarketingFooter } from "@/components/marketing/Footer";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { Button } from "@/components/ui/button";
import type { JobRequirement } from "@/lib/types";

export const metadata: Metadata = pageMetadata(
  "Sample resume",
  "See how Resumind tailors a sample resume for a job, without creating an account.",
);

const SAMPLE_REQUIREMENTS: JobRequirement[] = [
  { id: "r1", job_id: "demo", text: "Experience running A/B experiments", kind: "skill", importance: "must", keywords: ["A/B experiments"], embedding: null, created_at: "" },
  { id: "r2", job_id: "demo", text: "Comfortable writing SQL", kind: "skill", importance: "must", keywords: ["SQL"], embedding: null, created_at: "" },
  { id: "r3", job_id: "demo", text: "Experience with stakeholder management", kind: "skill", importance: "nice", keywords: ["stakeholder management"], embedding: null, created_at: "" },
];

const SAMPLE_MATCHES = [
  { requirement_id: "r1", status: "met" as const, evidence_bullet_ids: ["b1"], matched_via: "keyword" as const },
  { requirement_id: "r2", status: "missing" as const, evidence_bullet_ids: [], matched_via: "keyword" as const },
  { requirement_id: "r3", status: "partial" as const, evidence_bullet_ids: ["b2"], matched_via: "embedding" as const },
];

/**
 * PF-2: "sample-resume demo without an account". A read-only walkthrough using seeded sample
 * data - not the full PF-2 behaviour ("work is kept and moved to the account on sign-up"
 * would need an anonymous session that migrates on signup, which isn't built). This shows
 * what tailoring looks like and funnels into a real signup.
 */
export default function DemoPage() {
  return (
    <MarketingShell>
      <LandingHeader />
      <main id="main" className="mx-auto flex max-w-5xl flex-col gap-10 px-4 py-12">
        <div className="flex flex-col gap-3 text-center">
          <h1 className="font-display text-4xl sm:text-5xl">See how tailoring works, with a sample resume</h1>
          <p className="font-italic text-lg text-muted-foreground">This is a fixed example. Sign up to tailor your own resume.</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-[10px] bg-[#0B1F3A] p-6 text-white">
            <h2 className="font-display mb-4 text-2xl">Requirements</h2>
            <div className="paper rounded-[10px] p-4">
              <RequirementsList requirements={SAMPLE_REQUIREMENTS} matches={SAMPLE_MATCHES} />
            </div>
          </div>
          <div className="rounded-[10px] border border-border bg-white p-6">
            <h2 className="font-display mb-4 text-2xl">A suggestion</h2>
            <DiffText original="Ran 14 A/B tests on the checkout flow" proposed="Ran 14 A/B experiments on the checkout flow" />
            <p className="font-italic mt-3 text-sm text-muted-foreground">Matches your resume · cites your &ldquo;14 A/B tests&rdquo; bullet</p>
          </div>
        </div>

        <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <Button asChild size="lg">
            <Link href="/signup">Tailor my own resume</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/login">Log in / Sign in</Link>
          </Button>
        </div>
      </main>
      <MarketingFooter />
    </MarketingShell>
  );
}
