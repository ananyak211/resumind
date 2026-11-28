import { Suspense } from "react";

import { NewJobLoader } from "./new-job-loader";

export default function NewJobPage({ params }: PageProps<"/resumes/[id]/jobs/new">) {
  return (
    <main id="main" className="page">
      <h1>Add the job description</h1>
      <p style={{ margin: "8px 0 24px", color: "var(--muted)" }}>
        We&apos;ll match your resume&apos;s wording to this job&apos;s terms and get a tailored copy ready to
        download — using only what&apos;s already in your resume.
      </p>
      <Suspense fallback={<p>Loading…</p>}>
        <NewJobLoader params={params} />
      </Suspense>
    </main>
  );
}
