"use client";

import { useEffect, useRef, useState } from "react";

import { IssueCard } from "@/components/analysis/IssueCard";
import { ScoreRing } from "@/components/analysis/ScoreRing";
import { AiWait } from "@/components/ui/ai-wait";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiClientError, getAnalysis, getResume, listResumes, runAnalysis } from "@/lib/api-client";
import type { AnalysisIssue } from "@/lib/types";

const POLL_MS = 2000;
const CHECKLIST = ["Checking impact…", "Checking structure…", "Checking ATS risks…"];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** M3-6's tabs: Active/Fixed/Dismissed over one status field. */
function byStatus(issues: AnalysisIssue[], status: string) {
  return issues.filter((i) => i.status === status);
}

export function AnalysisPage() {
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [issues, setIssues] = useState<AnalysisIssue[] | null>(null);
  const [score, setScore] = useState(100);
  const [hasRun, setHasRun] = useState(false);
  const [running, setRunning] = useState(false);
  const [checklistStep, setChecklistStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const checklistTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let cancelled = false;
    listResumes()
      .then(async ({ resumes }) => {
        if (cancelled || resumes.length === 0) return;
        const id = resumes[0].id;
        if (cancelled) return;
        setResumeId(id);
        const { resume } = await getResume(id);
        if (!cancelled) setHasRun(Boolean((resume as { last_analyzed_at?: string | null }).last_analyzed_at));
        await refresh(id);
      })
      .catch((err) => !cancelled && setError(err instanceof ApiClientError ? err.message : "Could not load your resume."));
    return () => {
      cancelled = true;
    };
  }, []);

  async function refresh(id: string) {
    const result = await getAnalysis(id);
    setIssues(result.issues);
    setScore(result.score);
    setHasRun(result.has_run);
  }

  async function startAnalysis() {
    if (!resumeId) return;
    setRunning(true);
    setError(null);
    setChecklistStep(0);
    checklistTimer.current = setInterval(() => setChecklistStep((s) => Math.min(s + 1, CHECKLIST.length - 1)), 5000);
    try {
      await runAnalysis(resumeId);
      // M3's "≤ 20s" budget: poll until last_analyzed_at moves, same simplification as every
      // other AI wait in this app (no real streaming progress, see Module 4's own comment).
      for (let attempt = 0; attempt < 15; attempt++) {
        await sleep(POLL_MS);
        const { resume } = await getResume(resumeId);
        if ((resume as { last_analyzed_at?: string | null }).last_analyzed_at) break;
      }
      await refresh(resumeId);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not run the analysis.");
    } finally {
      if (checklistTimer.current) clearInterval(checklistTimer.current);
      setRunning(false);
    }
  }

  if (error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }

  if (running) {
    return (
      <div className="flex flex-col gap-3">
        <AiWait>{CHECKLIST[checklistStep]}</AiWait>
        <Skeleton className="h-20 w-full rounded-[10px]" />
        <Skeleton className="h-20 w-full rounded-[10px]" />
      </div>
    );
  }

  if (!hasRun) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-[10px] border border-border bg-white p-6">
        <h2 className="font-display text-2xl">Analyse your resume</h2>
        <p className="font-italic text-base text-muted-foreground">See how strong your resume is and what to fix first.</p>
        <Button type="button" onClick={startAnalysis} disabled={!resumeId}>
          Analyse my resume
        </Button>
      </div>
    );
  }

  if (issues === null) return <Skeleton className="h-40 w-full" />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between rounded-[10px] border border-border bg-white p-4">
        <div className="flex items-center gap-3">
          <ScoreRing score={score} />
          <p className="text-sm text-muted-foreground">Score out of 100</p>
        </div>
        <Button type="button" variant="outline" onClick={startAnalysis}>
          Re-analyse
        </Button>
      </div>

      <Tabs defaultValue="active">
        <TabsList>
          <TabsTrigger value="active">Active ({byStatus(issues, "active").length})</TabsTrigger>
          <TabsTrigger value="fixed">Fixed ({byStatus(issues, "fixed").length})</TabsTrigger>
          <TabsTrigger value="dismissed">Dismissed ({byStatus(issues, "dismissed").length})</TabsTrigger>
        </TabsList>
        {(["active", "fixed", "dismissed"] as const).map((status) => (
          <TabsContent key={status} value={status} className="flex flex-col gap-3">
            {byStatus(issues, status).length === 0 && <p className="text-sm text-muted-foreground">Nothing here.</p>}
            {byStatus(issues, status).map((issue) => (
              <IssueCard key={issue.id} issue={issue} onChanged={() => resumeId && refresh(resumeId)} />
            ))}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
