"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import { StatementField } from "@/components/StatementField";
import {
  editRequirements,
  getEvidence,
  saveStatement,
  startEvidence,
  startSuggestions,
  waitForTask,
} from "@/lib/api";
import { messageFor } from "@/lib/errors";
import {
  type EvidenceItem,
  type EvidenceStatus,
  type EvidenceView,
  MAX_REQUIREMENT_CHARACTERS,
  type RequirementCategory,
  type SuggestionsResult,
} from "@/lib/types";

import styles from "./RequirementsScreen.module.css";

const GROUPS: { status: EvidenceStatus; title: string; description: string }[] = [
  { status: "matched", title: "Matched", description: "Your resume already says this." },
  {
    status: "rephrasable",
    title: "Rephrasable",
    description: "Your resume describes this in other words. We can suggest wording that uses the job's terms.",
  },
  {
    status: "not_supported",
    title: "Not supported",
    description: "We couldn't find this in your resume, so we won't suggest anything for it.",
  },
  { status: "unchecked", title: "Not checked yet", description: "Added since we last compared the job with your resume." },
];

const CATEGORY_LABELS: Record<RequirementCategory, string> = {
  required: "Required",
  preferred: "Nice to have",
  responsibility: "Responsibility",
  tool: "Tool",
  added: "Added by you",
};

interface Props {
  resumeId: string;
  jobId: string;
  pollIntervalMs?: number;
  /** Called once suggestions have been generated, so the caller can move to the review screen. */
  onSuggestionsReady: () => void;
}

export function RequirementsScreen({ resumeId, jobId, pollIntervalMs, onSuggestionsReady }: Props) {
  const [view, setView] = useState<EvidenceView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);

  const remap = useCallback(async () => {
    const accepted = await startEvidence(resumeId, jobId);
    setView(await waitForTask<EvidenceView>(accepted, { intervalMs: pollIntervalMs }));
  }, [resumeId, jobId, pollIntervalMs]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await getEvidence(resumeId, jobId);
        if (cancelled) return;
        setView(loaded);
        if (!loaded.mapped) {
          setStatus("Checking each requirement against your resume…");
          await remap();
          if (!cancelled) setStatus("");
        }
      } catch (err) {
        if (!cancelled) setLoadError(messageFor(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resumeId, jobId, remap]);

  useEffect(() => {
    if (focusId) document.getElementById(focusId)?.focus();
  }, [view, focusId]);

  /** Run one change; announce it and move focus once the new view is shown. */
  async function act(work: () => Promise<void>, announcement: string, nextFocus: string | null = null): Promise<boolean> {
    setBusy(true);
    setError(null);
    setStatus("Saving…");
    try {
      await work();
      setStatus(announcement);
      setFocusId(nextFocus);
      return true;
    } catch (err) {
      setStatus("");
      setError(messageFor(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const reload = async () => setView(await getEvidence(resumeId, jobId));

  if (loadError) {
    return (
      <p role="alert" className={styles.error}>
        {loadError}
      </p>
    );
  }
  if (!view) return <p aria-live="polite">Loading the job&apos;s requirements…</p>;

  const unchecked = view.items.some((item) => item.status === "unchecked");
  return (
    <>
      <header className={styles.header}>
        <h1>What the job asks for</h1>
        <p>
          Remove anything that doesn&apos;t matter for this application, and add anything we missed. We only
          suggest changes for requirements your resume supports.
        </p>
      </header>

      <p role="status" aria-live="polite" className={styles.status}>
        {status}
      </p>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      {GROUPS.map((group) => {
        const items = view.items.filter((item) => item.status === group.status);
        if (items.length === 0) return null;
        const headingId = `group-${group.status}`;
        return (
          <section key={group.status} aria-labelledby={headingId} className={styles.group}>
            <h2 id={headingId} tabIndex={-1} className={styles.groupTitle}>
              {group.title} ({items.length})
            </h2>
            <p className={styles.muted}>{group.description}</p>
            {group.status === "not_supported" && (
              <p className={styles.muted}>
                <Link href={`/resumes/${resumeId}/jobs/${jobId}/chat`}>Talk these through with the assistant</Link>
              </p>
            )}
            <ul className={styles.items}>
              {items.map((item) => (
                <RequirementCard
                  key={item.requirement.id}
                  item={item}
                  busy={busy}
                  onRemove={() =>
                    act(
                      async () => {
                        await editRequirements(jobId, { remove: [item.requirement.id] });
                        await reload();
                      },
                      `Removed “${item.requirement.text}”.`,
                      items.length > 1 ? headingId : "add-requirement",
                    )
                  }
                  onSaveStatement={(requirementId, text) =>
                    act(
                      async () => setView(await saveStatement(resumeId, jobId, requirementId, text)),
                      text.trim() ? "Your words are saved." : "Your words were removed.",
                      `statement-${requirementId}`,
                    )
                  }
                />
              ))}
            </ul>
          </section>
        );
      })}

      <AddRequirement
        busy={busy}
        onAdd={(text) =>
          act(
            async () => {
              await editRequirements(jobId, { add: [text] });
              await reload();
            },
            `Added “${text.trim()}”. Check it against your resume when you're ready.`,
            "add-requirement",
          )
        }
      />

      <div className={styles.actions}>
        {unchecked && (
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => act(remap, "Checked the new requirements against your resume.", "group-matched")}
          >
            Check new requirements against my resume
          </button>
        )}
        <button
          type="button"
          className="button button-primary"
          disabled={busy}
          onClick={async () => {
            const ok = await act(async () => {
              const accepted = await startSuggestions(resumeId, jobId);
              await waitForTask<SuggestionsResult>(accepted, { intervalMs: pollIntervalMs });
            }, "Suggestions are ready.");
            if (ok) onSuggestionsReady();
          }}
        >
          Generate suggestions
        </button>
      </div>
    </>
  );
}

function RequirementCard({
  item,
  busy,
  onRemove,
  onSaveStatement,
}: {
  item: EvidenceItem;
  busy: boolean;
  onRemove: () => void;
  onSaveStatement: (requirementId: string, text: string) => void;
}) {
  const textId = `requirement-${item.requirement.id}`;
  return (
    <li className={styles.card}>
      <div className={styles.cardHeader}>
        <p id={textId} className={styles.requirement}>
          {item.requirement.text}
        </p>
        <span className={styles.tag}>{CATEGORY_LABELS[item.requirement.category]}</span>
        <button
          type="button"
          className={`button ${styles.remove}`}
          disabled={busy}
          aria-label={`Remove “${item.requirement.text}”`}
          onClick={onRemove}
        >
          Remove
        </button>
      </div>

      {item.supporting.length > 0 && (
        <div className={styles.evidence}>
          <p className={styles.evidenceLabel}>From your resume:</p>
          <ul>
            {item.supporting.map((line) => (
              <li key={line.bullet_id}>
                <q>{line.text}</q>
              </li>
            ))}
          </ul>
        </div>
      )}
      {item.reason && item.status !== "not_supported" && <p className={styles.muted}>{item.reason}</p>}
      {item.status === "not_supported" && <StatementField item={item} busy={busy} onSave={onSaveStatement} />}
    </li>
  );
}

function AddRequirement({ busy, onAdd }: { busy: boolean; onAdd: (text: string) => Promise<boolean> }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function reject(message: string) {
    setProblem(message);
    inputRef.current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return reject("Type a requirement before adding it.");
    if (trimmed.length > MAX_REQUIREMENT_CHARACTERS) {
      return reject(`Keep it under ${MAX_REQUIREMENT_CHARACTERS} characters.`);
    }
    setProblem(null);
    if (await onAdd(trimmed)) setText(""); // keep the text if the server refused it
  }

  return (
    <form className={styles.add} onSubmit={handleSubmit} noValidate>
      <label htmlFor="add-requirement">Add a requirement we missed</label>
      <div className={styles.addRow}>
        <input
          ref={inputRef}
          id="add-requirement"
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setProblem(null);
          }}
          aria-describedby={problem ? "add-requirement-error" : undefined}
          aria-invalid={problem ? true : undefined}
          disabled={busy}
          className={styles.addInput}
        />
        <button type="submit" className="button" disabled={busy}>
          Add
        </button>
      </div>
      {problem && (
        <p id="add-requirement-error" role="alert" className={styles.fieldError}>
          {problem}
        </p>
      )}
    </form>
  );
}
