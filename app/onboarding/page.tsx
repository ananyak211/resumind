"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { LandingHeader } from "@/components/landing/Header";
import { MarketingFooter } from "@/components/marketing/Footer";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { ReviewStep } from "@/components/onboarding/ReviewStep";
import { TargetsStep } from "@/components/onboarding/TargetsStep";
import { UploadStep } from "@/components/onboarding/UploadStep";

type Step = "upload" | "review" | "targets";

const STEP_LABELS: Record<Step, string> = {
  upload: "1. Upload your resume",
  review: "2. Review what we found",
  targets: "3. Set your target",
};

const STEPS: Step[] = ["upload", "review", "targets"];

/** PRD 3.3: three steps, each skippable except the first. Step 3 always lands on the
 * dashboard - there's no "finish" screen in between (PRD: "a single highlighted action"). */
export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("upload");
  const [resumeId, setResumeId] = useState<string | null>(null);
  const stepIndex = STEPS.indexOf(step);

  return (
    <MarketingShell>
      <LandingHeader />
      <main id="main" className="mx-auto flex min-h-[70vh] max-w-xl flex-col gap-6 px-4 py-10">
        <div className="flex flex-col gap-3">
          <p className="font-italic text-base text-muted-foreground">{STEP_LABELS[step]}</p>
          <h1 className="font-display text-4xl">
            {step === "review" ? "Review what we found" : "Let's get your resume ready"}
          </h1>
          <ol className="flex gap-2" aria-label="Onboarding progress">
            {STEPS.map((s, i) => (
              <li
                key={s}
                className={`h-1.5 flex-1 rounded-full ${i <= stepIndex ? "bg-primary" : "bg-border"}`}
                aria-current={s === step ? "step" : undefined}
              />
            ))}
          </ol>
        </div>

        <div className="paper rounded-[10px] border border-border p-5 sm:p-6">
          {step === "upload" && (
            <UploadStep
              onParsed={(id) => {
                setResumeId(id);
                setStep("review");
              }}
            />
          )}

          {step === "review" && resumeId && <ReviewStep resumeId={resumeId} onConfirmed={() => setStep("targets")} />}

          {step === "targets" && <TargetsStep onDone={() => router.push("/dashboard")} />}
        </div>
      </main>
      <MarketingFooter />
    </MarketingShell>
  );
}
