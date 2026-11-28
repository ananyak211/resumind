import { Suspense } from "react";

import { DownloadLoader } from "./download-loader";

export default function DownloadPage({ params }: PageProps<"/resumes/[id]/jobs/[jobId]/download">) {
  return (
    <main id="main" className="page">
      <Suspense fallback={<p>Getting your tailored resume ready…</p>}>
        <DownloadLoader params={params} />
      </Suspense>
    </main>
  );
}
