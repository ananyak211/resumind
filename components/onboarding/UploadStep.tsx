"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ApiClientError, getResume, uploadResume } from "@/lib/api-client";

const MAX_BYTES = 5 * 1024 * 1024;
const POLL_INTERVAL_MS = 1500;
const POLL_TIMEOUT_MS = 20_000; // PRD M1: review screen within 15s at p90, with headroom

interface Props {
  onParsed: (resumeId: string) => void;
}

function quickCheck(file: File): string | null {
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension !== "docx" && extension !== "pdf") return "Only DOCX or PDF files are supported.";
  if (file.size > MAX_BYTES) return "This file is larger than 5 MB. Try a smaller copy.";
  if (file.size === 0) return "This file is empty.";
  return null;
}

export function UploadStep({ onParsed }: Props) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    const quickError = quickCheck(file);
    if (quickError) return setError(quickError);

    setError(null);
    setBusy(true);
    setStatus("Uploading…");
    try {
      const { id } = await uploadResume(file);
      setStatus("Reading your resume…");
      await pollUntilParsed(id);
      onParsed(id);
    } catch (err) {
      setStatus("");
      setError(err instanceof ApiClientError ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function pollUntilParsed(resumeId: string): Promise<void> {
    const deadline = Date.now() + POLL_TIMEOUT_MS;
    for (;;) {
      const { resume } = await getResume(resumeId);
      if (resume.parse_status === "ready") return;
      if (resume.parse_status === "failed") {
        const parseError = resume.parse_error as { message?: string } | null;
        throw new Error(parseError?.message ?? "This file could not be read.");
      }
      if (Date.now() > deadline) throw new Error("This is taking longer than expected. Try again.");
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file) void handleFile(file);
        }}
        className={`flex flex-col items-center justify-center gap-3 rounded-[10px] border-2 border-dashed p-10 text-center transition-colors ${
          dragging ? "border-primary bg-primary/5" : "border-border"
        }`}
      >
        <p className="font-medium">Drag and drop your resume here</p>
        <p className="text-sm text-muted-foreground">DOCX recommended, PDF supported · max 5 MB</p>
        <Button type="button" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
          Choose a file
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept=".docx,.pdf"
          aria-label="Upload resume"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
          }}
        />
      </div>

      {busy && (
        <div className="flex flex-col gap-2">
          <Progress value={status === "Uploading…" ? 30 : 70} />
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            {status}
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
