"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, createApplication } from "@/lib/api-client";

/** M9-5: manual add, either paste a JD or just enter company and role. */
export function ManualAddDialog({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"jd" | "company_role">("company_role");
  const [rawText, setRawText] = useState("");
  const [company, setCompany] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await createApplication(mode === "jd" ? { raw_text: rawText } : { company, title });
      setOpen(false);
      setRawText("");
      setCompany("");
      setTitle("");
      onAdded();
      toast.success("Application added");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Something went wrong.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button">Add application</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add an application</DialogTitle>
        </DialogHeader>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant={mode === "company_role" ? "default" : "outline"} onClick={() => setMode("company_role")}>
            Company and role
          </Button>
          <Button type="button" size="sm" variant={mode === "jd" ? "default" : "outline"} onClick={() => setMode("jd")}>
            Paste job description
          </Button>
        </div>
        {mode === "company_role" ? (
          <div className="flex flex-col gap-2">
            <Input aria-label="Company" placeholder="Company" value={company} onChange={(e) => setCompany(e.target.value)} />
            <Input aria-label="Role" placeholder="Role" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
        ) : (
          <Textarea rows={8} value={rawText} onChange={(e) => setRawText(e.target.value)} placeholder="Paste the job description…" />
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            disabled={busy || (mode === "company_role" ? !company && !title : rawText.length < 300)}
            onClick={submit}
          >
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
