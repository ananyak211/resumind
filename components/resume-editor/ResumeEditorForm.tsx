"use client";

import { GripVertical, Plus, Trash2 } from "lucide-react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Bullet, Entry, ResumeContent, Section } from "@/lib/types/resume-content";

interface Props {
  content: ResumeContent;
  onChange: (updater: (current: ResumeContent) => ResumeContent) => void;
}

function newId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function emptyBullet(): Bullet {
  return { id: newId("b"), text: "", anchor: { paragraph: -1, runs: [], style: "List Bullet", line_budget_chars: 90 } };
}

function emptyEntry(): Entry {
  return { id: newId("ent"), title: "", org: "", location: "", start: "", end: "", bullets: [emptyBullet()] };
}

function emptySection(): Section {
  return { id: newId("sec"), kind: "other", heading: "New section", order: 0, entries: [emptyEntry()] };
}

/** M2-1: the form editor - contact fields, per-section editable heading, per-entry
 * title/org/location/dates, per-bullet textarea with delete and drag-to-reorder, and add
 * bullet/entry/section. Everything routes through `onChange`, which the page wraps with
 * undo/redo history (M2-9). */
export function ResumeEditorForm({ content, onChange }: Props) {
  const dragBullet = useRef<{ sectionId: string; entryId: string; index: number } | null>(null);

  function updateContact(patch: Partial<ResumeContent["contact"]>) {
    onChange((c) => ({ ...c, contact: { ...c.contact, ...patch } }));
  }

  function updateSection(sectionId: string, patch: Partial<Section>) {
    onChange((c) => ({ ...c, sections: c.sections.map((s) => (s.id === sectionId ? { ...s, ...patch } : s)) }));
  }

  function removeSection(sectionId: string) {
    onChange((c) => ({ ...c, sections: c.sections.filter((s) => s.id !== sectionId) }));
  }

  function updateEntry(sectionId: string, entryId: string, patch: Partial<Entry>) {
    onChange((c) => ({
      ...c,
      sections: c.sections.map((s) =>
        s.id !== sectionId ? s : { ...s, entries: s.entries.map((e) => (e.id === entryId ? { ...e, ...patch } : e)) },
      ),
    }));
  }

  function removeEntry(sectionId: string, entryId: string) {
    onChange((c) => ({
      ...c,
      sections: c.sections.map((s) => (s.id !== sectionId ? s : { ...s, entries: s.entries.filter((e) => e.id !== entryId) })),
    }));
  }

  function updateBullets(sectionId: string, entryId: string, bullets: Bullet[]) {
    updateEntry(sectionId, entryId, { bullets });
  }

  function reorderBullets(sectionId: string, entryId: string, from: number, to: number) {
    onChange((c) => ({
      ...c,
      sections: c.sections.map((s) =>
        s.id !== sectionId
          ? s
          : {
              ...s,
              entries: s.entries.map((e) => {
                if (e.id !== entryId) return e;
                const bullets = [...e.bullets];
                const [moved] = bullets.splice(from, 1);
                bullets.splice(to, 0, moved);
                return { ...e, bullets };
              }),
            },
      ),
    }));
  }

  return (
    <div className="flex flex-col gap-6 rounded-[10px] border border-border bg-white p-4">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Input aria-label="Name" value={content.contact.name} onChange={(e) => updateContact({ name: e.target.value })} />
        <Input aria-label="Email" value={content.contact.email} onChange={(e) => updateContact({ email: e.target.value })} />
        <Input aria-label="Phone" value={content.contact.phone} onChange={(e) => updateContact({ phone: e.target.value })} />
        <Input aria-label="Location" value={content.contact.location} onChange={(e) => updateContact({ location: e.target.value })} />
      </div>

      {content.sections.map((section) => (
        <div key={section.id} className="flex flex-col gap-3 rounded-lg border border-border p-3">
          <div className="flex items-center gap-2">
            <Input
              aria-label="Section heading"
              value={section.heading}
              onChange={(e) => updateSection(section.id, { heading: e.target.value })}
              className="font-semibold"
            />
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove section" onClick={() => removeSection(section.id)}>
              <Trash2 className="size-4" />
            </Button>
          </div>

          {section.entries.map((entry) => (
            <div key={entry.id} className="flex flex-col gap-2 rounded-md bg-muted/40 p-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input aria-label="Title" value={entry.title} onChange={(e) => updateEntry(section.id, entry.id, { title: e.target.value })} />
                <Input aria-label="Organisation" value={entry.org} onChange={(e) => updateEntry(section.id, entry.id, { org: e.target.value })} />
                <Input aria-label="Location" value={entry.location} onChange={(e) => updateEntry(section.id, entry.id, { location: e.target.value })} />
                <div className="flex gap-2">
                  <Input aria-label="Start date" value={entry.start} onChange={(e) => updateEntry(section.id, entry.id, { start: e.target.value })} />
                  <Input aria-label="End date" value={entry.end} onChange={(e) => updateEntry(section.id, entry.id, { end: e.target.value })} />
                </div>
              </div>

              <ul className="flex flex-col gap-1">
                {entry.bullets.map((bullet, index) => (
                  <li
                    key={bullet.id}
                    draggable
                    onDragStart={() => (dragBullet.current = { sectionId: section.id, entryId: entry.id, index })}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragBullet.current && dragBullet.current.entryId === entry.id) {
                        reorderBullets(section.id, entry.id, dragBullet.current.index, index);
                      }
                      dragBullet.current = null;
                    }}
                    className="flex items-center gap-1"
                  >
                    <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground" aria-hidden="true" />
                    <Input
                      aria-label="Bullet"
                      value={bullet.text}
                      onChange={(e) => {
                        const bullets = entry.bullets.map((b) => (b.id === bullet.id ? { ...b, text: e.target.value } : b));
                        updateBullets(section.id, entry.id, bullets);
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Remove bullet"
                      onClick={() => updateBullets(section.id, entry.id, entry.bullets.filter((b) => b.id !== bullet.id))}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => updateBullets(section.id, entry.id, [...entry.bullets, emptyBullet()])}
                >
                  <Plus className="size-3.5" /> Add bullet
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => removeEntry(section.id, entry.id)}>
                  Remove entry
                </Button>
              </div>
            </div>
          ))}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => updateSection(section.id, { entries: [...section.entries, emptyEntry()] })}
          >
            <Plus className="size-3.5" /> Add entry
          </Button>
        </div>
      ))}

      <Button
        type="button"
        variant="outline"
        onClick={() => onChange((c) => ({ ...c, sections: [...c.sections, emptySection()] }))}
      >
        <Plus className="size-4" /> Add section
      </Button>
    </div>
  );
}
