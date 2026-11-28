"use client";

import { useState } from "react";

import { type EvidenceItem, MAX_STATEMENT_CHARACTERS } from "@/lib/types";

import styles from "./RequirementsScreen.module.css";

/**
 * The user's own words for a requirement the resume does not support.
 * Nothing here is generated, prefilled or reworded by AI; it is saved exactly as typed.
 */
export function StatementField({
  item,
  busy,
  onSave,
}: {
  item: EvidenceItem;
  busy: boolean;
  onSave: (requirementId: string, text: string) => void;
}) {
  const saved = item.statement?.text ?? "";
  const [text, setText] = useState(saved);
  const fieldId = `statement-${item.requirement.id}`;
  const hintId = `${fieldId}-hint`;
  const tooLong = text.trim().length > MAX_STATEMENT_CHARACTERS;
  const unchanged = text.trim() === saved;

  return (
    <div className={styles.statement}>
      <label htmlFor={fieldId} className={styles.statementLabel}>
        Have you done this? Add it in your own words
      </label>
      <p id={hintId} className={styles.muted}>
        Optional. We save exactly what you write. AI never writes or rewords it.
      </p>
      <textarea
        id={fieldId}
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-describedby={hintId}
        aria-invalid={tooLong ? true : undefined}
        autoComplete="off"
        spellCheck
        disabled={busy}
        className={styles.statementInput}
      />
      {tooLong && (
        <p className={styles.fieldError}>Keep it under {MAX_STATEMENT_CHARACTERS} characters.</p>
      )}
      <div className={styles.statementActions}>
        <button
          type="button"
          className="button"
          disabled={busy || tooLong || unchanged}
          onClick={() => onSave(item.requirement.id, text)}
        >
          {saved && !text.trim() ? "Remove my words" : "Save my words"}
        </button>
        {saved && unchanged && <span className={styles.savedNote}>Saved. Written by you.</span>}
      </div>
    </div>
  );
}
