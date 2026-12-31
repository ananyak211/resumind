"use client";

import { type FormEvent, useRef, useState } from "react";

import { createJob, fetchJobUrl, startEvidence, startSuggestions, waitForTask } from "@/lib/api";
import { messageFor } from "@/lib/errors";
import { MAX_COMPANY_CHARACTERS, MAX_JD_CHARACTERS, MIN_JD_CHARACTERS, type TaskAccepted } from "@/lib/types";

import styles from "./JobForm.module.css";

interface Props {
  resumeId: string;
  onReady: (jobId: string) => void;
  pollIntervalMs?: number;
}

export function lengthProblem(length: number): string | null {
  if (length < MIN_JD_CHARACTERS) {
    return `This is ${length} characters. Paste the full posting: at least ${MIN_JD_CHARACTERS} characters.`;
  }
  if (length > MAX_JD_CHARACTERS) {
    return `This is ${(length - MAX_JD_CHARACTERS).toLocaleString("en")} characters over the ${MAX_JD_CHARACTERS.toLocaleString("en")} limit. Remove the company boilerplate and try again.`;
  }
  return null;
}

/** Falls back to a company name guessed from the domain when the page doesn't expose one. */
export function companyFromUrl(url: string): string {
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return "this company";
  }
  const label = hostname.replace(/^www\./, "").split(".")[0];
  if (!label) return "this company";
  return (label.charAt(0).toUpperCase() + label.slice(1)).slice(0, MAX_COMPANY_CHARACTERS);
}

export function JobForm({ resumeId, onReady, pollIntervalMs }: Props) {
  const urlRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const [duplicateJob, setDuplicateJob] = useState<(TaskAccepted & { job_id: string }) | null>(null);
  const [jobUrl, setJobUrl] = useState("");

  function fail(message: string) {
    setError(message);
    setProgress("");
    setBusy(false);
    urlRef.current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = jobUrl.trim();
    if (!url) return fail("Paste a job posting link first.");

    setError(null);
    setDuplicateJob(null);
    setBusy(true);
    try {
      setProgress("Reading the job posting…");
      const fetched = await fetchJobUrl(url);
      const text = fetched.text;
      const problem = lengthProblem(text.trim().length);
      if (problem) return fail(problem);
      const company = fetched.suggested_company?.trim() || companyFromUrl(url);

      setProgress("Reading the job description…");
      const job = await createJob(resumeId, text, company);
      if (job.duplicate) {
        setProgress("");
        setBusy(false);
        setDuplicateJob(job);
        return;
      }
      await proceed(job);
    } catch (err) {
      fail(messageFor(err));
    }
  }

  async function proceed(job: TaskAccepted & { job_id: string }) {
    setDuplicateJob(null);
    setBusy(true);
    try {
      await waitForTask(job, { intervalMs: pollIntervalMs });
      setProgress("Checking each requirement against your resume…");
      await waitForTask(await startEvidence(resumeId, job.job_id), { intervalMs: pollIntervalMs });
      setProgress("Finding wording that matches the job…");
      await waitForTask(await startSuggestions(resumeId, job.job_id), { intervalMs: pollIntervalMs });
      onReady(job.job_id);
    } catch (err) {
      fail(messageFor(err));
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <label htmlFor="jd-url" className={styles.label}>
        Job posting link
      </label>
      <p id="jd-url-hint" className={styles.hint}>
        Paste the link to the job posting — works for most company career pages; some job boards block this.
      </p>
      <input
        ref={urlRef}
        id="jd-url"
        name="jobUrl"
        type="url"
        placeholder="https://company.com/careers/job-id"
        value={jobUrl}
        onChange={(e) => {
          setJobUrl(e.target.value);
          setError(null);
        }}
        aria-describedby={error ? "jd-url-hint jd-error" : "jd-url-hint"}
        aria-invalid={error ? true : undefined}
        disabled={busy}
        className={styles.urlInput}
      />
      {error && (
        <p id="jd-error" role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <p role="status" aria-live="polite" className={styles.progress}>
        {progress}
      </p>
      {duplicateJob && (
        <p role="alert" className={styles.error}>
          You already added this exact job description for this resume.{" "}
          <button type="button" className="button" onClick={() => proceed(duplicateJob)} disabled={busy}>
            Continue anyway
          </button>
        </p>
      )}
      <button type="submit" className="button button-primary" disabled={busy}>
        {busy ? "Working…" : "Download tailored resume"}
      </button>
    </form>
  );
}
