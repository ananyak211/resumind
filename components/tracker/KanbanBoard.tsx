"use client";

import { useRef } from "react";

import type { ApplicationListItem } from "@/lib/api-client";
import type { ApplicationStatus } from "@/lib/types/enums";

const COLUMNS: { status: ApplicationStatus; label: string }[] = [
  { status: "saved", label: "Saved" },
  { status: "applied", label: "Applied" },
  { status: "screening", label: "Screening" },
  { status: "interviewing", label: "Interviewing" },
  { status: "offer", label: "Offer" },
  { status: "rejected", label: "Rejected" },
  { status: "withdrawn", label: "Withdrawn" },
];

interface Props {
  applications: ApplicationListItem[];
  onMove: (id: string, status: ApplicationStatus) => void;
  onOpen: (id: string) => void;
}

/** M9-3: Kanban board with drag between columns (HTML5 drag, same pattern as the resume
 * editor's bullet reordering). */
export function KanbanBoard({ applications, onMove, onOpen }: Props) {
  const dragId = useRef<string | null>(null);

  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {COLUMNS.map((column) => (
        <div
          key={column.status}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (dragId.current) onMove(dragId.current, column.status);
            dragId.current = null;
          }}
          className="flex w-64 shrink-0 flex-col gap-2 rounded-[10px] border border-border bg-white p-2"
        >
          <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{column.label}</h3>
          {applications
            .filter((app) => app.status === column.status)
            .map((app) => (
              <button
                key={app.id}
                type="button"
                draggable
                onDragStart={() => (dragId.current = app.id)}
                onClick={() => onOpen(app.id)}
                className="flex flex-col gap-0.5 rounded-md border border-border bg-[#f7fbff] p-2 text-left text-sm"
              >
                <span className="font-medium">{app.jobs?.title ?? "Untitled"}</span>
                <span className="text-xs text-muted-foreground">{app.jobs?.company ?? "—"}</span>
              </button>
            ))}
        </div>
      ))}
    </div>
  );
}
