"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AssistantDrawer } from "@/components/assistant/AssistantDrawer";
import { ExportDialog } from "@/components/resume-editor/ExportDialog";
import { ResumeEditorForm } from "@/components/resume-editor/ResumeEditorForm";
import { ResumePreview } from "@/components/resume-editor/ResumePreview";
import { useContentHistory } from "@/components/resume-editor/useContentHistory";
import { Button } from "@/components/ui/button";
import { ApiClientError, getResume, listResumes, saveResumeContent } from "@/lib/api-client";
import type { ResumeContent } from "@/lib/types/resume-content";

export default function ResumeEditPage() {
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [versionId, setVersionId] = useState<string | null>(null);
  const [initialContent, setInitialContent] = useState<ResumeContent | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listResumes()
      .then(async ({ resumes }) => {
        if (cancelled) return;
        if (resumes.length === 0) throw new Error("Upload a resume first.");
        const id = resumes[0].id;
        const { resume, version } = await getResume(id);
        if (cancelled) return;
        if (resume.parse_status !== "ready" || !version) throw new Error("This resume is still being read.");
        setResumeId(id);
        setVersionId(version.id as string);
        setInitialContent(version.content as ResumeContent);
      })
      .catch((err) => !cancelled && setLoadError(err instanceof ApiClientError ? err.message : err.message));
    return () => {
      cancelled = true;
    };
  }, []);

  if (loadError) {
    return (
      <p role="alert" className="text-sm text-danger">
        {loadError}
      </p>
    );
  }
  if (!initialContent || !resumeId) {
    return (
      <p aria-live="polite" className="text-sm text-muted-foreground">
        Loading your resume…
      </p>
    );
  }

  return <Editor resumeId={resumeId} versionId={versionId} initialContent={initialContent} />;
}

function Editor({
  resumeId,
  versionId,
  initialContent,
}: {
  resumeId: string;
  versionId: string | null;
  initialContent: ResumeContent;
}) {
  const { content, update, undo, redo, canUndo, canRedo } = useContentHistory(initialContent);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [currentVersionId, setCurrentVersionId] = useState(versionId);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      const { versionId: newVersionId } = await saveResumeContent(resumeId, content);
      setCurrentVersionId(newVersionId);
      setSavedAt(new Date().toLocaleTimeString());
      toast.success("Resume saved");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not save your changes.";
      setSaveError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  async function reloadAfterAssistantApply() {
    const { resume, version } = await getResume(resumeId);
    if (version) {
      update(() => version.content as ResumeContent);
      setCurrentVersionId(resume.current_master_version_id as string | null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={!canUndo} onClick={undo}>
          Undo
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={!canRedo} onClick={redo}>
          Redo
        </Button>
        <Button type="button" disabled={saving} onClick={save}>
          {saving ? "Saving…" : "Save"}
        </Button>
        {currentVersionId && <ExportDialog versionId={currentVersionId} defaultFileName={`${content.contact.name || "Resume"}.docx`} />}
        {savedAt && <span className="text-xs text-muted-foreground">Saved at {savedAt}</span>}
        <AssistantDrawer contextType="resume" contextId={resumeId} onApplied={reloadAfterAssistantApply} />
      </div>
      {saveError && (
        <p role="alert" className="text-sm text-danger">
          {saveError}
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <ResumeEditorForm content={content} onChange={update} />
        <div className="lg:sticky lg:top-4 lg:self-start">
          <ResumePreview content={content} />
        </div>
      </div>
    </div>
  );
}
