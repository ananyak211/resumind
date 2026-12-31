import { afterAll, describe, expect, it } from "vitest";

import { exportDocx, exportPdf, parseResume, renderCoverLetter, renderTemplate } from "@/lib/doc";
import { buildDocx } from "@/lib/doc/builder";
import { masterFont } from "@/lib/doc/cover-letter";
import { closeBrowser } from "@/lib/doc/pdf";
import { chromiumAvailable, sampleDocx, snapshot, textPdf } from "@/lib/doc/test-helpers";

afterAll(closeBrowser);

const decode = (b64: string) => new Uint8Array(Buffer.from(b64, "base64"));
const isPdf = (bytes: Uint8Array) => Buffer.from(bytes.slice(0, 5)).toString() === "%PDF-";

describe("parseResume", () => {
  it.skipIf(!chromiumAvailable)("parses the sample DOCX as native mode", async () => {
    const result = await parseResume(sampleDocx());
    expect(result.mode).toBe("native");
    expect(result.content.contact.name).toBe("Jordan Lee");
    expect(result.content.sections[0].heading).toBe("EXPERIENCE");
  }, 60_000);

  it("rejects a 5-page PDF and a plain-text file", async () => {
    await expect(parseResume(await textPdf(["Page {n}"], 5))).rejects.toMatchObject({ code: "too_many_pages" });
    await expect(parseResume(new TextEncoder().encode("just plain text"))).rejects.toMatchObject({ code: "unsupported_file_type" });
  });
});

describe.skipIf(!chromiumAvailable)("PDF rendering (Chromium)", () => {
  it("exports with no changes and reports unchanged page count", async () => {
    const result = await exportDocx(sampleDocx(), []);
    expect(result.warnings).toEqual([]);
    expect(result.fidelity).toEqual({ pages_before: 1, pages_after: 1, changed: false });
    expect((await snapshot(decode(result.docx_base64))).length).toBeGreaterThan(0);
  }, 60_000);

  it("exports one change into the right paragraph", async () => {
    const result = await exportDocx(sampleDocx(), [{ paragraph: 4, text: "A brand new bullet." }]);
    expect((await snapshot(decode(result.docx_base64)))[4].text).toBe("A brand new bullet.");
  }, 60_000);

  it("converts the sample to a one-page PDF", async () => {
    const result = await exportPdf(sampleDocx());
    expect(result.pages).toBe(1);
    expect(isPdf(decode(result.pdf_base64))).toBe(true);
  }, 60_000);

  it("renders a template as DOCX and as PDF", async () => {
    const content = { contact: { name: "Jordan Lee", email: "", phone: "", location: "", links: [] }, sections: [] };
    const docx = await renderTemplate({ content, template: "compact", format: "docx" });
    expect(docx.docx_base64).toBeTruthy();
    expect(docx.pages).toBe(1);
    const pdf = await renderTemplate({ content, template: "compact", format: "pdf" });
    expect(isPdf(decode(pdf.pdf_base64!))).toBe(true);
  }, 60_000);

  it("renders a cover letter as DOCX and as PDF", async () => {
    const base = { contact_name: "Jordan Lee", contact_line: "jordan@example.com", body_paragraphs: ["Dear Hiring Manager,", "Thanks."] };
    expect((await renderCoverLetter({ ...base, format: "docx" })).docx_base64).toBeTruthy();
    expect(isPdf(decode((await renderCoverLetter({ ...base, format: "pdf" })).pdf_base64!))).toBe(true);
  }, 60_000);

  it("uses the master's font for the cover letter", async () => {
    const master = await buildDocx({ fontName: "Georgia", fontSizePt: 11, marginIn: 1, paragraphs: [] });
    const result = await renderCoverLetter({
      contact_name: "Jordan Lee",
      contact_line: "",
      body_paragraphs: ["Hi."],
      original_docx_base64: Buffer.from(master).toString("base64"),
      format: "docx",
    });
    expect((await masterFont(decode(result.docx_base64!))).name).toBe("Georgia");
  }, 60_000);
});
