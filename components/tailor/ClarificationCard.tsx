"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Clarification } from "@/lib/types";

interface Props {
  clarification: Clarification;
  onAnswer: (answer: { answered: false } | { answered: true; what: string; where: string; when: string; result?: string }) => void;
  busy?: boolean;
}

/** M4-19/M4-20/M4-22: one clarifying question card. "Yes" opens the short form (what, where,
 * when, result); "No" just records the answer and leaves the requirement Missing. */
export function ClarificationCard({ clarification, onAnswer, busy }: Props) {
  const [answeringYes, setAnsweringYes] = useState(false);
  const [what, setWhat] = useState("");
  const [where, setWhere] = useState("");
  const [when, setWhen] = useState("");
  const [result, setResult] = useState("");

  if (clarification.status !== "pending") {
    return (
      <div className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
        <p>{clarification.question}</p>
        <p className="mt-1 italic">{clarification.status === "answered_yes" ? "Answered: Yes" : "Answered: No"}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
      <p className="text-sm font-medium">{clarification.question}</p>

      {!answeringYes ? (
        <div className="flex gap-2">
          <Button type="button" size="sm" onClick={() => setAnsweringYes(true)} disabled={busy}>
            Yes
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => onAnswer({ answered: false })} disabled={busy}>
            No
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Input aria-label="What you did" placeholder="What did you do?" value={what} onChange={(e) => setWhat(e.target.value)} />
          <Input aria-label="Where" placeholder="Where (which role)?" value={where} onChange={(e) => setWhere(e.target.value)} />
          <Input aria-label="When" placeholder="When?" value={when} onChange={(e) => setWhen(e.target.value)} />
          <Input aria-label="Result (optional)" placeholder="Result (optional)" value={result} onChange={(e) => setResult(e.target.value)} />
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy || !what || !where || !when}
              onClick={() => onAnswer({ answered: true, what, where, when, result: result || undefined })}
            >
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAnsweringYes(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
