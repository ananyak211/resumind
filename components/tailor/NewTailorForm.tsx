"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, createJob, createTailorSession, fetchJobPosting, getJob, getResume, listResumes } from "@/lib/api-client";

const MIN_CHARS = 300;
const MAX_CHARS = 15_000;
const POLL_MS = 2000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * M4-1/M4-2/M4-4: the JD paste form. Creates the job, polls GET /api/jobs/:id until P2's
 * analysis lands (or flags needs_user_input), then starts the tailoring session against the
 * user's current master version and redirects into the workspace.
 *
 * M8-4/M8's own acceptance criterion: "Tailor for this job" (a recommendation card) links here
 * with `?job_id=`, in which case the JD is already parsed (the daily refresh job analysed it)
 * - this skips the paste step and jumps straight to starting the session.
 */
export function NewTailorForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const existingJobId = searchParams.get("job_id");

  const [rawText, setRawText] = useState("");
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<"idle" | "analyzing" | "starting" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [baseVersionId, setBaseVersionId] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  async function fetchFromUrl() {
    setFetching(true);
    setFetchError(null);
    try {
      const posting = await fetchJobPosting(url);
      setRawText(posting.raw_text);
      if (posting.company && !company) setCompany(posting.company);
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Couldn't read that page.";
      setFetchError(`${message} You can paste the job description instead.`);
    } finally {
      setFetching(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    listResumes()
      .then(async ({ resumes }) => {
        if (cancelled || resumes.length === 0) return;
        const { resume } = await getResume(resumes[0].id);
        if (cancelled || !resume.current_master_version_id) return;
        const versionId = resume.current_master_version_id as string;
        setBaseVersionId(versionId);
        if (existingJobId) startSessionForExistingJob(versionId, existingJobId);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingJobId]);

  async function startSessionForExistingJob(versionId: string, jobId: string) {
    setStatus("starting");
    setError(null);
    try {
      const { id: sessionId } = await createTailorSession({ base_version_id: versionId, job_id: jobId });
      router.push(`/tailor/${sessionId}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not start this tailoring session.");
      setStatus("error");
    }
  }

  const tooShort = rawText.length > 0 && rawText.length < MIN_CHARS;
  const tooLong = rawText.length > MAX_CHARS;

  async function submit() {
    if (!baseVersionId) {
      setError("Upload and confirm a resume first.");
      setStatus("error");
      return;
    }
    setStatus("analyzing");
    setError(null);
    try {
      const { id: jobId } = await createJob({
        raw_text: rawText,
        title: title || undefined,
        company: company || undefined,
        url: url || undefined,
      });

      let job = await getJob(jobId);
      for (let attempt = 0; attempt < 30 && !job.job.parsed; attempt++) {
        await sleep(POLL_MS);
        job = await getJob(jobId);
      }
      if (!job.job.parsed) throw new Error("This job description is taking longer than expected to analyse. Try again.");
      if ((job.job.parsed as { needs_user_input?: boolean }).needs_user_input) {
        throw new Error("This doesn't look like a single job description. Paste one role's posting.");
      }

      setStatus("starting");
      const { id: sessionId } = await createTailorSession({ base_version_id: baseVersionId, job_id: jobId });
      router.push(`/tailor/${sessionId}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : err instanceof Error ? err.message : "Something went wrong.");
      setStatus("error");
    }
  }

  const busy = status === "analyzing" || status === "starting";

  if (existingJobId) {
    return (
      <div className="flex flex-col gap-3">
        {status !== "error" && <p aria-live="polite" className="text-sm text-muted-foreground">Matching your experience…</p>}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex max-w-2xl flex-col gap-4 rounded-[10px] border border-border bg-white p-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="jd-text" className="text-sm font-medium">
          Job description
        </label>
        <Textarea
          id="jd-text"
          rows={12}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Paste the full job description here (300–15,000 characters)…"
        />
        <p className="text-xs text-muted-foreground">
          {rawText.length} characters
          {tooShort && " — needs the full post (at least 300 characters)."}
          {tooLong && " — too long (max 15,000 characters)."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Input aria-label="Title (optional)" placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Input aria-label="Company (optional)" placeholder="Company (optional)" value={company} onChange={(e) => setCompany(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex gap-2">
          <Input aria-label="Job URL (optional)" placeholder="Job URL (optional)" value={url} onChange={(e) => setUrl(e.target.value)} />
          <Button type="button" variant="outline" disabled={!url.trim() || fetching || busy} onClick={fetchFromUrl}>
            {fetching ? "Fetching…" : "Fetch"}
          </Button>
        </div>
        {fetchError ? (
          <p role="alert" className="text-xs text-danger">
            {fetchError}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">Fetch fills in the description from the posting page. Some job boards block this.</p>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <Button type="button" disabled={busy || rawText.length < MIN_CHARS || tooLong} onClick={submit}>
        {status === "analyzing" ? "Reading the job…" : status === "starting" ? "Matching your experience…" : "Analyse and tailor"}
      </Button>
    </div>
  );
}
