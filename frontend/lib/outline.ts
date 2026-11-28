import { SECTION_TYPES, type Section, type SectionType } from "@/lib/types";

export function typeLabel(type: SectionType): string {
  return SECTION_TYPES.find((t) => t.value === type)?.label ?? type;
}

/** What the user sees as the section's name: its heading text, or a description if it has none. */
export function sectionTitle(section: Section): string {
  return section.heading?.text ?? "Before the first heading";
}

/** A short label for choosing this section as a move target, e.g. "Work History (Experience)". */
export function sectionOptionLabel(section: Section): string {
  return `${sectionTitle(section)} (${typeLabel(section.type)})`;
}

export function moveButtonId(blockId: string): string {
  return `move-${blockId}`;
}

export function sectionHeadingId(sectionId: string): string {
  return `${sectionId}-title`;
}
