import { Suspense } from "react";

import { ChatLoader } from "./chat-loader";

export default function ChatPage({ params }: PageProps<"/resumes/[id]/jobs/[jobId]/chat">) {
  return (
    <main id="main" className="page page--wide">
      <h1>Talk through what&apos;s missing</h1>
      <p style={{ margin: "8px 0 24px", color: "var(--muted)" }}>
        For requirements your resume doesn&apos;t show evidence for yet. Describe your real experience and the
        assistant will help you word it — it only drafts a statement for something you actually tell it.
      </p>
      <Suspense fallback={<p>Loading…</p>}>
        <ChatLoader params={params} />
      </Suspense>
    </main>
  );
}
