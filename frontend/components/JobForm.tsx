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

export function JobForm({ resumeId, onReady, pollIntervalMs }: Props) {
  const companyRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [company, setCompany] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const [duplicateJob, setDuplicateJob] = useState<(TaskAccepted & { job_id: string }) | null>(null);
  const [jobUrl, setJobUrl] = useState("");
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const length = text.trim().length;
  const over = length > MAX_JD_CHARACTERS;

  async function handleFetchUrl() {
    const url = jobUrl.trim();
    if (!url) return setUrlError("Paste a job posting link first.");
    setUrlError(null);
    setFetchingUrl(true);
    try {
      const fetched = await fetchJobUrl(url);
      setText(fetched.text);
      if (fetched.suggested_company && !company.trim()) setCompany(fetched.suggested_company);
      setError(null);
    } catch (err) {
      setUrlError(messageFor(err));
    } finally {
      setFetchingUrl(false);
    }
  }

  function fail(message: string, focusCompany = false) {
    setError(message);
    setProgress("");
    setBusy(false);
    (focusCompany ? companyRef : textRef).current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedCompany = company.trim();
    if (!trimmedCompany) return fail("Enter the company you're applying to.", true);
    if (trimmedCompany.length > MAX_COMPANY_CHARACTERS) {
      return fail(`Keep the company name under ${MAX_COMPANY_CHARACTERS} characters.`, true);
    }
    const problem = lengthProblem(length);
    if (problem) return fail(problem);

    setError(null);
    setDuplicateJob(null);
    setBusy(true);
    try {
      setProgress("Reading the job description…");
      const job = await createJob(resumeId, text, trimmedCompany);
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

  const describedBy = ["jd-hint", "jd-count", error ? "jd-error" : null].filter(Boolean).join(" ");
  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <label htmlFor="jd-url" className={styles.label}>
        Job posting link (optional)
      </label>
      <p id="jd-url-hint" className={styles.hint}>
        Paste a link and we&apos;ll pull in the text below — works for most company career pages; some job boards
        block this, so paste the text yourself if it doesn&apos;t work.
      </p>
      <div className={styles.urlRow}>
        <input
          id="jd-url"
          name="jobUrl"
          type="url"
          placeholder="https://company.com/careers/job-id"
          value={jobUrl}
          onChange={(e) => {
            setJobUrl(e.target.value);
            setUrlError(null);
          }}
          aria-describedby={urlError ? "jd-url-hint jd-url-error" : "jd-url-hint"}
          aria-invalid={urlError ? true : undefined}
          disabled={busy || fetchingUrl}
          className={styles.urlInput}
        />
        <button type="button" className="button" disabled={busy || fetchingUrl} onClick={handleFetchUrl}>
          {fetchingUrl ? "Fetching…" : "Fetch"}
        </button>
      </div>
      {urlError && (
        <p id="jd-url-error" role="alert" className={styles.error}>
          {urlError}
        </p>
      )}

      <label htmlFor="jd-company" className={styles.label}>
        Company
      </label>
      <input
        ref={companyRef}
        id="jd-company"
        name="company"
        type="text"
        value={company}
        onChange={(e) => {
          setCompany(e.target.value);
          setError(null);
        }}
        aria-invalid={error && !company.trim() ? true : undefined}
        disabled={busy}
        className={styles.companyInput}
      />

      <label htmlFor="jd-text" className={styles.label}>
        Job description
      </label>
      <p id="jd-hint" className={styles.hint}>
        Paste the full posting, including requirements and responsibilities ({MIN_JD_CHARACTERS} to{" "}
        {MAX_JD_CHARACTERS.toLocaleString("en")} characters).
      </p>
      <textarea
        ref={textRef}
        id="jd-text"
        name="text"
        rows={14}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        disabled={busy}
        className={styles.textarea}
      />
      <p id="jd-count" className={over ? styles.countOver : styles.count}>
        {length.toLocaleString("en")} / {MAX_JD_CHARACTERS.toLocaleString("en")} characters
      </p>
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
        {busy ? "Working…" : `Download tailored resume${company.trim() ? ` for ${company.trim()}` : ""}`}
      </button>
    </form>
  );
}
