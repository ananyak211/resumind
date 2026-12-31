import type { Metadata } from "next";

import { LandingHeader } from "@/components/landing/Header";
import { pageMetadata } from "@/lib/site-metadata";
import { MarketingFooter } from "@/components/marketing/Footer";
import { MarketingShell } from "@/components/marketing/MarketingShell";

export const metadata: Metadata = pageMetadata(
  "Terms",
  "Resumind is free during beta. You stay responsible for the facts on your resume.",
);

export default function TermsPage() {
  return (
    <MarketingShell>
      <LandingHeader />
      <main id="main" className="mx-auto max-w-2xl px-4 py-16">
        <h1 className="font-display mb-3 text-4xl sm:text-5xl">Terms</h1>
        <p className="font-italic mb-8 text-lg text-muted-foreground">Free during beta. You stay responsible for the facts on your resume.</p>
        <div className="flex flex-col gap-5 text-sm leading-relaxed text-muted-foreground">
          <p>Resumind is provided during a free beta. Features and pricing may change with notice.</p>
          <p>
            You&apos;re responsible for the accuracy of the resume content you upload and the job descriptions you paste.
            Resumind never adds a claim your resume doesn&apos;t already support, but it also can&apos;t verify facts you
            provide yourself.
          </p>
          <p>This is a placeholder; full terms of service will be published before general availability.</p>
        </div>
      </main>
      <MarketingFooter />
    </MarketingShell>
  );
}
