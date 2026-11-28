"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { downloadVersion, duplicateVersion, listResumes, listVersions, setApplicationStatus } from "@/lib/api";
import { messageFor } from "@/lib/errors";
import { applyFilters, EMPTY_FILTERS, filterOptions, type LibraryFilters, roleLabel } from "@/lib/library";
import type { ApplicationStatus, LibraryVersion, ResumeSummary } from "@/lib/types";

import styles from "./ResumeLibrary.module.css";

export function ResumeLibrary() {
  const [resumes, setResumes] = useState<ResumeSummary[] | null>(null);
  const [versions, setVersions] = useState<LibraryVersion[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS);
  const [rowError, setRowError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busyRow, setBusyRow] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listResumes(), listVersions()])
      .then(([loadedResumes, loadedVersions]) => {
        if (cancelled) return;
        setResumes(loadedResumes);
        setVersions(loadedVersions);
      })
      .catch((err) => !cancelled && setLoadError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => (versions ? applyFilters(versions, filters) : []), [versions, filters]);
  const options = useMemo(() => filterOptions(versions ?? []), [versions]);

  async function handleDuplicate(version: LibraryVersion) {
    setBusyRow(version.id);
    setRowError(null);
    setStatus("Duplicating…");
    try {
      const copy = await duplicateVersion(version.id);
      const row: LibraryVersion = {
        id: copy.id,
        resume_id: copy.resume_id,
        resume_filename: version.resume_filename,
        job_id: copy.job_id,
        company: version.company,
        role_title: version.role_title,
        accepted_changes: Object.keys(copy.change_set).length,
        application_status: copy.application_status,
        locked: copy.locked,
        download_url: copy.download_url,
        created_at: copy.created_at,
      };
      setVersions((current) => (current ? [row, ...current] : current));
      setStatus(`Duplicated the version for ${version.company}.`);
    } catch (err) {
      setStatus("");
      setRowError(messageFor(err));
    } finally {
      setBusyRow(null);
    }
  }

  async function handleDownload(version: LibraryVersion) {
    setBusyRow(version.id);
    setRowError(null);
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
      setRowError(messageFor(err));
    } finally {
      setBusyRow(null);
    }
  }

  async function handleApplicationToggle(version: LibraryVersion) {
    if (version.locked) return; // the toggle isn't rendered once locked; this is just defense in depth
    const next: ApplicationStatus = version.application_status === "submitted" ? "none" : "submitted";
    setBusyRow(version.id);
    setRowError(null);
    setStatus("Working…");
    try {
      const updated = await setApplicationStatus(version.id, next);
      setVersions((current) =>
        current
          ? current.map((v) =>
              v.id === version.id ? { ...v, application_status: updated.application_status, locked: updated.locked } : v,
            )
          : current,
      );
      setStatus(
        next === "submitted"
          ? `Linked the ${version.company} version to an application.`
          : `Unlinked the ${version.company} version from an application.`,
      );
    } catch (err) {
      setStatus("");
      setRowError(messageFor(err));
    } finally {
      setBusyRow(null);
    }
  }

  if (loadError) {
    return (
      <p role="alert" className={styles.error}>
        {loadError}
      </p>
    );
  }
  if (!resumes || !versions) return <p aria-live="polite">Loading your resume library…</p>;

  return (
    <>
      <header className={styles.header}>
        <h1>Resume Library</h1>
        <p>Your master resume, and every version you&apos;ve tailored for a job.</p>
      </header>

      {resumes.length > 0 && (
        <section aria-labelledby="master-resumes-heading" className={styles.section}>
          <h2 id="master-resumes-heading" className={styles.sectionTitle}>
            Master resume{resumes.length > 1 ? "s" : ""}
          </h2>
          <ul className={styles.masterList}>
            {resumes.map((resume) => (
              <li key={resume.id} className={styles.masterRow}>
                <span>{resume.filename}</span>
                <span className={styles.actions}>
                  <Link href={`/resumes/${resume.id}/jobs/new`} className="button">
                    Open
                  </Link>
                  <Link href={`/resumes/${resume.id}/roles`} className="button">
                    Roles
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="versions-heading" className={styles.section}>
        <h2 id="versions-heading" className={styles.sectionTitle}>
          Tailored versions ({filtered.length} of {versions.length})
        </h2>

        <div className={styles.filters}>
          <label htmlFor="library-search" className={styles.visuallyHidden}>
            Search by company or role
          </label>
          <input
            id="library-search"
            type="text"
            placeholder="Search by company or role…"
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            className={styles.search}
          />
          <label htmlFor="library-company-filter" className={styles.visuallyHidden}>
            Filter by company
          </label>
          <select
            id="library-company-filter"
            value={filters.company}
            onChange={(e) => setFilters((f) => ({ ...f, company: e.target.value }))}
          >
            <option value="">All companies</option>
            {options.companies.map((company) => (
              <option key={company} value={company}>
                {company}
              </option>
            ))}
          </select>
          <label htmlFor="library-role-filter" className={styles.visuallyHidden}>
            Filter by role
          </label>
          <select
            id="library-role-filter"
            value={filters.role}
            onChange={(e) => setFilters((f) => ({ ...f, role: e.target.value }))}
          >
            <option value="">All roles</option>
            {options.roles.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
          {(filters.search || filters.company || filters.role) && (
            <button type="button" className="button" onClick={() => setFilters(EMPTY_FILTERS)}>
              Clear filters
            </button>
          )}
        </div>

        <p role="status" aria-live="polite" className={styles.status}>
          {status}
        </p>
        {rowError && (
          <p role="alert" className={styles.error}>
            {rowError}
          </p>
        )}

        {versions.length === 0 ? (
          <p className={styles.muted}>
            No tailored versions yet. <Link href="/app">Upload a resume</Link> to get started.
          </p>
        ) : filtered.length === 0 ? (
          <p className={styles.muted}>No versions match your search or filters.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className={styles.visuallyHidden}>Tailored resume versions</caption>
              <thead>
                <tr>
                  <th scope="col">Company</th>
                  <th scope="col">Role</th>
                  <th scope="col">Date</th>
                  <th scope="col">Accepted changes</th>
                  <th scope="col">Application</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((version) => (
                  <tr key={version.id}>
                    <th scope="row">
                      {version.company}
                      {version.locked && (
                        <span
                          className={styles.lockIcon}
                          role="img"
                          aria-label="Locked: linked to a submitted application"
                          title="Locked: linked to a submitted application. Duplicate it to make changes."
                        >
                          🔒
                        </span>
                      )}
                    </th>
                    <td>{roleLabel(version)}</td>
                    <td>{new Date(version.created_at).toLocaleDateString()}</td>
                    <td>{version.accepted_changes}</td>
                    <td>
                      {version.locked ? (
                        <span
                          className={`${styles.statusBadge} ${styles.linked} ${styles.lockedBadge}`}
                          title="Locked: duplicate this version to make changes."
                        >
                          🔒 Locked · Linked to application
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={`${styles.statusBadge} ${version.application_status === "submitted" ? styles.linked : ""}`}
                          disabled={busyRow === version.id}
                          onClick={() => handleApplicationToggle(version)}
                          aria-pressed={version.application_status === "submitted"}
                        >
                          {version.application_status === "submitted" ? "Linked to application" : "Not linked"}
                        </button>
                      )}
                    </td>
                    <td>
                      <div className={styles.actions}>
                        <Link
                          href={`/resumes/${version.resume_id}/jobs/${version.job_id}/versions/${version.id}/preview`}
                          className="button"
                        >
                          Preview
                        </Link>
                        <button
                          type="button"
                          className="button"
                          disabled={busyRow === version.id}
                          onClick={() => handleDownload(version)}
                        >
                          Download
                        </button>
                        <button
                          type="button"
                          className="button"
                          disabled={busyRow === version.id}
                          onClick={() => handleDuplicate(version)}
                        >
                          Duplicate
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
