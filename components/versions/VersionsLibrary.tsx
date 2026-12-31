"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiClientError, listVersions, type VersionListItem } from "@/lib/api-client";

/** M7-2/M7-3: the version library table with filters (type, company) and search
 * (label/company/role). */
export function VersionsLibrary() {
  const [versions, setVersions] = useState<VersionListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState<"" | "master" | "tailored">("");
  const [company, setCompany] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    let cancelled = false;
    listVersions({ type: type || undefined, company: company || undefined, q: q || undefined })
      .then(({ versions }) => !cancelled && setVersions(versions))
      .catch((err) => !cancelled && setError(err instanceof ApiClientError ? err.message : "Could not load your versions."));
    return () => {
      cancelled = true;
    };
  }, [type, company, q]);

  const companies = useMemo(
    () => [...new Set((versions ?? []).map((v) => v.jobs?.company).filter((c): c is string => Boolean(c)))],
    [versions],
  );

  if (error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant={type === "" ? "default" : "outline"} size="sm" onClick={() => setType("")}>
          All
        </Button>
        <Button type="button" variant={type === "master" ? "default" : "outline"} size="sm" onClick={() => setType("master")}>
          Master
        </Button>
        <Button type="button" variant={type === "tailored" ? "default" : "outline"} size="sm" onClick={() => setType("tailored")}>
          Tailored
        </Button>
        <Input
          aria-label="Search by label, company or role"
          placeholder="Search label, company or role…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-xs"
        />
        {companies.length > 0 && (
          <select
            aria-label="Filter by company"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">All companies</option>
            {companies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </div>

      {versions === null && <p aria-live="polite" className="text-sm text-muted-foreground">Loading your versions…</p>}
      {versions?.length === 0 && (
        <div className="rounded-[10px] border border-border bg-white p-8 text-center text-sm text-muted-foreground">
          No versions match these filters yet.
        </div>
      )}

      {versions && versions.length > 0 && (
        <div className="overflow-x-auto rounded-[10px] border border-border bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 pr-2">Label</th>
                <th className="py-2 pr-2">Type</th>
                <th className="py-2 pr-2">Company</th>
                <th className="py-2 pr-2">Role</th>
                <th className="py-2 pr-2">Created</th>
                <th className="py-2 pr-2">Coverage</th>
                <th className="px-3 py-2 pr-2">Application</th>
              </tr>
            </thead>
            <tbody>
              {versions.map((version) => (
                <tr key={version.id} className="border-t border-border">
                  <td className="px-3 py-2.5 pr-2">
                    <Link href={`/versions/${version.id}`} className="font-medium underline underline-offset-4">
                      {version.label ?? "Untitled"}
                    </Link>
                  </td>
                  <td className="py-2 pr-2 capitalize">{version.kind}</td>
                  <td className="py-2 pr-2">{version.jobs?.company ?? "—"}</td>
                  <td className="py-2 pr-2">{version.jobs?.title ?? "—"}</td>
                  <td className="py-2 pr-2">{new Date(version.created_at).toLocaleDateString()}</td>
                  <td className="py-2 pr-2">
                    {version.coverage_after !== null ? `${version.coverage_after}%` : version.coverage_before !== null ? `${version.coverage_before}%` : "—"}
                  </td>
                  <td className="py-2 pr-2">
                    {version.applications?.[0]?.status ? <Badge variant="secondary" className="capitalize">{version.applications[0].status}</Badge> : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
