"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiClientError, confirmResumeReview, getResume, getResumeFacts } from "@/lib/api-client";
import type { Entry, ParseWarning, ResumeContent } from "@/lib/types/resume-content";

interface Props {
  resumeId: string;
  onConfirmed: () => void;
}

interface Fact {
  bullet_id: string;
  type: string;
  value: string;
}

function warningsFor(warnings: ParseWarning[], entryId?: string): ParseWarning[] {
  return warnings.filter((w) => w.entry_id === entryId);
}

export function ReviewStep({ resumeId, onConfirmed }: Props) {
  const [content, setContent] = useState<ResumeContent | null>(null);
  const [facts, setFacts] = useState<Fact[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getResume(resumeId), getResumeFacts(resumeId)])
      .then(([{ version }, { facts: loadedFacts }]) => {
        if (cancelled) return;
        if (!version) throw new Error("This resume is still being read.");
        setContent(version.content as ResumeContent);
        setFacts(loadedFacts);
      })
      .catch((err) => !cancelled && setLoadError(err instanceof ApiClientError ? err.message : "Could not load this resume."));
    return () => {
      cancelled = true;
    };
  }, [resumeId]);

  function updateEntry(sectionId: string, entryId: string, patch: Partial<Entry>) {
    setContent((current) => {
      if (!current) return current;
      return {
        ...current,
        sections: current.sections.map((s) =>
          s.id !== sectionId
            ? s
            : { ...s, entries: s.entries.map((e) => (e.id === entryId ? { ...e, ...patch } : e)) },
        ),
      };
    });
  }

  function updateBulletText(sectionId: string, entryId: string, bulletId: string, text: string) {
    setContent((current) => {
      if (!current) return current;
      return {
        ...current,
        sections: current.sections.map((s) =>
          s.id !== sectionId
            ? s
            : {
                ...s,
                entries: s.entries.map((e) =>
                  e.id !== entryId
                    ? e
                    : { ...e, bullets: e.bullets.map((b) => (b.id === bulletId ? { ...b, text } : b)) },
                ),
              },
        ),
      };
    });
  }

  async function confirm() {
    if (!content) return;
    setBusy(true);
    setError(null);
    try {
      await confirmResumeReview(resumeId, content);
      onConfirmed();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save your corrections. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <p role="alert" className="text-sm text-danger">
        {loadError}
      </p>
    );
  }
  if (!content) {
    return (
      <p aria-live="polite" className="text-sm text-muted-foreground">
        Reading your resume…
      </p>
    );
  }

  const warnings = content.review_warnings ?? [];
  const factsByBullet = new Map<string, Fact[]>();
  for (const fact of facts) factsByBullet.set(fact.bullet_id, [...(factsByBullet.get(fact.bullet_id) ?? []), fact]);

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        Review what we found. Fields we weren&apos;t sure about are highlighted - correct anything that&apos;s wrong.
      </p>

      {content.sections.map((section) => (
        <section key={section.id} className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{section.heading}</h3>
          {section.entries.map((entry) => {
            const entryWarnings = warningsFor(warnings, entry.id);
            const dateWarning = entryWarnings.some((w) => w.field === "start");
            const orgWarning = entryWarnings.some((w) => w.field === "org");
            return (
              <div key={entry.id} className="flex flex-col gap-2 rounded-[10px] border border-border bg-white p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Input
                    aria-label="Title"
                    value={entry.title}
                    onChange={(e) => updateEntry(section.id, entry.id, { title: e.target.value })}
                  />
                  <Input
                    aria-label="Organisation"
                    value={entry.org}
                    data-low-confidence={orgWarning || undefined}
                    className={orgWarning ? "border-warning" : undefined}
                    onChange={(e) => updateEntry(section.id, entry.id, { org: e.target.value })}
                  />
                  <Input
                    aria-label="Start date"
                    value={entry.start}
                    data-low-confidence={dateWarning || undefined}
                    className={dateWarning ? "border-warning" : undefined}
                    onChange={(e) => updateEntry(section.id, entry.id, { start: e.target.value })}
                  />
                  <Input
                    aria-label="End date"
                    value={entry.end}
                    onChange={(e) => updateEntry(section.id, entry.id, { end: e.target.value })}
                  />
                </div>
                {entry.bullets.map((bullet) => (
                  <div key={bullet.id} className="flex flex-col gap-1">
                    <Input
                      aria-label="Bullet"
                      value={bullet.text}
                      onChange={(e) => updateBulletText(section.id, entry.id, bullet.id, e.target.value)}
                    />
                    {(factsByBullet.get(bullet.id)?.length ?? 0) > 0 && (
                      <p className="text-xs text-muted-foreground">
                        What we&apos;ll treat as true:{" "}
                        {factsByBullet
                          .get(bullet.id)!
                          .map((f) => f.value)
                          .join(", ")}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </section>
      ))}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="button" disabled={busy} onClick={confirm}>
        {busy ? "Saving…" : "Looks right"}
      </Button>
    </div>
  );
}
