import { Suspense } from "react";

import { SuggestionsLoader } from "./suggestions-loader";

export default function SuggestionsPage({ params }: PageProps<"/resumes/[id]/jobs/[jobId]/suggestions">) {
  return (
    <main id="main" className="page page--wide">
      <Suspense fallback={<p>Loading your suggestions…</p>}>
        <SuggestionsLoader params={params} />
      </Suspense>
    </main>
  );
}
