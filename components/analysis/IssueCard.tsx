"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { acceptIssueFix, answerIssueClarification, ApiClientError, dismissIssue, fixIssueWithAi } from "@/lib/api-client";
import { SEVERITY_POINTS } from "@/lib/analysis/types";
import type { AnalysisIssue } from "@/lib/types";

const SEVERITY_CLASS: Record<string, string> = {
  critical: "border-danger text-danger",
  important: "border-warning text-warning",
  minor: "border-border text-muted-foreground",
};

/** M3-4: severity, points, title, "What we found", "How to fix", and the four actions. */
export function IssueCard({ issue, onChanged }: { issue: AnalysisIssue; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState<string | null>(null);
  const [proposed, setProposed] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(issue.found ?? "");

  const points = SEVERITY_POINTS[issue.severity as keyof typeof SEVERITY_POINTS];
  const decided = issue.status !== "active";

  async function handleFixWithAi() {
    setBusy(true);
    setError(null);
    try {
      const result = await fixIssueWithAi(issue.id);
      if (result.needs_input) {
        setQuestion(result.question ?? null);
        setProposed(null);
      } else {
        setProposed(result.proposed ?? null);
        setQuestion(null);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not fix this with AI.");
    } finally {
      setBusy(false);
    }
  }

  async function submitAnswer() {
    setBusy(true);
    setError(null);
    try {
      const result = await answerIssueClarification(issue.id, answer);
      if (result.needs_input) {
        setQuestion(result.question ?? null);
      } else {
        setProposed(result.proposed ?? null);
        setQuestion(null);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not use that answer.");
    } finally {
      setBusy(false);
    }
  }

  async function accept(text?: string) {
    setBusy(true);
    setError(null);
    try {
      await acceptIssueFix(issue.id, text);
      onChanged();
      toast.success("Fixed");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not accept this fix.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function dismiss() {
    setBusy(true);
    try {
      await dismissIssue(issue.id);
      onChanged();
      toast.success("Dismissed");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not dismiss this issue.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`flex flex-col gap-2 rounded-[10px] border bg-white p-4 ${decided ? "opacity-70" : "border-border"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className={SEVERITY_CLASS[issue.severity]}>
          {issue.severity} · −{points}
        </Badge>
        {decided && (
          <Badge variant="secondary" className="capitalize">
            {issue.status}
          </Badge>
        )}
        <h3 className="font-display text-lg">{issue.title}</h3>
      </div>

      {issue.found && (
        <div>
          <p className="text-xs font-medium text-muted-foreground">What we found</p>
          <p className="text-sm italic">&ldquo;{issue.found}&rdquo;</p>
        </div>
      )}
      {issue.how_to_fix && (
        <div>
          <p className="text-xs font-medium text-muted-foreground">How to fix</p>
          <p className="text-sm">{issue.how_to_fix}</p>
        </div>
      )}

      {question && (
        <div className="flex flex-col gap-2 rounded-md bg-muted/50 p-2">
          <p className="text-sm">{question}</p>
          <div className="flex gap-2">
            <Textarea aria-label="Your answer" rows={2} value={answer} onChange={(e) => setAnswer(e.target.value)} />
            <Button type="button" size="sm" disabled={busy || !answer.trim()} onClick={submitAnswer}>
              Send
            </Button>
          </div>
        </div>
      )}

      {proposed && (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-white p-2">
          <p className="text-sm">{proposed}</p>
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={() => accept(proposed)}>
              Accept
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setProposed(null)}>
              Reject
            </Button>
          </div>
        </div>
      )}

      {editing && (
        <div className="flex flex-col gap-2">
          <Textarea aria-label="Your rewrite" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={busy || !draft.trim()} onClick={() => accept(draft)}>
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {!decided && !question && !proposed && !editing && (
        <div className="flex flex-wrap gap-2">
          {issue.bullet_id && (
            <Button type="button" size="sm" disabled={busy} onClick={handleFixWithAi}>
              Fix with AI
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => (issue.bullet_id ? setEditing(true) : accept())}>
            {issue.bullet_id ? "Edit myself" : "I already fixed this"}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={dismiss}>
            Dismiss
          </Button>
        </div>
      )}
    </div>
  );
}
