"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiClientError, dismissJobRecommendation, saveJobRecommendation } from "@/lib/api-client";
import type { Job } from "@/lib/types";

/** M8-3/M8-4: title, company, location, posted date, fit %, top 3 Met (with evidence) + one
 * Missing, source link, and the three actions. */
export function RecommendationCard({ job, onChanged }: { job: Job & { saved: boolean }; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await saveJobRecommendation(job.id);
      toast.success("Saved to tracker");
      onChanged();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Could not save this job.");
    } finally {
      setBusy(false);
    }
  }

  async function dismiss() {
    setBusy(true);
    try {
      await dismissJobRecommendation(job.id);
      setDismissed(true);
      toast.success("Dismissed");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Could not dismiss this job.");
    } finally {
      setBusy(false);
    }
  }

  if (dismissed) return null;

  return (
    <div className="flex flex-col gap-2 rounded-[10px] border border-border bg-white p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <Link href={`/jobs/${job.id}`} className="font-display text-lg underline-offset-4 hover:underline">
            {job.title ?? "Untitled role"}
          </Link>
          <p className="text-sm text-muted-foreground">
            {job.company ?? "—"} {job.location ? `· ${job.location}` : ""}
            {job.posted_at ? ` · Posted ${new Date(job.posted_at).toLocaleDateString()}` : ""}
          </p>
        </div>
        {job.fit_report && (
          <Badge variant="outline" className="border-success text-success">
            {job.fit_report.fit_score}% fit
          </Badge>
        )}
      </div>

      {job.fit_report && job.fit_report.top_met.length > 0 && (
        <div className="flex flex-col gap-1">
          {job.fit_report.top_met.map((m, i) => (
            <p key={i} className="text-xs text-muted-foreground">
              <span className="font-medium text-success">Met:</span> {m.requirement} — &ldquo;{m.evidence}&rdquo;
            </p>
          ))}
        </div>
      )}
      {job.fit_report?.top_missing && (
        <p className="text-xs text-danger">
          <span className="font-medium">Missing:</span> {job.fit_report.top_missing}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm">
          <Link href={`/tailor/new?job_id=${job.id}`}>Tailor for this job</Link>
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy || job.saved} onClick={save}>
          {job.saved ? "Saved" : "Save"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={dismiss}>
          Not interested
        </Button>
        {job.url && (
          <a href={job.url} target="_blank" rel="noopener noreferrer" className="self-center text-xs text-muted-foreground underline">
            View source
          </a>
        )}
      </div>
    </div>
  );
}
