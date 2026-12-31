import { Suspense } from "react";
import Link from "next/link";

import { AuthForm } from "@/components/auth/AuthForm";
import { MarketingFooter } from "@/components/marketing/Footer";
import { MarketingShell } from "@/components/marketing/MarketingShell";

export default function SignupPage() {
  return (
    <MarketingShell>
      <main id="main" className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center gap-6 px-4 py-12">
        <Link href="/" className="font-display text-lg tracking-tight">
          Resumind
        </Link>
        <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
          <div className="mb-6 flex flex-col gap-1">
            <h1 className="font-display text-3xl">Get started</h1>
            <p className="text-sm text-muted-foreground">Tailor your resume for every job, free during beta.</p>
          </div>
          <Suspense fallback={null}>
            <AuthForm mode="signup" />
          </Suspense>
        </div>
      </main>
      <MarketingFooter />
    </MarketingShell>
  );
}
