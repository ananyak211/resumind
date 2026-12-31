"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { addInterview, ApiClientError, getApplication, updateApplication } from "@/lib/api-client";

/** M9-4: job details and JD, linked resume version, cover letter, coverage %, source, applied
 * date, contacts, notes, and the status-change timeline. "Prepare" (M9-7) links to Module 10's
 * placeholder route - that module isn't built yet (R3). */
export function ApplicationDrawer({ applicationId, onClose }: { applicationId: string | null; onClose: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getApplication>> | null>(null);
  const [notes, setNotes] = useState("");
  const [appliedOn, setAppliedOn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [interviewRound, setInterviewRound] = useState("");
  const [interviewDate, setInterviewDate] = useState("");

  useEffect(() => {
    if (!applicationId) {
      setData(null);
      return;
    }
    getApplication(applicationId)
      .then((d) => {
        setData(d);
        setNotes(d.application.notes ?? "");
        setAppliedOn(d.application.applied_on ?? "");
      })
      .catch((err) => setError(err instanceof ApiClientError ? err.message : "Could not load this application."));
  }, [applicationId]);

  async function saveNotes() {
    if (!applicationId) return;
    try {
      await updateApplication(applicationId, { notes, applied_on: appliedOn || null });
      toast.success("Saved");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not save your changes.";
      setError(message);
      toast.error(message);
    }
  }

  async function saveInterview() {
    if (!applicationId || !interviewDate) return;
    try {
      const { interview } = await addInterview(applicationId, { round: interviewRound || undefined, scheduled_at: interviewDate });
      setData((prev) => (prev ? { ...prev, interviews: [...prev.interviews, interview] } : prev));
      setInterviewRound("");
      setInterviewDate("");
      toast.success("Interview added");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not save this interview.";
      setError(message);
      toast.error(message);
    }
  }

  return (
    <Sheet open={applicationId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-4 sm:max-w-lg">
        <SheetHeader className="p-0">
          <SheetTitle>{data?.job?.title ?? "Application"}</SheetTitle>
        </SheetHeader>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}

        {data && (
          <div className="flex flex-col gap-4 text-sm">
            <div>
              <p className="font-medium">{data.job?.company}</p>
              <Badge variant="outline" className="mt-1 capitalize">
                {data.application.status}
              </Badge>
            </div>

            {data.version && (
              <p>
                Resume version: <span className="font-medium">{data.version.label ?? "Untitled"}</span>
                {data.version.coverage_after !== null && ` · Coverage ${data.version.coverage_after}%`}
              </p>
            )}
            {data.cover_letter && <p>Cover letter: {data.cover_letter.tone}</p>}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="applied-on" className="text-xs font-medium text-muted-foreground">
                Applied on
              </label>
              <Input id="applied-on" type="date" value={appliedOn} onChange={(e) => setAppliedOn(e.target.value)} />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="notes" className="text-xs font-medium text-muted-foreground">
                Notes
              </label>
              <Textarea id="notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <Button type="button" size="sm" className="self-start" onClick={saveNotes}>
              Save
            </Button>

            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Interviews</h3>
              {data.interviews.map((interview) => (
                <div key={interview.id} className="flex items-center justify-between rounded-md border border-border p-2">
                  <span>
                    {interview.round ?? "Round"} — {interview.scheduled_at ? new Date(interview.scheduled_at).toLocaleString() : "unscheduled"}
                  </span>
                  <Link href={`/interview-prep/${applicationId}`} className="text-xs font-medium text-primary underline">
                    Prepare
                  </Link>
                </div>
              ))}
              <div className="flex gap-2">
                <Input aria-label="Round" placeholder="Round" value={interviewRound} onChange={(e) => setInterviewRound(e.target.value)} />
                <Input aria-label="Date" type="datetime-local" value={interviewDate} onChange={(e) => setInterviewDate(e.target.value)} />
                <Button type="button" size="sm" onClick={saveInterview}>
                  Add
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Timeline</h3>
              {data.events.map((event) => (
                <p key={event.id} className="text-xs text-muted-foreground">
                  {event.from_status ?? "—"} → {event.to_status} on {new Date(event.at).toLocaleString()}
                </p>
              ))}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
