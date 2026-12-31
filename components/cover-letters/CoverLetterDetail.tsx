"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { RichParagraphEditor } from "@/components/cover-letters/RichParagraphEditor";
import { Button } from "@/components/ui/button";
import { ApiClientError, exportCoverLetter, getCoverLetter, regenerateCoverLetterParagraph, updateCoverLetter } from "@/lib/api-client";
import { joinParagraphsHtml, splitParagraphsHtml } from "@/lib/cover-letters/html";

/**
 * M6-5/M6-6/M6-7: a rich-text editor (bold/italic, see RichParagraphEditor's own comment on
 * why the toolbar stops there) with paragraph-level Regenerate, plus DOCX/PDF export and the
 * linked job.
 */
export function CoverLetterDetail({ id }: { id: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getCoverLetter>> | null>(null);
  const [paragraphs, setParagraphs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportResult, setExportResult] = useState<{ url: string; fileName: string } | null>(null);

  useEffect(() => {
    getCoverLetter(id)
      .then((d) => {
        setData(d);
        setParagraphs(splitParagraphsHtml(d.cover_letter.content ?? ""));
      })
      .catch((err) => setError(err instanceof ApiClientError ? err.message : "Could not load this cover letter."));
  }, [id]);

  async function save() {
    setBusy(true);
    try {
      await updateCoverLetter(id, joinParagraphsHtml(paragraphs));
      toast.success("Cover letter saved");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not save your changes.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function regenerate(index: number) {
    setBusy(true);
    setError(null);
    try {
      const result = await regenerateCoverLetterParagraph(id, index);
      setParagraphs(splitParagraphsHtml(result.content));
      toast.success("Paragraph regenerated");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not regenerate this paragraph.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function doExport(format: "docx" | "pdf") {
    setBusy(true);
    try {
      const result = await exportCoverLetter(id, format);
      setExportResult(result);
      toast.success("Export ready");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not export this cover letter.";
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
  if (!data) return <p aria-live="polite">Loading…</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl">
            {data.job?.title ?? "Cover letter"} {data.job?.company ? `· ${data.job.company}` : ""}
          </h2>
          <p className="text-xs text-muted-foreground capitalize">
            {data.cover_letter.tone} · {data.cover_letter.length}
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => doExport("docx")}>
            Download DOCX
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => doExport("pdf")}>
            Download PDF
          </Button>
          <Button type="button" size="sm" disabled={busy} onClick={save}>
            Save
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

      <div className="flex flex-col gap-3">
        {paragraphs.map((paragraph, index) => (
          <div key={index} className="flex flex-col gap-2 rounded-md border border-border p-3">
            <RichParagraphEditor
              html={paragraph}
              disabled={busy}
              onChange={(html) => setParagraphs((prev) => prev.map((p, i) => (i === index ? html : p)))}
            />
            <Button type="button" variant="ghost" size="sm" className="self-start" disabled={busy} onClick={() => regenerate(index)}>
              Regenerate
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
