"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { ResumePreview } from "@/components/ResumePreview";
import { SuggestionCard } from "@/components/SuggestionCard";
import { createVersion, downloadVersion, getResume, getSuggestions } from "@/lib/api";
import { messageFor } from "@/lib/errors";
import {
  applyChangesToTree,
  decisionCounts,
  decisionFor,
  type Decisions,
  initialDecisions,
  resolvedChanges,
} from "@/lib/suggestions";
import type { Authorship, Resume, SuggestionsResult, VersionResponse } from "@/lib/types";
import { warningDescription, warningsSummary } from "@/lib/versionWarnings";

import styles from "./SuggestionsReviewScreen.module.css";

interface Props {
  resumeId: string;
  jobId: string;
}

export function SuggestionsReviewScreen({ resumeId, jobId }: Props) {
  const [resume, setResume] = useState<Resume | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionsResult | null>(null);
  const [decisions, setDecisions] = useState<Decisions>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [exportError, setExportError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState<VersionResponse | null>(null);
  // A version the writer just created but that had format warnings, awaiting the user's
  // confirm-or-cancel before it becomes the one offered for download.
  const [pendingVersion, setPendingVersion] = useState<VersionResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getResume(resumeId), getSuggestions(resumeId, jobId)])
      .then(([loadedResume, loadedSuggestions]) => {
        if (cancelled) return;
        setResume(loadedResume);
        setSuggestions(loadedSuggestions);
        setDecisions(initialDecisions(loadedSuggestions.suggestions));
      })
      .catch((err) => !cancelled && setLoadError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, [resumeId, jobId]);

  function decide(bulletId: string, decision: Decisions[string]) {
    setDecisions((current) => ({ ...current, [bulletId]: decision }));
    clearExportedVersion(); // an exported version no longer reflects the current decisions
  }

  function clearExportedVersion() {
    setVersion(null);
    setPendingVersion(null);
  }

  /** Bulk actions only touch suggestions still awaiting a decision, so they never undo an
   * edit or an earlier individual accept/reject. */
  function decideAllPending(status: "accepted" | "rejected") {
    if (!suggestions) return;
    setDecisions((current) => {
      const next = { ...current };
      for (const suggestion of suggestions.suggestions) {
        if (decisionFor(current, suggestion.bullet_id).status === "pending") {
          next[suggestion.bullet_id] = { status };
        }
      }
      return next;
    });
    clearExportedVersion();
  }

  if (loadError) {
    return (
      <p role="alert" className={styles.error}>
        {loadError}{" "}
        <Link href={`/resumes/${resumeId}/jobs/${jobId}`}>Back to requirements</Link>
      </p>
    );
  }
  if (!resume || !suggestions) return <p aria-live="polite">Loading your suggestions…</p>;

  const changes = resolvedChanges(suggestions.suggestions, decisions);
  const changedBy: Record<string, Authorship> = Object.fromEntries(
    Object.entries(changes).map(([id, c]) => [id, c.author]),
  );
  const previewTree = applyChangesToTree(resume.tree, changes);
  const counts = decisionCounts(suggestions.suggestions, decisions);

  async function exportVersion() {
    setBusy(true);
    setExportError(null);
    setStatus("Exporting…");
    try {
      const changeTexts = Object.fromEntries(Object.entries(changes).map(([id, c]) => [id, c.text]));
      const authorship = Object.fromEntries(Object.entries(changes).map(([id, c]) => [id, c.author]));
      const created = await createVersion({ resume_id: resumeId, job_id: jobId, changes: changeTexts, authorship });
      if (created.export_warnings.length > 0) {
        // The writer applied what it safely could; let the user see what didn't make it
        // in before they download, rather than surprising them with a file that differs
        // from what the preview showed.
        setPendingVersion(created);
        setStatus("");
      } else {
        setVersion(created);
        setStatus("Your tailored resume is ready to download.");
      }
    } catch (err) {
      setStatus("");
      setExportError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  function confirmDespiteWarnings() {
    if (!pendingVersion) return;
    setVersion(pendingVersion);
    setPendingVersion(null);
    setStatus("Your tailored resume is ready to download.");
  }

  function cancelExport() {
    // The version the writer created stays on the server (rule 3/5: versions are never
    // edited or deleted), it's simply never offered for download here.
    setPendingVersion(null);
    setStatus("Export cancelled. Change your decisions above and export again when you're ready.");
  }

  async function download() {
    if (!version) return;
    setBusy(true);
    setExportError(null);
    try {
      const { url, filename } = await downloadVersion(version.id);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setExportError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.layout}>
      <div className={styles.column}>
        <header className={styles.header}>
          <h1>Review your suggestions</h1>
          <p>
            Accept the wording you want, edit anything that isn&apos;t quite right in your own words, or reject what
            you don&apos;t want to use.
          </p>
          {suggestions.suggestions.length === 0 ? (
            <p className={styles.muted}>No suggestions were generated for this resume and job.</p>
          ) : (
            <p className={styles.counts}>
              {counts.accepted} accepted · {counts.edited} edited · {counts.rejected} rejected · {counts.pending}{" "}
              not yet reviewed
            </p>
          )}
        </header>

        {suggestions.suggestions.length > 0 && (
          <div className={styles.bulkActions}>
            <button type="button" className="button" disabled={busy} onClick={() => decideAllPending("accepted")}>
              Accept all
            </button>
            <button type="button" className="button" disabled={busy} onClick={() => decideAllPending("rejected")}>
              Reject all
            </button>
          </div>
        )}

        <ul className={styles.list}>
          {suggestions.suggestions.map((suggestion) => (
            <SuggestionCard
              key={suggestion.bullet_id}
              suggestion={suggestion}
              decision={decisionFor(decisions, suggestion.bullet_id)}
              busy={busy}
              onAccept={() => decide(suggestion.bullet_id, { status: "accepted" })}
              onEdit={(text) => decide(suggestion.bullet_id, { status: "edited", text })}
              onReject={() => decide(suggestion.bullet_id, { status: "rejected" })}
              onReset={() => decide(suggestion.bullet_id, { status: "pending" })}
            />
          ))}
        </ul>

        <div className={styles.exportBox}>
          <p className={styles.disclaimer}>Only keep changes that are true for you.</p>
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
          ) : version ? (
            <button type="button" className="button button-primary" disabled={busy} onClick={download}>
              Download tailored resume
            </button>
          ) : (
            <button type="button" className="button button-primary" disabled={busy} onClick={exportVersion}>
              Export tailored resume
            </button>
          )}
        </div>
      </div>

      <aside className={styles.previewColumn} aria-label="Live resume preview">
        <h2 className={styles.previewTitle}>Preview</h2>
        <div className={styles.previewBox}>
          <ResumePreview tree={previewTree} changedBy={changedBy} />
        </div>
      </aside>
    </div>
  );
}
