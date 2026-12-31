"use client";

import { useCallback, useState } from "react";

import type { ResumeContent } from "@/lib/types/resume-content";

/** M2-9: undo/redo within the editor session. A plain past/present/future stack of full
 * content snapshots - resumes are small enough that this is simpler and more reliable than
 * diffing/patching, and it's session-only (never persisted) so memory isn't a real concern. */
export function useContentHistory(initial: ResumeContent) {
  const [past, setPast] = useState<ResumeContent[]>([]);
  const [present, setPresent] = useState<ResumeContent>(initial);
  const [future, setFuture] = useState<ResumeContent[]>([]);

  const update = useCallback((next: ResumeContent | ((current: ResumeContent) => ResumeContent)) => {
    setPresent((current) => {
      const resolved = typeof next === "function" ? (next as (c: ResumeContent) => ResumeContent)(current) : next;
      setPast((p) => [...p, current]);
      setFuture([]);
      return resolved;
    });
  }, []);

  const undo = useCallback(() => {
    setPast((p) => {
      if (p.length === 0) return p;
      const previous = p[p.length - 1];
      setFuture((f) => [present, ...f]);
      setPresent(previous);
      return p.slice(0, -1);
    });
  }, [present]);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setPast((p) => [...p, present]);
      setPresent(next);
      return f.slice(1);
    });
  }, [present]);

  return { content: present, update, undo, redo, canUndo: past.length > 0, canRedo: future.length > 0 };
}
