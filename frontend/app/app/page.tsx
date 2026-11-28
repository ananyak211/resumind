import Link from "next/link";

import { UploadScreen } from "@/components/UploadScreen";

export default function UploadPage() {
  return (
    <main id="main" className="page">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
        <Link href="/">← Resumind</Link>
        <Link href="/library">Resume Library</Link>
      </div>
      <h1>Upload your resume</h1>
      <p style={{ margin: "8px 0 24px", color: "var(--muted)" }}>
        We read your existing resume and later suggest wording for a job description, using only what you have
        already written.
      </p>
      <UploadScreen />
    </main>
  );
}
