"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { ReviewStep } from "@/components/onboarding/ReviewStep";
import { TargetsStep } from "@/components/onboarding/TargetsStep";
import { UploadStep } from "@/components/onboarding/UploadStep";

type Step = "upload" | "review" | "targets";

const STEP_LABELS: Record<Step, string> = {
  upload: "1. Upload your resume",
  review: "2. Review what we found",
  targets: "3. Set your target",
};

/** PRD 3.3: three steps, each skippable except the first. Step 3 always lands on the
 * dashboard - there's no "finish" screen in between (PRD: "a single highlighted action"). */
export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("upload");
  const [resumeId, setResumeId] = useState<string | null>(null);

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-6 px-4 py-10">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-primary">{STEP_LABELS[step]}</p>
        <h1 className="text-xl font-bold">Let&apos;s get your resume ready</h1>
      </div>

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
    </main>
  );
}
