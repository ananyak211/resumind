import "server-only";

import { readFileSync } from "fs";
import { join } from "path";

export interface Prompt {
  system: string;
  user: string;
}

const PROMPTS_DIR = join(process.cwd(), "prompts");

/**
 * Loads a prompt from /prompts/{name}@{version}.md (CLAUDE.md: "Keep all prompts in
 * /prompts/*.md with a version header, and load them by name and version" - never an inline
 * string). The file is plain text with two sections, each introduced by a line that is exactly
 * "SYSTEM" or "USER" (see PRD 17.2's prompt listings, e.g. prompts/fact-extraction@v1.md).
 */
export function loadPrompt(name: string, version: string): Prompt {
  const path = join(PROMPTS_DIR, `${name}@${version}.md`);
  const raw = readFileSync(path, "utf-8");

  const systemMatch = raw.match(/^SYSTEM\n([\s\S]*?)\nUSER\n([\s\S]*)$/m);
  if (!systemMatch) {
    throw new Error(`Prompt ${name}@${version} is missing its SYSTEM/USER sections`);
  }
  return { system: systemMatch[1].trim(), user: systemMatch[2].trim() };
}

/** Renders `{name}` placeholders (PRD 17.2's own convention, e.g. `{bullets_json}`) against
 * `variables`. Every placeholder in the template must have a value - a missing one is a bug in
 * the caller, not something to silently leave as literal `{text}` in what reaches the model -
 * unless `ignoreMissing` is set (used for SYSTEM sections, which usually have no placeholders
 * at all and so are rendered defensively rather than by every caller opting in). */
export function renderPrompt(
  template: string,
  variables: Record<string, string>,
  options: { ignoreMissing?: boolean } = {},
): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (!(name in variables)) {
      if (options.ignoreMissing) return match;
      throw new Error(`Prompt variable "${name}" was not provided`);
    }
    return variables[name];
  });
}
