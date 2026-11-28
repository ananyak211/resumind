"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { getRecommendedTitles, startRecommendTitles, waitForTask } from "@/lib/api";
import { ApiError, messageFor } from "@/lib/errors";
import type { FitBand, TitleRecommendation, TitleRecommendations } from "@/lib/types";

import styles from "./RolesForYouScreen.module.css";

const BANDS: { band: FitBand; description: string }[] = [
  { band: "Strong", description: "Your resume shows most of what these roles typically need." },
  { band: "Good", description: "Solid overlap with your resume, with some gaps." },
  { band: "Explore", description: "A believable direction, worth looking into." },
];

interface Props {
  resumeId: string;
  pollIntervalMs?: number;
}

export function RolesForYouScreen({ resumeId, pollIntervalMs }: Props) {
  const [result, setResult] = useState<TitleRecommendations | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const generate = useCallback(async () => {
    setStatus("Looking at your resume for roles that fit…");
    const accepted = await startRecommendTitles(resumeId);
    setResult(await waitForTask<TitleRecommendations>(accepted, { intervalMs: pollIntervalMs }));
    setStatus("");
  }, [resumeId, pollIntervalMs]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await getRecommendedTitles(resumeId);
        if (!cancelled) setResult(loaded);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === "no_recommendations") {
          try {
            await generate();
          } catch (genErr) {
            if (!cancelled) setLoadError(messageFor(genErr));
          }
        } else {
          setLoadError(messageFor(err));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resumeId, generate]);

  if (loadError) {
    return (
      <p role="alert" className={styles.error}>
        {loadError}
      </p>
    );
  }
  if (!result) {
    return (
      <p aria-live="polite" role="status">
        {status || "Loading…"}
      </p>
    );
  }

  const byBand = (band: FitBand) => result.titles.filter((t) => t.band === band);

  return (
    <>
      <header className={styles.header}>
        <h1>Roles for you</h1>
        <p>Job titles your resume supports, based only on what&apos;s already in it.</p>
      </header>

      {result.titles.length === 0 ? (
        <p className={styles.muted}>
          We couldn&apos;t find roles with enough support in this resume yet. Add more detail to your experience and
          try again.
        </p>
      ) : (
        BANDS.map(({ band, description }) => {
          const titles = byBand(band);
          if (titles.length === 0) return null;
          const headingId = `band-${band}`;
          return (
            <section key={band} aria-labelledby={headingId} className={styles.group}>
              <h2 id={headingId} className={styles.groupTitle}>
                {band} fit ({titles.length})
              </h2>
              <p className={styles.muted}>{description}</p>
              <ul className={styles.list}>
                {titles.map((title) => (
                  <RoleCard key={title.title} resumeId={resumeId} title={title} />
                ))}
              </ul>
            </section>
          );
        })
      )}
    </>
  );
}

function RoleCard({ resumeId, title }: { resumeId: string; title: TitleRecommendation }) {
  return (
    <li className={styles.card}>
      <div className={styles.cardHeader}>
        <p className={styles.title}>{title.title}</p>
        {title.stretch && <span className={styles.stretchBadge}>Stretch role</span>}
      </div>

      <div className={styles.evidence}>
        <p className={styles.evidenceLabel}>From your resume:</p>
        <ul>
          {title.supporting.map((line) => (
            <li key={line.bullet_id}>
              <q>{line.text}</q>
            </li>
          ))}
        </ul>
      </div>

      {title.gaps.length > 0 && (
        <div className={styles.gaps}>
          <p className={styles.evidenceLabel}>Worth building up:</p>
          <ul>
            {title.gaps.map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        </div>
      )}

      <Link href={`/resumes/${resumeId}/jobs/new`} className="button button-primary">
        Find a job description for this role
      </Link>
    </li>
  );
}
