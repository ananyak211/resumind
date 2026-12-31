import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

describe("Favicon", () => {
  it("uses the navy, white, and electric-blue brand mark", () => {
    const svg = readFileSync(resolve("app/icon.svg"), "utf8");
    expect(svg).toContain("#0B1F3A");
    expect(svg).toContain("#FFFFFF");
    expect(svg).toContain("#155EEF");
    expect(svg).toContain('aria-label="Resumind"');
  });

  it("ships a multi-size favicon.ico for browser tabs", () => {
    const ico = readFileSync(resolve("app/favicon.ico"));
    expect(ico.subarray(0, 4)).toEqual(Buffer.from([0, 0, 1, 0]));
    expect(ico.byteLength).toBeGreaterThan(1000);
  });
});
