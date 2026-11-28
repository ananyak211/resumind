"use client";

import { type DragEvent, type FormEvent, useRef, useState } from "react";

import { UploadIcon } from "@/components/UploadIcon";
import { uploadResume } from "@/lib/api";
import { checkFileBeforeUpload, messageFor } from "@/lib/errors";
import type { Resume } from "@/lib/types";

import styles from "./UploadForm.module.css";

export function UploadForm({ onUploaded }: { onUploaded: (resume: Resume) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draggingOver, setDraggingOver] = useState(false);

  function fail(message: string) {
    setError(message);
    setBusy(false);
    inputRef.current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = inputRef.current?.files?.[0];
    if (!file) return fail("Choose a .docx or .pdf file to upload.");
    const problem = checkFileBeforeUpload(file);
    if (problem) return fail(problem);

    setError(null);
    setBusy(true);
    try {
      onUploaded(await uploadResume(file));
    } catch (err) {
      fail(messageFor(err));
    }
  }

  // The native file input is the actual drop target (it covers the whole box), so the
  // browser fills it in on drop by itself; this just drives the dashed border's hover state.
  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDraggingOver(true);
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <label className={styles.label} htmlFor="resume-file">
        Resume file
      </label>
      <p id="resume-file-hint" className={styles.hint}>
        A Word .docx or PDF file, up to 5 MB. Your original file is never changed. A PDF is converted to .docx on upload.
      </p>

      <div
        className={`${styles.dropzone} ${draggingOver ? styles.dropzoneActive : ""}`}
        onDragOver={handleDragOver}
        onDragLeave={() => setDraggingOver(false)}
        onDrop={() => setDraggingOver(false)}
      >
        <UploadIcon className={styles.icon} />
        <p className={styles.dropText}>
          {fileName ? (
            <span className={styles.fileName}>{fileName}</span>
          ) : (
            <>
              Drag and drop your resume, or <span className={styles.browse}>browse files</span>
            </>
          )}
        </p>
        <p className={styles.dropMeta}>{fileName ? "Click or drop to choose a different file" : "DOCX or PDF · up to 5 MB"}</p>
        <input
          ref={inputRef}
          id="resume-file"
          name="file"
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.pdf,application/pdf"
          aria-describedby={error ? "resume-file-hint resume-file-error" : "resume-file-hint"}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setFileName(e.target.files?.[0]?.name ?? null);
            setError(null);
          }}
          disabled={busy}
          className={styles.input}
        />
      </div>

      {error && (
        <p id="resume-file-error" role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <button type="submit" className="button button-primary" disabled={busy} aria-disabled={busy}>
        {busy ? "Uploading…" : "Upload and review"}
      </button>
    </form>
  );
}
