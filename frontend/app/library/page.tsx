import { Suspense } from "react";

import { ResumeLibrary } from "@/components/ResumeLibrary";

export default function LibraryPage() {
  return (
    <main id="main" className="page page--wide">
      <Suspense fallback={<p>Loading your resume library…</p>}>
        <ResumeLibrary />
      </Suspense>
    </main>
  );
}
