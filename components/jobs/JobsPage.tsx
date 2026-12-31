"use client";

import { useEffect, useState } from "react";

import { RecommendationCard } from "@/components/jobs/RecommendationCard";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, getJobRecommendations } from "@/lib/api-client";
import type { Job } from "@/lib/types";

/** M8-3..M8-6: recommended jobs, ranked by fit, plus which ones are already saved. The
 * manually-added/saved-only list (M8-6) lives on /tracker (every Saved application already
 * shows its job there) - this page is specifically "recommended and saved" as one ranked feed,
 * matching PRD 3.1's screen description for `/jobs`. */
export function JobsPage() {
  const [recommendations, setRecommendations] = useState<(Job & { saved: boolean })[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function refresh() {
    getJobRecommendations()
      .then(({ recommendations }) => setRecommendations(recommendations))
      .catch((err) => setError(err instanceof ApiClientError ? err.message : "Could not load recommendations."));
  }

  useEffect(refresh, []);

  if (error) {
    // PRD 18 edge case: "Recommendation API down: hide the section with a retry note; rest of
    // dashboard works" - here that's the whole page, since /jobs IS the recommendations feature.
    return (
      <div className="flex flex-col gap-2">
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
        <button type="button" onClick={refresh} className="text-sm font-medium text-primary underline">
          Retry
        </button>
      </div>
    );
  }

  if (recommendations === null) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  if (recommendations.length === 0) {
    return (
      <div className="rounded-[10px] border border-border bg-white p-6">
        <h2 className="font-display text-2xl">No recommendations yet</h2>
        <p className="font-italic mt-2 text-base text-muted-foreground">
          Set your target roles in Settings and check back after the next daily refresh.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {recommendations.map((job) => (
        <RecommendationCard key={job.id} job={job} onChanged={refresh} />
      ))}
    </div>
  );
}
