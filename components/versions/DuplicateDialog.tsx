"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, createJob, duplicateVersion, getJob } from "@/lib/api-client";

const MIN_CHARS = 300;
const POLL_MS = 2000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** M7-6: "Duplicate a tailored version to start a new session for a similar job" - pastes the
 * new JD, analyses it (same P2 pipeline as /tailor/new), then starts a session against this
 * version's original base master (never the tailored version itself - M7-1). */
export function DuplicateDialog({ versionId }: { versionId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rawText, setRawText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const { id: jobId } = await createJob({ raw_text: rawText });

      let job = await getJob(jobId);
      for (let attempt = 0; attempt < 30 && !job.job.parsed; attempt++) {
        await sleep(POLL_MS);
        job = await getJob(jobId);
      }
      if (!job.job.parsed) throw new Error("This job description is taking longer than expected to analyse. Try again.");

      const { session_id } = await duplicateVersion(versionId, jobId);
      router.push(`/tailor/${session_id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          Duplicate for a similar job
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start a new session for a similar job</DialogTitle>
        </DialogHeader>
        <Textarea rows={10} value={rawText} onChange={(e) => setRawText(e.target.value)} placeholder="Paste the new job description…" />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" disabled={busy || rawText.length < MIN_CHARS} onClick={submit}>
            {busy ? "Analysing…" : "Start session"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
