import { Suspense } from "react";

import { RequirementsLoader } from "./requirements-loader";

export default function JobPage({ params }: PageProps<"/resumes/[id]/jobs/[jobId]">) {
  return (
    <main id="main" className="page">
      <Suspense fallback={<p>Loading the job&apos;s requirements…</p>}>
        <RequirementsLoader params={params} />
      </Suspense>
    </main>
  );
}
