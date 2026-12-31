import Link from "next/link";

import { MarketingFooter } from "@/components/marketing/Footer";
import { MarketingShell } from "@/components/marketing/MarketingShell";

export default function PrivacyPage() {
  return (
    <MarketingShell>
      <main id="main" className="mx-auto max-w-2xl px-4 py-16 text-sm leading-relaxed">
        <Link href="/" className="font-display mb-8 inline-block text-lg tracking-tight">
          Resumind
        </Link>
        <h1 className="font-display mb-6 text-4xl">Privacy</h1>
        <p className="mb-4 text-muted-foreground">
          Resumind stores your resume, the job descriptions you paste, and the versions you create so the product can
          work. Your files are private by default and only readable by you.
        </p>
        <p className="mb-4 text-muted-foreground">
          Before any text reaches a language model, contact details are stripped from the prompt. We configure our
          model provider not to train on your inputs.
        </p>
        <p className="mb-4 text-muted-foreground">
          You can export everything we hold about you (profile, resumes, versions, job descriptions, cover letters,
          applications) as JSON plus your original files, or delete your account and all associated data, at any time
          from Settings.
        </p>
        <p className="text-muted-foreground">This is a beta product; this page will be replaced with a full privacy policy before general availability.</p>
      </main>
      <MarketingFooter />
    </MarketingShell>
  );
}
