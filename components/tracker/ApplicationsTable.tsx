"use client";

import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import type { ApplicationListItem } from "@/lib/api-client";
import { needsFollowUpReminder } from "@/lib/tracker/reminders";
import type { ApplicationStatus } from "@/lib/types/enums";

type SortKey = "title" | "company" | "status" | "created_at";

interface Props {
  applications: ApplicationListItem[];
  onOpen: (id: string) => void;
}

/** M9-3's table view: sort by clicking a header, filter by status. M9-6's follow-up reminder
 * is shown as a badge here rather than a separate notification, since there's no
 * notifications table in the data model (see lib/tracker/reminders.ts's own comment). */
export function ApplicationsTable({ applications, onOpen }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("created_at");
  const [sortDesc, setSortDesc] = useState(true);
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | "">("");

  const sorted = useMemo(() => {
    const filtered = statusFilter ? applications.filter((a) => a.status === statusFilter) : applications;
    const withKey = (a: ApplicationListItem) =>
      sortKey === "title" ? (a.jobs?.title ?? "") : sortKey === "company" ? (a.jobs?.company ?? "") : sortKey === "status" ? a.status : a.created_at;
    return [...filtered].sort((a, b) => {
      const cmp = withKey(a).localeCompare(withKey(b));
      return sortDesc ? -cmp : cmp;
    });
  }, [applications, sortKey, sortDesc, statusFilter]);

  function sortBy(key: SortKey) {
    if (key === sortKey) setSortDesc((d) => !d);
    else {
      setSortKey(key);
      setSortDesc(false);
    }
  }

  const now = new Date();

  return (
    <div className="flex flex-col gap-2">
      <select
        aria-label="Filter by status"
        value={statusFilter}
        onChange={(e) => setStatusFilter(e.target.value as ApplicationStatus | "")}
        className="h-9 w-fit rounded-md border border-input bg-background px-2 text-sm"
      >
        <option value="">All statuses</option>
        {["saved", "applied", "screening", "interviewing", "offer", "rejected", "withdrawn"].map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead className="text-xs uppercase text-muted-foreground">
            <tr>
              {(["title", "company", "status", "created_at"] as SortKey[]).map((key) => (
                <th key={key} className="cursor-pointer py-2 pr-2" onClick={() => sortBy(key)}>
                  {key === "created_at" ? "Created" : key}
                </th>
              ))}
              <th className="py-2 pr-2">Follow up</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((app) => (
              <tr key={app.id} className="cursor-pointer border-t border-border" onClick={() => onOpen(app.id)}>
                <td className="py-2 pr-2 font-medium underline">{app.jobs?.title ?? "Untitled"}</td>
                <td className="py-2 pr-2">{app.jobs?.company ?? "—"}</td>
                <td className="py-2 pr-2 capitalize">{app.status}</td>
                <td className="py-2 pr-2">{new Date(app.created_at).toLocaleDateString()}</td>
                <td className="py-2 pr-2">
                  {needsFollowUpReminder(app, null, now) && (
                    <Badge variant="outline" className="border-warning text-warning">
                      Follow up
                    </Badge>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
