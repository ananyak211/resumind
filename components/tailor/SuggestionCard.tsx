"use client";

import { useState } from "react";

import { DiffText } from "@/components/tailor/DiffText";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Suggestion } from "@/lib/types";

interface Props {
  suggestion: Suggestion;
  onAccept: () => void;
  onReject: () => void;
  onEdit: (text: string) => void;
  onUndo: () => void;
  onRegenerate: (instruction?: string) => void;
  busy?: boolean;
  focused?: boolean;
}

/** M4-11/M4-12: one suggestion card - requirement, placement, original/proposed diff, cited
 * facts, reason, "Matches your resume" validator badge, and Accept/Edit/Reject/Undo. */
export function SuggestionCard({ suggestion, onAccept, onReject, onEdit, onUndo, onRegenerate, busy, focused }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(suggestion.proposed_text ?? "");

  const decided = suggestion.status !== "pending";
  const passed = (suggestion.validation as { status?: string } | null)?.status === "pass";
  const displayedText = suggestion.status === "edited" ? (suggestion.user_text ?? suggestion.proposed_text ?? "") : suggestion.proposed_text ?? "";

  return (
    <div
      className={`flex flex-col gap-3 rounded-[10px] border bg-white p-4 ${focused ? "border-primary ring-1 ring-primary" : "border-border"} ${decided ? "opacity-70" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {passed && (
            <Badge variant="outline" className="border-success text-success">
              Matches your resume
            </Badge>
          )}
          {decided && (
            <Badge variant="secondary" className="capitalize">
              {suggestion.status}
            </Badge>
          )}
        </div>
        {decided && (
          <Button type="button" variant="ghost" size="sm" onClick={onUndo} disabled={busy}>
            Undo
          </Button>
        )}
      </div>

      {editing ? (
        <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} />
      ) : (
        <DiffText original={suggestion.original_text} proposed={displayedText || suggestion.original_text} />
      )}

      {suggestion.reason && <p className="text-xs text-muted-foreground">{suggestion.reason}</p>}

      {!decided && !editing && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={onAccept} disabled={busy}>
            Accept <kbd className="ml-1 text-[10px] opacity-70">A</kbd>
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)} disabled={busy}>
            Edit <kbd className="ml-1 text-[10px] opacity-70">E</kbd>
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onReject} disabled={busy}>
            Reject <kbd className="ml-1 text-[10px] opacity-70">R</kbd>
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => onRegenerate()} disabled={busy}>
            Regenerate
          </Button>
        </div>
      )}

      {editing && (
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              onEdit(draft);
              setEditing(false);
            }}
            disabled={busy}
          >
            Save edit
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}
