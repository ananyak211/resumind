"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiClientError, dismissJobRecommendation, getJob, saveJobRecommendation } from "@/lib/api-client";

export function JobDetail({ id }: { id: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getJob>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getJob(id)
      .then(setData)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : "Could not load this job."));
  }, [id]);

  async function save() {
    setBusy(true);
    try {
      await saveJobRecommendation(id);
      toast.success("Saved to tracker");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Could not save this job.");
    } finally {
      setBusy(false);
    }
  }

  async function dismiss() {
    setBusy(true);
    try {
      await dismissJobRecommendation(id);
      toast.success("Dismissed");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Could not dismiss this job.");
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }
  if (!data) return <p aria-live="polite">Loading…</p>;

  const { job, requirements } = data;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-semibold">{job.title ?? "Untitled role"}</h2>
        <p className="text-sm text-muted-foreground">
          {job.company} {job.location ? `· ${job.location}` : ""}
        </p>
        {job.fit_report && (
          <Badge variant="outline" className="mt-2 border-success text-success">
            {job.fit_report.fit_score}% fit
          </Badge>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm">
          <Link href={`/tailor/new?job_id=${job.id}`}>Tailor for this job</Link>
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={save}>
          Save
        </Button>
        {job.source === "recommended" && (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={dismiss}>
            Not interested
          </Button>
        )}
        {job.url && (
          <a href={job.url} target="_blank" rel="noopener noreferrer" className="self-center text-xs text-muted-foreground underline">
            View source
          </a>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold">Requirements</h3>
        <ul className="flex flex-col gap-1">
          {requirements.map((r) => (
            <li key={r.id} className="rounded-md border border-border p-2 text-sm">
              <span className="capitalize text-muted-foreground">{r.importance}</span> — {r.text}
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold">Full description</h3>
        <p className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border border-border p-3 text-sm text-muted-foreground">
          {job.raw_text}
        </p>
      </div>
    </div>
  );
}
