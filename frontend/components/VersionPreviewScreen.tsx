"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { ResumePreview } from "@/components/ResumePreview";
import { getResume, getVersion } from "@/lib/api";
import { messageFor } from "@/lib/errors";
import { applyChangesToTree, type ChangeEntry } from "@/lib/suggestions";
import type { Authorship, Resume, VersionResponse } from "@/lib/types";

import styles from "./VersionPreviewScreen.module.css";

interface Props {
  resumeId: string;
  versionId: string;
}

export function VersionPreviewScreen({ resumeId, versionId }: Props) {
  const [resume, setResume] = useState<Resume | null>(null);
  const [version, setVersion] = useState<VersionResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getResume(resumeId), getVersion(versionId)])
      .then(([loadedResume, loadedVersion]) => {
        if (!cancelled) {
          setResume(loadedResume);
          setVersion(loadedVersion);
        }
      })
      .catch((err) => !cancelled && setLoadError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, [resumeId, versionId]);

  if (loadError) {
    return (
      <p role="alert" className={styles.error}>
        {loadError} <Link href="/library">Back to the library</Link>
      </p>
    );
  }
  if (!resume || !version) return <p aria-live="polite">Loading the preview…</p>;

  const changes: Record<string, ChangeEntry> = Object.fromEntries(
    Object.entries(version.change_set).map(([bulletId, text]) => [
      bulletId,
      { text, author: (version.authorship[bulletId] ?? "ai") as Authorship },
    ]),
  );
  const changedBy: Record<string, Authorship> = Object.fromEntries(
    Object.entries(changes).map(([id, c]) => [id, c.author]),
  );
  const tree = applyChangesToTree(resume.tree, changes);

  return (
    <>
      <header className={styles.header}>
        <p>
          <Link href="/library">← Back to the library</Link>
        </p>
        <h1>Preview</h1>
        <p className={styles.muted}>A read-only view of this tailored version. Download it to keep a copy.</p>
      </header>
      <div className={styles.previewBox}>
        <ResumePreview tree={tree} changedBy={changedBy} />
      </div>
    </>
  );
}
