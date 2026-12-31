"use client";

import { useState } from "react";

import { diffWords } from "@/lib/diff";
import { candidateText, type SuggestionDecision } from "@/lib/suggestions";
import type { Suggestion } from "@/lib/types";

import styles from "./SuggestionCard.module.css";

const STATUS_LABEL: Record<SuggestionDecision["status"], string> = {
  pending: "",
  accepted: "Accepted",
  edited: "Edited by you",
  rejected: "Rejected",
};

interface Props {
  suggestion: Suggestion;
  decision: SuggestionDecision;
  location: string | null;
  busy: boolean;
  onAccept: () => void;
  onEdit: (text: string) => void;
  onReject: () => void;
  onReset: () => void;
}

export function SuggestionCard({ suggestion, decision, location, busy, onAccept, onEdit, onReject, onReset }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const headingId = `suggestion-${suggestion.bullet_id}-heading`;
  const current = candidateText(suggestion, decision);
  const { left, right } = diffWords(suggestion.original, current);
  const rightLabel = decision.status === "edited" ? "Your edit (new)" : "AI suggestion (new)";

  function startEditing() {
    setDraft(current);
    setEditing(true);
  }

  function save() {
    const text = draft.trim();
    if (!text) return;
    onEdit(text);
    setEditing(false);
  }

  return (
    <li className={styles.card} data-status={decision.status}>
      <div className={styles.header}>
        <div>
          <p id={headingId} className={styles.requirement}>
            Supports: <strong>{suggestion.supporting_requirement}</strong>
          </p>
          {location && <p className={styles.location}>{location}</p>}
        </div>
        {decision.status !== "pending" && (
          <span className={styles.statusBadge} data-status={decision.status}>
            {STATUS_LABEL[decision.status]}
          </span>
        )}
      </div>

      {editing ? (
        <div className={styles.editBox}>
          <label htmlFor={`${suggestion.bullet_id}-edit`} className={styles.editLabel}>
            Your wording
          </label>
          <textarea
            id={`${suggestion.bullet_id}-edit`}
            className={styles.editInput}
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-describedby={headingId}
          />
          <div className={styles.actions}>
            <button type="button" className="button button-primary" disabled={!draft.trim()} onClick={save}>
              Save
            </button>
            <button type="button" className="button" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className={styles.diffGrid} aria-labelledby={headingId}>
            <div>
              <p className={styles.diffLabel}>Current wording (your resume)</p>
              <p className={styles.diffText}>
                {left.map((token, i) => (
                  <span key={i} className={token.changed ? styles.removed : undefined}>
                    {token.text}
                  </span>
                ))}
              </p>
            </div>
            <div>
              <p className={styles.diffLabel}>{rightLabel}</p>
              <p className={styles.diffText}>
                {right.map((token, i) => (
                  <span key={i} className={token.changed ? styles.added : undefined}>
                    {token.text}
                  </span>
                ))}
              </p>
            </div>
          </div>

          <p className={styles.reason}>{suggestion.reason}</p>

          <div className={styles.actions}>
            <button
              type="button"
              className="button button-primary"
              disabled={busy || decision.status === "accepted"}
              onClick={onAccept}
            >
              Accept
            </button>
            <button type="button" className="button" disabled={busy} onClick={startEditing}>
              Edit
            </button>
            <button
              type="button"
              className="button"
              disabled={busy || decision.status === "rejected"}
              onClick={onReject}
            >
              Reject
            </button>
            <button type="button" className="button" disabled={busy || decision.status === "pending"} onClick={onReset}>
              Reset
            </button>
          </div>
        </>
      )}
    </li>
  );
}
