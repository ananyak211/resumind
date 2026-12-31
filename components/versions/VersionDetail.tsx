"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { DiffText } from "@/components/tailor/DiffText";
import { DuplicateDialog } from "@/components/versions/DuplicateDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiClientError, deleteVersion, exportVersion, getVersion, renameVersion } from "@/lib/api-client";

type VersionData = Awaited<ReturnType<typeof getVersion>>;

/** M7-4/M7-5: lineage, diff against the base master, accepted suggestions with reasons and
 * cited facts, the JD, downloads, linked cover letter/application, and the Rename/Duplicate/
 * Delete actions from the library row. */
export function VersionDetail({ versionId }: { versionId: string }) {
  const router = useRouter();
  const [data, setData] = useState<VersionData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [label, setLabel] = useState("");
  const [exportResult, setExportResult] = useState<{ url: string; fileName: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getVersion(versionId)
      .then((d) => {
        setData(d);
        setLabel(d.version.label ?? "");
      })
      .catch((err) => setError(err instanceof ApiClientError ? err.message : "Could not load this version."));
  }, [versionId]);

  async function saveRename() {
    setBusy(true);
    try {
      await renameVersion(versionId, label);
      setRenaming(false);
      const next = await getVersion(versionId);
      setData(next);
      toast.success("Renamed");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not rename this version.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm("Delete this version? Its exported files will be removed too. This can't be undone.")) return;
    setBusy(true);
    try {
      await deleteVersion(versionId);
      toast.success("Version deleted");
      router.push("/versions");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not delete this version.";
      setError(message);
      toast.error(message);
      setBusy(false);
    }
  }

  async function handleExport(format: "docx" | "pdf") {
    setBusy(true);
    try {
      const result = await exportVersion(versionId, { format });
      setExportResult({ url: result.url, fileName: result.fileName });
      toast.success("Export ready");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not export this version.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }
  if (!data) {
    return (
      <p aria-live="polite" className="text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }

  const { version, job, diff, suggestions, cover_letter, application } = data;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          {renaming ? (
            <div className="flex items-center gap-2">
              <Input aria-label="Label" value={label} onChange={(e) => setLabel(e.target.value)} />
              <Button type="button" size="sm" disabled={busy} onClick={saveRename}>
                Save
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight">{version.label ?? "Untitled version"}</h2>
              <Badge variant="outline" className="capitalize">
                {version.kind}
              </Badge>
            </div>
          )}
          {job && (
            <p className="text-sm text-muted-foreground">
              {job.title} {job.company && `· ${job.company}`}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Created {new Date(version.created_at).toLocaleString()}
            {version.coverage_before !== null && ` · Coverage ${version.coverage_before}%${version.coverage_after !== null ? ` → ${version.coverage_after}%` : ""}`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {!renaming && (
            <Button type="button" variant="outline" size="sm" onClick={() => setRenaming(true)} disabled={busy}>
              Rename
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => handleExport("docx")} disabled={busy}>
            Download DOCX
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => handleExport("pdf")} disabled={busy}>
            Download PDF
          </Button>
          {version.kind === "tailored" && <DuplicateDialog versionId={versionId} />}
          <Button type="button" variant="ghost" size="sm" onClick={handleDelete} disabled={busy}>
            Delete
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {exportResult && (
        <p className="text-sm">
          <a href={exportResult.url} download={exportResult.fileName} className="font-medium text-primary underline">
            Download {exportResult.fileName}
          </a>
        </p>
      )}

      {version.kind === "tailored" && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">Changes from the base master (M7-4)</h3>
            {diff.length === 0 && <p className="text-sm text-muted-foreground">No bullets differ from the base master.</p>}
            {diff.map((d) => (
              <div key={d.bulletId} className="rounded-md border border-border p-3">
                <DiffText original={d.original} proposed={d.proposed} />
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">Accepted suggestions</h3>
            {suggestions.length === 0 && <p className="text-sm text-muted-foreground">No suggestions were accepted.</p>}
            {suggestions.map((s) => (
              <div key={s.id} className="rounded-md border border-border p-3 text-sm">
                <p>{s.reason}</p>
                <p className="mt-1 text-xs text-muted-foreground">Cited facts: {s.cited_fact_ids.length}</p>
              </div>
            ))}

            {job && (
              <>
                <h3 className="mt-2 text-sm font-semibold">Job description</h3>
                <p className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md border border-border p-3 text-xs text-muted-foreground">
                  {job.raw_text}
                </p>
              </>
            )}

            {(cover_letter || application) && (
              <div className="flex flex-col gap-1 text-sm">
                {cover_letter && <p>Linked cover letter saved.</p>}
                {application && (
                  <p>
                    Linked application: <span className="capitalize">{application.status}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
