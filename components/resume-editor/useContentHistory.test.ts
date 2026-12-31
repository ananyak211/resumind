// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useContentHistory } from "@/components/resume-editor/useContentHistory";
import type { ResumeContent } from "@/lib/types/resume-content";

const INITIAL: ResumeContent = { contact: { name: "A", email: "", phone: "", location: "", links: [] }, sections: [] };

describe("useContentHistory", () => {
  it("starts with no undo/redo available", () => {
    const { result } = renderHook(() => useContentHistory(INITIAL));

    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.content).toEqual(INITIAL);
  });

  it("undo reverts the last update, redo reapplies it", () => {
    const { result } = renderHook(() => useContentHistory(INITIAL));

    act(() => result.current.update((c) => ({ ...c, contact: { ...c.contact, name: "B" } })));
    expect(result.current.content.contact.name).toBe("B");
    expect(result.current.canUndo).toBe(true);

    act(() => result.current.undo());
    expect(result.current.content.contact.name).toBe("A");
    expect(result.current.canRedo).toBe(true);

    act(() => result.current.redo());
    expect(result.current.content.contact.name).toBe("B");
  });

  it("a new update after undo clears the redo stack", () => {
    const { result } = renderHook(() => useContentHistory(INITIAL));

    act(() => result.current.update((c) => ({ ...c, contact: { ...c.contact, name: "B" } })));
    act(() => result.current.undo());
    expect(result.current.canRedo).toBe(true);

    act(() => result.current.update((c) => ({ ...c, contact: { ...c.contact, name: "C" } })));
    expect(result.current.canRedo).toBe(false);
    expect(result.current.content.contact.name).toBe("C");
  });

  it("undo/redo on an empty stack is a no-op", () => {
    const { result } = renderHook(() => useContentHistory(INITIAL));

    act(() => result.current.undo());
    act(() => result.current.redo());

    expect(result.current.content).toEqual(INITIAL);
  });
});
