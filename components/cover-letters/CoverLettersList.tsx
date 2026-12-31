"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { ApiClientError, listCoverLetters } from "@/lib/api-client";
import type { CoverLetter } from "@/lib/types";

export function CoverLettersList() {
  const [letters, setLetters] = useState<CoverLetter[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listCoverLetters()
      .then(({ cover_letters }) => setLetters(cover_letters))
      .catch((err) => setError(err instanceof ApiClientError ? err.message : "Could not load your cover letters."));
  }, []);

  if (error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }
  if (letters === null) return <p aria-live="polite">Loading…</p>;
  if (letters.length === 0) return <p className="text-sm text-muted-foreground">No cover letters yet.</p>;

  return (
    <ul className="flex flex-col gap-2">
      {letters.map((letter) => (
        <li key={letter.id} className="rounded-md border border-border p-3">
          <Link href={`/cover-letters/${letter.id}`} className="font-medium underline">
            {letter.tone ?? "Draft"} · {letter.length ?? ""}
          </Link>
          <p className="text-xs text-muted-foreground">{new Date(letter.created_at).toLocaleString()}</p>
        </li>
      ))}
    </ul>
  );
}
