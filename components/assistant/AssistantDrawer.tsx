"use client";

import { MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  type AssistantProposedChange,
  ApiClientError,
  applyAssistantChange,
  clearAssistantChat,
  getAssistantHistory,
  sendAssistantMessage,
} from "@/lib/api-client";
import { QUICK_ACTIONS } from "@/lib/types/assistant";

interface Turn {
  id: string;
  role: "user" | "assistant";
  content: string;
  proposedChanges?: AssistantProposedChange[];
}

/**
 * Module 5, "Ask Resumind" (PRD §8): a right-side drawer available in the master editor and
 * the tailoring workspace. `onApplied` lets the host page refresh its own data after an accept
 * (a new master version, or a new suggestion on the tailor session).
 *
 * M5-7: the reply streams with a short status ("Reading your resume…", "Checking facts…") -
 * real server-sent events from POST /api/assistant (see that route's own comment for why the
 * structured, validated payload itself still lands as one atomic "done" event rather than
 * token-by-token).
 */
export function AssistantDrawer({
  contextType,
  contextId,
  onApplied,
}: {
  contextType: "resume" | "tailor_session";
  contextId: string;
  onApplied?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [usageThisMonth, setUsageThisMonth] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    getAssistantHistory(contextType, contextId)
      .then(({ messages, usage_this_month }) => {
        setTurns(messages.map((m) => ({ id: m.id, role: m.role, content: m.content })));
        setUsageThisMonth(usage_this_month);
      })
      .catch(() => {});
  }, [open, contextType, contextId]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    setStatus("Reading your resume…");
    setTurns((prev) => [...prev, { id: `local-${Date.now()}`, role: "user", content: text }]);
    setInstruction("");
    try {
      const result = await sendAssistantMessage(contextType, contextId, text, setStatus);
      setTurns((prev) => [...prev, { id: `local-${Date.now()}-a`, role: "assistant", content: result.reply, proposedChanges: result.proposed_changes }]);
      setUsageThisMonth((n) => (n ?? 0) + 1);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
      setStatus(null);
    }
  }

  async function accept(change: AssistantProposedChange) {
    setBusy(true);
    try {
      await applyAssistantChange(contextType, contextId, change);
      setTurns((prev) =>
        prev.map((turn) => ({
          ...turn,
          proposedChanges: turn.proposedChanges?.map((c) => (c.bullet_id === change.bullet_id && c.proposed === change.proposed ? { ...c, validation_status: "pass" as const } : c)),
        })),
      );
      onApplied?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not apply this change.");
    } finally {
      setBusy(false);
    }
  }

  function reject(change: AssistantProposedChange) {
    setTurns((prev) =>
      prev.map((turn) => ({
        ...turn,
        proposedChanges: turn.proposedChanges?.filter((c) => !(c.bullet_id === change.bullet_id && c.proposed === change.proposed)),
      })),
    );
  }

  async function clearChat() {
    await clearAssistantChat(contextType, contextId);
    setTurns([]);
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="icon" className="fixed right-4 bottom-4 z-40 rounded-full shadow-md lg:static lg:shadow-none">
          <MessageCircle className="size-4" />
          <span className="sr-only">Ask Resumind</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col gap-3 p-4 sm:max-w-md">
        <SheetHeader className="p-0">
          <div className="flex items-center justify-between">
            <SheetTitle>Ask Resumind</SheetTitle>
            <Button type="button" variant="ghost" size="sm" onClick={clearChat}>
              Clear chat
            </Button>
          </div>
          {usageThisMonth !== null && <p className="text-xs text-muted-foreground">{usageThisMonth} AI actions this month</p>}
        </SheetHeader>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_ACTIONS.map((action) => (
            <Button key={action.key} type="button" variant="outline" size="sm" disabled={busy} onClick={() => send(action.instruction)}>
              {action.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto">
          {turns.map((turn) => (
            <div key={turn.id} className={`flex flex-col gap-2 rounded-md p-2 text-sm ${turn.role === "user" ? "self-end bg-primary/10" : "bg-muted/50"}`}>
              <p className="whitespace-pre-wrap">{turn.content}</p>
              {turn.proposedChanges?.map((change) => (
                <div key={`${change.bullet_id}-${change.proposed}`} className="rounded border border-border bg-card p-2">
                  <p className="text-xs text-muted-foreground line-through">{change.original}</p>
                  <p>{change.proposed}</p>
                  {change.validation_status === "block" ? (
                    <p className="mt-1 text-xs text-danger">{change.validation_detail}</p>
                  ) : (
                    <div className="mt-1 flex gap-2">
                      <Button type="button" size="sm" disabled={busy} onClick={() => accept(change)}>
                        Accept
                      </Button>
                      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => reject(change)}>
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
          {busy && <p aria-live="polite" className="text-xs text-muted-foreground">{status ?? "Thinking…"}</p>}
        </div>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <Textarea
            aria-label="Message Resumind"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            rows={2}
            placeholder="Ask or instruct Resumind…"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(instruction);
              }
            }}
          />
          <Button type="button" disabled={busy || !instruction.trim()} onClick={() => send(instruction)}>
            Send
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
