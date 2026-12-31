import { describe, expect, it } from "vitest";

import { ROOT_METADATA, SITE_DESCRIPTION, SITE_TITLE, pageMetadata } from "@/lib/site-metadata";

describe("Site metadata", () => {
  it("uses the landing headline and a factual description", () => {
    expect(SITE_TITLE).toBe("Resumind — One resume. Tailored for every job. Nothing made up.");
    expect(SITE_DESCRIPTION).toContain("only facts already in the file");
    expect(ROOT_METADATA.title).toEqual({
      default: SITE_TITLE,
      template: "%s · Resumind",
    });
    expect(ROOT_METADATA.description).toBe(SITE_DESCRIPTION);
    expect(ROOT_METADATA.openGraph?.title).toBe(SITE_TITLE);
    expect(ROOT_METADATA.twitter?.description).toBe(SITE_DESCRIPTION);
  });

  it("builds a page title and description pair", () => {
    expect(pageMetadata("Get started", "Create a Resumind account.")).toEqual({
      title: "Get started",
      description: "Create a Resumind account.",
    });
  });
});
