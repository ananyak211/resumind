import { Suspense } from "react";

import { NewTailorForm } from "@/components/tailor/NewTailorForm";
import { AiWait } from "@/components/ui/ai-wait";

export default function Page() {
  return (
    <Suspense fallback={<AiWait>Loading…</AiWait>}>
      <NewTailorForm />
    </Suspense>
  );
}
