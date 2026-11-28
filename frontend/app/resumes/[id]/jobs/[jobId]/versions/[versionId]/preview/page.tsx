import { Suspense } from "react";

import { VersionPreviewLoader } from "./version-preview-loader";

export default function VersionPreviewPage({
  params,
}: PageProps<"/resumes/[id]/jobs/[jobId]/versions/[versionId]/preview">) {
  return (
    <main id="main" className="page">
      <Suspense fallback={<p>Loading the preview…</p>}>
        <VersionPreviewLoader params={params} />
      </Suspense>
    </main>
  );
}
