"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, createCoverLetter, createJob, getJob, listJobs } from "@/lib/api-client";
import type { CoverLetterLength, CoverLetterTone } from "@/lib/types/cover-letter";

const POLL_MS = 2000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** M6-1/M6-2: pick a saved job or paste a new JD, defaults the resume version to the tailored
 * version for that job server-side, optional hiring manager name and "why this company" in
 * the user's own words, tone and length. */
export function NewCoverLetterForm() {
  const router = useRouter();
  const [jobs, setJobs] = useState<{ id: string; title: string | null; company: string | null }[]>([]);
  const [jobId, setJobId] = useState("");
  const [newJdText, setNewJdText] = useState("");
  const [hiringManagerName, setHiringManagerName] = useState("");
  const [whyThisCompany, setWhyThisCompany] = useState("");
  const [tone, setTone] = useState<CoverLetterTone>("professional");
  const [length, setLength] = useState<CoverLetterLength>("standard");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listJobs()
      .then(({ jobs }) => setJobs(jobs))
      .catch(() => {});
  }, []);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      let resolvedJobId = jobId;
      if (!resolvedJobId) {
        if (newJdText.length < 300) throw new Error("Paste the full job description (at least 300 characters), or pick a saved job.");
        const { id } = await createJob({ raw_text: newJdText });
        resolvedJobId = id;
        let job = await getJob(resolvedJobId);
        for (let attempt = 0; attempt < 30 && !job.job.parsed; attempt++) {
          await sleep(POLL_MS);
          job = await getJob(resolvedJobId);
        }
      }

      const { cover_letter } = await createCoverLetter({
        job_id: resolvedJobId,
        hiring_manager_name: hiringManagerName || undefined,
        why_this_company: whyThisCompany || undefined,
        tone,
        length,
      });
      router.push(`/cover-letters/${cover_letter.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="job-select" className="text-sm font-medium">
          Job
        </label>
        <select
          id="job-select"
          value={jobId}
          onChange={(e) => setJobId(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2 text-sm"
        >
          <option value="">Paste a new job description…</option>
          {jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title ?? "Untitled"} {job.company ? `· ${job.company}` : ""}
            </option>
          ))}
        </select>
      </div>

      {!jobId && (
        <Textarea rows={8} value={newJdText} onChange={(e) => setNewJdText(e.target.value)} placeholder="Paste the job description…" />
      )}

      <Input
        aria-label="Hiring manager name (optional)"
        placeholder="Hiring manager name (optional)"
        value={hiringManagerName}
        onChange={(e) => setHiringManagerName(e.target.value)}
      />
      <Textarea
        aria-label="Why this company, in your own words (optional)"
        placeholder="Why this company, in your own words (optional)"
        rows={3}
        value={whyThisCompany}
        onChange={(e) => setWhyThisCompany(e.target.value)}
      />

      <div className="flex gap-2">
        {(["professional", "warm", "concise"] as const).map((t) => (
          <Button key={t} type="button" variant={tone === t ? "default" : "outline"} size="sm" onClick={() => setTone(t)}>
            {t}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        {(["short", "standard", "detailed"] as const).map((l) => (
          <Button key={l} type="button" variant={length === l ? "default" : "outline"} size="sm" onClick={() => setLength(l)}>
            {l}
          </Button>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <Button type="button" disabled={busy} onClick={submit}>
        {busy ? "Drafting…" : "Draft cover letter"}
      </Button>
    </div>
  );
}
