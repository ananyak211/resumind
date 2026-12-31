"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { ScoreRing } from "@/components/analysis/ScoreRing";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, getDashboard } from "@/lib/api-client";

type DashboardData = Awaited<ReturnType<typeof getDashboard>>;

/** PRD 3.4: master resume card, primary action, recent versions, applications snapshot,
 * recommended jobs (R3 - not built, shown as a "coming soon" placeholder rather than hidden
 * outright, so the layout matches the PRD even before Module 8 ships), and upcoming
 * interviews/follow-ups. */
export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDashboard()
      .then(setData)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : "Could not load your dashboard."));
  }, []);

  if (error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-32 w-full rounded-[10px]" />
        <Skeleton className="h-24 w-full rounded-[10px]" />
        <Skeleton className="h-24 w-full rounded-[10px]" />
      </div>
    );
  }

  if (!data.resume) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-[10px] bg-[#0B1F3A] p-8 text-white sm:p-10">
        <h2 className="font-display text-3xl">Let&apos;s get your resume in</h2>
        <p className="font-italic max-w-md text-lg text-white/75">
          1. Upload your resume. 2. Review what we found. 3. Tailor it for your first job.
        </p>
        <Button asChild>
          <Link href="/onboarding">Upload resume</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[10px] border border-border bg-white p-5">
        <div className="flex items-center gap-4">
          {data.score !== null && <ScoreRing score={data.score} />}
          <div>
            <p className="font-display text-xl">{data.resume.title}</p>
            <p className="font-italic text-sm text-muted-foreground">Updated {new Date(data.resume.created_at).toLocaleDateString()}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/resume">View</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/resume/edit">Edit</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/onboarding">Replace</Link>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[10px] bg-[#0B1F3A] p-5 text-white">
        <div>
          <p className="font-display text-2xl">Tailor for a new job</p>
          <p className="font-italic mt-1 text-sm text-white/75">Paste a job description and review suggestions before anything changes.</p>
        </div>
        <Button asChild size="lg">
          <Link href="/tailor/new">Tailor for a new job</Link>
        </Button>
      </div>

      <div className="rounded-[10px] border border-border bg-white p-5">
        <h3 className="font-display mb-3 text-xl">Recent versions</h3>
        {data.recent_versions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No tailored versions yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.recent_versions.map((v) => (
              <li key={v.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5 text-sm">
                <span>
                  {v.jobs?.company ?? "—"} · {v.jobs?.title ?? "—"} · {new Date(v.created_at).toLocaleDateString()}
                  {v.coverage_after !== null && ` · ${v.coverage_after}%`}
                </span>
                <Link href={`/versions/${v.id}`} className="font-medium underline underline-offset-4">
                  Open
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-[10px] border border-border bg-white p-5">
          <h3 className="font-display mb-3 text-xl">Applications</h3>
          <div className="flex flex-wrap gap-2">
            {Object.entries(data.application_counts).map(([status, count]) => (
              <Badge key={status} variant="outline" className="capitalize">
                {status}: {count}
              </Badge>
            ))}
            {Object.keys(data.application_counts).length === 0 && <p className="text-sm text-muted-foreground">No applications yet.</p>}
          </div>
          {data.follow_up_count > 0 && (
            <p className="mt-2 text-xs text-warning">{data.follow_up_count} application(s) need a follow-up</p>
          )}
          <Link href="/tracker" className="mt-3 inline-block text-sm font-medium underline underline-offset-4">
            Open tracker
          </Link>
        </div>

        <div className="rounded-[10px] border border-border bg-white p-5">
          <h3 className="font-display mb-3 text-xl">Upcoming</h3>
          {data.upcoming_interviews.length === 0 ? (
            <p className="text-sm text-muted-foreground">No interviews in the next 7 days.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {data.upcoming_interviews.map((interview) => (
                <li key={interview.id} className="flex items-center justify-between">
                  <span>
                    {interview.applications?.jobs?.title ?? "Interview"} —{" "}
                    {interview.scheduled_at ? new Date(interview.scheduled_at).toLocaleString() : "unscheduled"}
                  </span>
                  <Link href={`/interview-prep/${interview.applications?.id}`} className="font-medium underline underline-offset-4">
                    Prepare
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-[10px] border border-dashed border-border bg-white p-4 text-sm text-muted-foreground">
        Recommended jobs are coming soon (Module 8).
      </div>
    </div>
  );
}
