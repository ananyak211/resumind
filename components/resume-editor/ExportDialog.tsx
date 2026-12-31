"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiClientError, exportVersion } from "@/lib/api-client";

interface Props {
  versionId: string;
  defaultFileName: string;
}

/** PRD M2 export dialog: default file name "Firstname-Lastname-Company-Role" (editable),
 * DOCX or PDF, a signed download link (15-minute expiry, set server-side). Surfaces the
 * fidelity check (M2-7) as a warning rather than blocking the download. */
export function ExportDialog({ versionId, defaultFileName }: Props) {
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState(defaultFileName);
  const [format, setFormat] = useState<"docx" | "pdf">("docx");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; fidelityChanged: boolean } | null>(null);

  async function doExport() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await exportVersion(versionId, { format, file_name: fileName });
      setResult({ url: response.url, fidelityChanged: response.fidelity?.changed ?? false });
      toast.success("Export ready");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not export this resume.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button">Export</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Export your resume</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="export-filename">File name</Label>
            <Input id="export-filename" value={fileName} onChange={(e) => setFileName(e.target.value)} />
          </div>
          <div className="flex gap-2">
            <Button type="button" variant={format === "docx" ? "default" : "outline"} onClick={() => setFormat("docx")}>
              DOCX
            </Button>
            <Button type="button" variant={format === "pdf" ? "default" : "outline"} onClick={() => setFormat("pdf")}>
              PDF
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          {result?.fidelityChanged && (
            <p role="alert" className="text-sm text-warning">
              This export&apos;s page count changed from the original - some wording may have wrapped to an extra line.
            </p>
          )}
          {result && (
            <a href={result.url} download={fileName} className="text-sm font-medium text-primary underline">
              Download {fileName}
            </a>
          )}
        </div>
        <DialogFooter>
          <Button type="button" disabled={busy} onClick={doExport}>
            {busy ? "Exporting…" : "Generate export"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
