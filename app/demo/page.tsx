import Link from "next/link";

import { DiffText } from "@/components/tailor/DiffText";
import { LandingHeader } from "@/components/landing/Header";
import { RequirementsList } from "@/components/tailor/RequirementsList";
import { MarketingFooter } from "@/components/marketing/Footer";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { Button } from "@/components/ui/button";
import type { JobRequirement } from "@/lib/types";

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
      <main id="main" className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-12">
        <div className="flex flex-col gap-2 text-center">
          <h1 className="font-display text-4xl sm:text-5xl">See how tailoring works, with a sample resume</h1>
          <p className="text-muted-foreground">This is a fixed example - sign up to tailor your own resume.</p>
        </div>

        <div className="paper grid gap-6 rounded-2xl p-5 md:grid-cols-2">
          <div>
            <h2 className="mb-2 text-sm font-semibold">Requirements</h2>
            <RequirementsList requirements={SAMPLE_REQUIREMENTS} matches={SAMPLE_MATCHES} />
          </div>
          <div>
            <h2 className="mb-2 text-sm font-semibold">A suggestion</h2>
            <div className="rounded-[10px] border border-border p-4">
              <DiffText original="Ran 14 A/B tests on the checkout flow" proposed="Ran 14 A/B experiments on the checkout flow" />
              <p className="mt-2 text-xs text-muted-foreground">Matches your resume · cites your &ldquo;14 A/B tests&rdquo; bullet</p>
            </div>
          </div>
        </div>

        <div className="flex justify-center">
          <Button asChild size="lg">
            <Link href="/signup">Tailor my own resume</Link>
          </Button>
        </div>
      </main>
      <MarketingFooter />
    </MarketingShell>
  );
}
