import Link from "next/link";

import { MarketingFooter } from "@/components/marketing/Footer";
import { MarketingShell } from "@/components/marketing/MarketingShell";

export default function TermsPage() {
  return (
    <MarketingShell>
      <main id="main" className="mx-auto max-w-2xl px-4 py-16 text-sm leading-relaxed">
        <Link href="/" className="font-display mb-8 inline-block text-lg tracking-tight">
          Resumind
        </Link>
        <h1 className="font-display mb-6 text-4xl">Terms</h1>
        <p className="mb-4 text-muted-foreground">Resumind is provided during a free beta. Features and pricing may change with notice.</p>
        <p className="mb-4 text-muted-foreground">
          You&apos;re responsible for the accuracy of the resume content you upload and the job descriptions you paste.
          Resumind never adds a claim your resume doesn&apos;t already support, but it also can&apos;t verify facts you
          provide yourself.
        </p>
        <p className="text-muted-foreground">This is a placeholder; full terms of service will be published before general availability.</p>
      </main>
      <MarketingFooter />
    </MarketingShell>
  );
}
