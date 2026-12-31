import type { Metadata } from "next";

import { LandingHeader } from "@/components/landing/Header";
import { pageMetadata } from "@/lib/site-metadata";
import { MarketingFooter } from "@/components/marketing/Footer";
import { MarketingShell } from "@/components/marketing/MarketingShell";

export const metadata: Metadata = pageMetadata(
  "Privacy",
  "Your files stay yours. Contact details are stripped before any text reaches a model.",
);

export default function PrivacyPage() {
  return (
    <MarketingShell>
      <LandingHeader />
      <main id="main" className="mx-auto max-w-2xl px-4 py-16">
        <h1 className="font-display mb-3 text-4xl sm:text-5xl">Privacy</h1>
        <p className="font-italic mb-8 text-lg text-muted-foreground">Your files stay yours. Contact details never reach a model.</p>
        <div className="flex flex-col gap-5 text-sm leading-relaxed text-muted-foreground">
          <p>
            Resumind stores your resume, the job descriptions you paste, and the versions you create so the product can
            work. Your files are private by default and only readable by you.
          </p>
          <p>
            Before any text reaches a language model, contact details are stripped from the prompt. We configure our
            model provider not to train on your inputs.
          </p>
          <p>
            You can export everything we hold about you (profile, resumes, versions, job descriptions, cover letters,
            applications) as JSON plus your original files, or delete your account and all associated data, at any time
            from Settings.
          </p>
          <p>This is a beta product; this page will be replaced with a full privacy policy before general availability.</p>
        </div>
      </main>
      <MarketingFooter />
    </MarketingShell>
  );
}
