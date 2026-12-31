import type { Metadata } from "next";
import { Suspense } from "react";

import { NewTailorForm } from "@/components/tailor/NewTailorForm";
import { AiWait } from "@/components/ui/ai-wait";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Tailor a resume",
  "Paste a job description and start a tailoring session from your master resume.",
);

export default function Page() {
  return (
    <Suspense fallback={<AiWait>Loading…</AiWait>}>
      <NewTailorForm />
    </Suspense>
  );
}
