"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { createVersion, downloadVersion, getJob, getSuggestions } from "@/lib/api";
import { messageFor } from "@/lib/errors";
import type { Job, SuggestionsResult, VersionResponse } from "@/lib/types";
import { warningDescription, warningsSummary } from "@/lib/versionWarnings";

import styles from "./TailoredDownloadScreen.module.css";

interface Props {
  resumeId: string;
  jobId: string;
}

export function TailoredDownloadScreen({ resumeId, jobId }: Props) {
  const [job, setJob] = useState<Job | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionsResult | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [exportError, setExportError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A version the writer created but that had format warnings, awaiting the user's
  // confirm-or-cancel before the file is actually handed to them.
  const [pendingVersion, setPendingVersion] = useState<VersionResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getJob(jobId), getSuggestions(resumeId, jobId)])
      .then(([loadedJob, loadedSuggestions]) => {
        if (cancelled) return;
        setJob(loadedJob);
        setSuggestions(loadedSuggestions);
      })
      .catch((err) => !cancelled && setLoadError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, [resumeId, jobId]);

  if (loadError) {
    return (
      <p role="alert" className={styles.error}>
        {loadError} <Link href="/app">Upload a resume</Link>
      </p>
    );
  }
  if (!job || !suggestions) return <p aria-live="polite">Getting your tailored resume ready…</p>;

  const company = job.company;
  const changeCount = suggestions.suggestions.length;

  async function triggerDownload(versionId: string) {
    const { url, filename } = await downloadVersion(versionId);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadTailoredResume() {
    if (!suggestions) return;
    setBusy(true);
    setExportError(null);
    setStatus("Preparing your download…");
    try {
      const changes = Object.fromEntries(suggestions.suggestions.map((s) => [s.bullet_id, s.suggested]));
      const created = await createVersion({ resume_id: resumeId, job_id: jobId, changes });
      if (created.export_warnings.length > 0) {
        // The writer applied what it safely could; let the user see what didn't make it in
        // before the file lands in their hands, rather than a silent surprise.
        setPendingVersion(created);
        setStatus("");
        return;
      }
      await triggerDownload(created.id);
      setStatus("Downloaded.");
    } catch (err) {
      setStatus("");
      setExportError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDespiteWarnings() {
    if (!pendingVersion) return;
    setBusy(true);
    setExportError(null);
    try {
      await triggerDownload(pendingVersion.id);
      setStatus("Downloaded.");
    } catch (err) {
      setExportError(messageFor(err));
    } finally {
      setPendingVersion(null);
      setBusy(false);
    }
  }

  function cancelExport() {
    // The version the writer created stays on the server (rule 3/5: versions are never
    // edited or deleted), it's simply never handed to the user here.
    setPendingVersion(null);
    setStatus("");
  }

  return (
    <div className={styles.layout}>
      <header className={styles.header}>
        <h1>Your resume, tailored for {company}</h1>
        {suggestions.fits_well ? (
          <p>Your resume already looks like a strong match for this job — there wasn&apos;t much to change.</p>
        ) : changeCount === 0 ? (
          <p>We didn&apos;t find a safe way to reword anything for this job, so nothing has changed.</p>
        ) : (
          <p>
            {changeCount} {changeCount === 1 ? "line" : "lines"} reworded to use this job&apos;s terms and skills —
            using only what your resume already says.
          </p>
        )}
      </header>

      {changeCount > 0 && (
        <ul className={styles.changes}>
          {suggestions.suggestions.map((s) => (
            <li key={s.bullet_id} className={styles.change}>
              <p className={styles.original}>{s.original}</p>
              <p className={styles.suggested}>{s.suggested}</p>
            </li>
          ))}
        </ul>
      )}

      {suggestions.not_supported.length > 0 && (
        <p className={styles.muted}>
          {suggestions.not_supported.length} requirement{suggestions.not_supported.length === 1 ? "" : "s"} from the
          job weren&apos;t found in your resume, so nothing was added for{" "}
          {suggestions.not_supported.length === 1 ? "it" : "them"}.{" "}
          <Link href={`/resumes/${resumeId}/jobs/${jobId}/chat`}>Talk it through with the assistant</Link>
        </p>
      )}

      <div className={styles.exportBox}>
        <p role="status" aria-live="polite" className={styles.status}>
          {status}
        </p>
        {exportError && (
          <p role="alert" className={styles.error}>
            {exportError}
          </p>
        )}
        {pendingVersion ? (
          <div className={styles.warnings} aria-labelledby="export-warnings-heading">
            <p id="export-warnings-heading" className={styles.warningsHeading}>
              Before you download
            </p>
            <p>{warningsSummary(pendingVersion.export_warnings)}</p>
            <ul className={styles.warningsList}>
              {pendingVersion.export_warnings.map((warning) => (
                <li key={warning.block_id}>{warningDescription(warning, suggestions.suggestions)}</li>
              ))}
            </ul>
            <div className={styles.actions}>
              <button type="button" className="button button-primary" disabled={busy} onClick={confirmDespiteWarnings}>
                Download anyway
              </button>
              <button type="button" className="button" disabled={busy} onClick={cancelExport}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="button button-primary" disabled={busy} onClick={downloadTailoredResume}>
            {busy ? "Working…" : `Download tailored resume for ${company}`}
          </button>
        )}
      </div>

      <p className={styles.fineprint}>
        <Link href={`/resumes/${resumeId}/jobs/${jobId}/suggestions`}>Review each change individually instead</Link>
      </p>
    </div>
  );
}
