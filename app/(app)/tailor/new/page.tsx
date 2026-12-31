import { Suspense } from "react";

import { NewTailorForm } from "@/components/tailor/NewTailorForm";

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Tailor for a job</h2>
      <Suspense fallback={<p aria-live="polite">Loading…</p>}>
        <NewTailorForm />
      </Suspense>
    </div>
  );
}
