"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, getInsights, type InsightsResponse } from "@/lib/api-client";

function GroupBarChart({ data, label }: { data: { group: string; response_rate: number | null; total: number }[]; label: string }) {
  if (data.length === 0) return <p className="text-sm text-muted-foreground">Not enough data yet.</p>;
  const comparable = data.filter((d) => d.response_rate !== null);
  if (comparable.length === 0) {
    return <p className="text-sm text-muted-foreground">Each {label} group needs 10+ applications before a rate is shown.</p>;
  }
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={comparable}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="group" tick={{ fontSize: 12 }} />
        <YAxis unit="%" tick={{ fontSize: 12 }} />
        <Tooltip formatter={(value) => `${value}%`} />
        <Bar dataKey="response_rate" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** PRD 14: funnel, response rates (role/source/coverage band), weekly activity, median
 * time-to-first-response, most frequently Missing requirements, plain-language insights - only
 * ever computed from the user's own tracker data, never shown under PRD's own thresholds
 * (5 applications total, 10 per compared group). */
export function InsightsPage() {
  const [data, setData] = useState<InsightsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getInsights()
      .then(setData)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : "Could not load insights."));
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
      <div className="flex flex-col gap-3">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!data.has_enough_data) {
    return (
      <div className="rounded-[10px] border border-dashed border-border bg-white p-8 text-center">
        <p className="font-display text-2xl">Not enough applications yet</p>
        <p className="font-italic mt-1 text-base text-muted-foreground">
          Insights appear once you have at least 5 applications in your tracker ({data.total_applications} so far).
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {data.coverage_insight && (
        <p className="rounded-md border border-success bg-success/10 p-3 text-sm font-medium">{data.coverage_insight}</p>
      )}

      <section>
        <h3 className="mb-2 font-display text-xl">Funnel</h3>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data.funnel}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="status" tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} />
            <Tooltip />
            <Bar dataKey="count" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </section>

      <section>
        <h3 className="mb-2 font-display text-xl">Response rate by role</h3>
        <GroupBarChart data={data.response_rate_by_role ?? []} label="role" />
      </section>

      <section>
        <h3 className="mb-2 font-display text-xl">Response rate by source</h3>
        <GroupBarChart data={data.response_rate_by_source ?? []} label="source" />
      </section>

      <section>
        <h3 className="mb-2 font-display text-xl">Response rate by coverage band</h3>
        <GroupBarChart data={data.response_rate_by_coverage_band ?? []} label="coverage band" />
      </section>

      <section>
        <h3 className="mb-2 font-display text-xl">Weekly activity</h3>
        {(data.weekly_activity ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No activity yet.</p>
        ) : (
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={data.weekly_activity}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="week" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
              <Tooltip />
              <Line type="monotone" dataKey="count" stroke="var(--color-primary)" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        )}
        {data.median_days_to_first_response !== null && data.median_days_to_first_response !== undefined && (
          <p className="mt-2 text-sm text-muted-foreground">Median time to first response: {data.median_days_to_first_response} days</p>
        )}
      </section>

      <section>
        <h3 className="mb-2 font-display text-xl">Skills to build next</h3>
        {(data.most_missing_requirements ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No frequently missing requirements yet.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {(data.most_missing_requirements ?? []).map((r) => (
              <li key={r.requirement} className="flex justify-between rounded-md border border-border p-2">
                <span>{r.requirement}</span>
                <span className="text-muted-foreground">{r.count}×</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
