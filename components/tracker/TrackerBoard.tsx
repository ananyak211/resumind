"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ApplicationDrawer } from "@/components/tracker/ApplicationDrawer";
import { ApplicationsTable } from "@/components/tracker/ApplicationsTable";
import { KanbanBoard } from "@/components/tracker/KanbanBoard";
import { ManualAddDialog } from "@/components/tracker/ManualAddDialog";
import { Button } from "@/components/ui/button";
import { ApiClientError, listApplications, updateApplicationStatus, type ApplicationListItem } from "@/lib/api-client";
import { applicationsToCsv } from "@/lib/tracker/csv";
import type { ApplicationStatus } from "@/lib/types/enums";

/** M9-3's two views (Kanban board, sortable/filterable table), M9-5's manual add, M9-8's CSV
 * export, and M9-4's application drawer, all driven from one list fetch. */
export function TrackerBoard() {
  const [applications, setApplications] = useState<ApplicationListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"board" | "table">("board");
  const [openId, setOpenId] = useState<string | null>(null);

  function refresh() {
    listApplications()
      .then(({ applications }) => setApplications(applications))
      .catch((err) => setError(err instanceof ApiClientError ? err.message : "Could not load your applications."));
  }

  useEffect(refresh, []);

  async function move(id: string, status: ApplicationStatus) {
    setApplications((prev) => prev?.map((a) => (a.id === id ? { ...a, status } : a)) ?? null);
    try {
      await updateApplicationStatus(id, status);
      toast.success(`Moved to ${status}`);
    } catch {
      toast.error("Could not update this application's status");
      refresh(); // roll back the optimistic move on failure
    }
  }

  function downloadCsv() {
    if (!applications) return;
    const csv = applicationsToCsv(applications, (jobId) => applications.find((a) => a.job_id === jobId)?.jobs ?? undefined);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "applications.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button type="button" variant={view === "board" ? "default" : "outline"} size="sm" onClick={() => setView("board")}>
            Board
          </Button>
          <Button type="button" variant={view === "table" ? "default" : "outline"} size="sm" onClick={() => setView("table")}>
            Table
          </Button>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={downloadCsv}>
            Export CSV
          </Button>
          <ManualAddDialog onAdded={refresh} />
        </div>
      </div>

      {applications === null && <p aria-live="polite">Loading…</p>}
      {applications?.length === 0 && (
        <div className="rounded-[10px] border border-border bg-white p-6">
          <h2 className="font-display text-2xl">No applications yet</h2>
          <p className="font-italic mt-2 text-base text-muted-foreground">Save a job or add one manually to start tracking.</p>
        </div>
      )}

      {applications && applications.length > 0 && view === "board" && <KanbanBoard applications={applications} onMove={move} onOpen={setOpenId} />}
      {applications && applications.length > 0 && view === "table" && <ApplicationsTable applications={applications} onOpen={setOpenId} />}

      <ApplicationDrawer applicationId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
