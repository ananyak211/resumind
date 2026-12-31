"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { AssistantDrawer } from "@/components/assistant/AssistantDrawer";
import { ClarificationCard } from "@/components/tailor/ClarificationCard";
import { CoverageRing } from "@/components/tailor/CoverageRing";
import { RequirementsList } from "@/components/tailor/RequirementsList";
import { SuggestionCard } from "@/components/tailor/SuggestionCard";
import { TailoredPreview } from "@/components/tailor/TailoredPreview";
import { AiWait } from "@/components/ui/ai-wait";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  answerClarification,
  ApiClientError,
  decideSuggestion,
  finalizeTailorSession,
  getTailorSession,
  regenerateSuggestion,
} from "@/lib/api-client";
import type { MatchReport } from "@/lib/types/matching";

const POLL_MS = 2500;

type SessionData = Awaited<ReturnType<typeof getTailorSession>>;

/**
 * PRD 7.6: the tailoring workspace. Top: coverage ring + Save. Left: Requirements /
 * Suggestions / Questions tabs. Right: live preview with accepted changes highlighted.
 *
 * Simplification from the PRD's SSE-streamed cards: this polls GET /api/tailor-sessions/:id
 * every 2.5s while the session is pending/matching (see that route's own comment for why).
 */
export function TailorWorkspace({ sessionId }: { sessionId: string }) {
  const [data, setData] = useState<SessionData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"cards" | "preview">("cards");
  const [label, setLabel] = useState("");
  const [finalizeResult, setFinalizeResult] = useState<{ versionId: string; coverageBefore: number; coverageAfter: number } | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await getTailorSession(sessionId);
      setData(next);
      return next;
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load this tailoring session.");
      return null;
    }
  }, [sessionId]);

  useEffect(() => {
    let cancelled = false;
    async function tick() {
      const next = await refresh();
      if (cancelled) return;
      if (next && (next.session.status === "pending" || next.session.status === "matching")) {
        pollRef.current = setTimeout(tick, POLL_MS);
      }
    }
    tick();
    return () => {
      cancelled = true;
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, [refresh]);

  const matchReport = data?.session.match_report as MatchReport | null;
  const pendingSuggestions = data?.suggestions.filter((s) => s.status === "pending") ?? [];
  const focusedSuggestionId = pendingSuggestions[0]?.id ?? null;

  const act = useCallback(
    async (id: string, fn: () => Promise<unknown>) => {
      setBusyId(id);
      try {
        await fn();
        await refresh();
      } catch (err) {
        const message = err instanceof ApiClientError ? err.message : "Something went wrong.";
        setError(message);
        toast.error(message);
      } finally {
        setBusyId(null);
      }
    },
    [refresh],
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!focusedSuggestionId || busyId) return;
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key.toLowerCase() === "a") act(focusedSuggestionId, () => decideSuggestion(focusedSuggestionId, { status: "accepted" }));
      if (e.key.toLowerCase() === "r") act(focusedSuggestionId, () => decideSuggestion(focusedSuggestionId, { status: "rejected" }));
      // "e" (Edit) is left to the card's own Edit button - opening its textarea isn't a single
      // keyboard-only action, so the shortcut just focuses it rather than performing a decision.
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusedSuggestionId, busyId, act]);

  async function acceptAllValidated() {
    const targets = (data?.suggestions ?? []).filter(
      (s) => s.status === "pending" && (s.validation as { status?: string } | null)?.status === "pass",
    );
    for (const suggestion of targets) {
      await decideSuggestion(suggestion.id, { status: "accepted" });
    }
    await refresh();
  }

  async function finalize() {
    try {
      const result = await finalizeTailorSession(sessionId, label || undefined);
      setFinalizeResult({ versionId: result.version_id, coverageBefore: result.coverage_before, coverageAfter: result.coverage_after });
      await refresh();
      toast.success("Tailored version saved");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not save the tailored version.";
      setError(message);
      toast.error(message);
    }
  }

  if (error && !data) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }
  if (!data) return <AiWait>Reading the job…</AiWait>;

  if (data.session.status === "pending" || data.session.status === "matching") {
    return <AiWait>{data.session.status === "pending" ? "Reading the job…" : "Matching your experience…"}</AiWait>;
  }
  if (data.session.status === "failed") {
    return (
      <p role="alert" className="text-sm text-danger">
        This tailoring session failed to complete. Try starting a new one.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            {data.job?.title ?? "Role"} {data.job?.company ? `· ${data.job.company}` : ""}
          </h2>
          <CoverageRing before={matchReport?.coverage_before ?? 0} after={finalizeResult?.coverageAfter ?? matchReport?.coverage_after ?? null} />
        </div>
        <div className="flex items-center gap-2">
          {data.session.status !== "finalized" && (
            <>
              <Input aria-label="Version label" placeholder="Company – Role – date" value={label} onChange={(e) => setLabel(e.target.value)} />
              <Button type="button" onClick={finalize}>
                Save tailored version
              </Button>
            </>
          )}
          <AssistantDrawer contextType="tailor_session" contextId={sessionId} onApplied={refresh} />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {finalizeResult && (
        <p className="rounded-[10px] border border-success bg-success/10 p-3 text-sm">
          Saved. Coverage went from {finalizeResult.coverageBefore}% to {finalizeResult.coverageAfter}%.{" "}
          <Link href="/versions" className="font-medium underline">
            View in your version library
          </Link>
          .
        </p>
      )}

      <div className="flex gap-2 lg:hidden">
        <Button type="button" variant={mobileView === "cards" ? "default" : "outline"} size="sm" onClick={() => setMobileView("cards")}>
          Suggestions
        </Button>
        <Button type="button" variant={mobileView === "preview" ? "default" : "outline"} size="sm" onClick={() => setMobileView("preview")}>
          Preview
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[2fr_3fr]">
        <div className={mobileView === "preview" ? "hidden lg:block" : undefined}>
          <Tabs defaultValue="suggestions">
            <TabsList>
              <TabsTrigger value="requirements">Requirements</TabsTrigger>
              <TabsTrigger value="suggestions">Suggestions</TabsTrigger>
              <TabsTrigger value="questions">Questions</TabsTrigger>
            </TabsList>

            <TabsContent value="requirements">
              <RequirementsList requirements={data.requirements} matches={matchReport?.requirements ?? []} />
            </TabsContent>

            <TabsContent value="suggestions" className="flex flex-col gap-3">
              {data.suggestions.length === 0 && <p className="text-sm text-muted-foreground">No suggestions for this session.</p>}
              {pendingSuggestions.length > 1 && (
                <Button type="button" variant="outline" size="sm" className="self-start" onClick={acceptAllValidated}>
                  Accept all validated
                </Button>
              )}
              {data.suggestions.map((suggestion) => (
                <SuggestionCard
                  key={suggestion.id}
                  suggestion={suggestion}
                  focused={suggestion.id === focusedSuggestionId}
                  busy={busyId === suggestion.id}
                  onAccept={() => act(suggestion.id, () => decideSuggestion(suggestion.id, { status: "accepted" }))}
                  onReject={() => act(suggestion.id, () => decideSuggestion(suggestion.id, { status: "rejected" }))}
                  onEdit={(text) => act(suggestion.id, () => decideSuggestion(suggestion.id, { status: "edited", user_text: text }))}
                  onUndo={() => act(suggestion.id, () => decideSuggestion(suggestion.id, { status: "pending" }))}
                  onRegenerate={(instruction) => act(suggestion.id, () => regenerateSuggestion(suggestion.id, instruction))}
                />
              ))}
            </TabsContent>

            <TabsContent value="questions" className="flex flex-col gap-3">
              {data.clarifications.length === 0 && <p className="text-sm text-muted-foreground">No clarifying questions.</p>}
              {data.clarifications.map((clarification) => (
                <ClarificationCard
                  key={clarification.id}
                  clarification={clarification}
                  busy={busyId === clarification.id}
                  onAnswer={(answer) => act(clarification.id, () => answerClarification(clarification.id, answer))}
                />
              ))}
            </TabsContent>
          </Tabs>
        </div>

        <div className={mobileView === "cards" ? "hidden lg:block" : undefined}>
          {data.base_content && <TailoredPreview content={data.base_content} suggestions={data.suggestions} />}
        </div>
      </div>
    </div>
  );
}
