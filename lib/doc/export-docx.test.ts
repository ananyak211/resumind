import JSZip from "jszip";
import { describe, expect, it } from "vitest";

import { applyChanges } from "@/lib/doc/export-docx";
import { parseDocx } from "@/lib/doc/parse-docx";
import { appendBodyXml, sampleDocx, snapshot } from "@/lib/doc/test-helpers";

const MULTI_RUN_PARAGRAPH = `<w:p><w:r><w:t xml:space="preserve">Built the </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>billing</w:t></w:r><w:r><w:t xml:space="preserve"> service.</w:t></w:r></w:p>`;

describe("applyChanges", () => {
  it("round-trips with no changes", async () => {
    const original = sampleDocx();
    const { docx, warnings } = await applyChanges(original, []);
    expect(warnings).toEqual([]);
    expect(await snapshot(docx)).toEqual(await snapshot(original));
  });

  it("changes only the target paragraph and keeps its style", async () => {
    const original = sampleDocx();
    const parsed = await parseDocx(original);
    const target = parsed.content.sections[0].entries[0].bullets[0].anchor.paragraph;
    const { docx } = await applyChanges(original, [{ paragraph: target, text: "Rewritten bullet text." }]);

    const before = await snapshot(original);
    const after = await snapshot(docx);
    expect(after[target].text).toBe("Rewritten bullet text.");
    expect(after[target].style).toBe(before[target].style);
    after.forEach((p, i) => {
      if (i !== target) expect(p.text).toBe(before[i].text);
    });
  });

  it("leaves every other part of the package unchanged", async () => {
    const original = sampleDocx();
    const { docx } = await applyChanges(original, [{ paragraph: 4, text: "A brand new bullet." }]);
    const [a, b] = await Promise.all([JSZip.loadAsync(original), JSZip.loadAsync(docx)]);
    const names = Object.keys(a.files).filter((n) => !a.files[n].dir && n !== "word/document.xml");
    expect(Object.keys(b.files).filter((n) => !b.files[n].dir).sort()).toEqual(Object.keys(a.files).filter((n) => !a.files[n].dir).sort());
    for (const name of names) {
      expect(Buffer.from(await b.file(name)!.async("uint8array")).equals(Buffer.from(await a.file(name)!.async("uint8array")))).toBe(true);
    }
    expect((await snapshot(docx))[4].text).toBe("A brand new bullet.");
  });

  it("warns when a multi-run paragraph collapses to the first run's formatting", async () => {
    const docx = await appendBodyXml(sampleDocx(), MULTI_RUN_PARAGRAPH);
    const index = (await snapshot(docx)).findIndex((p) => p.text === "Built the billing service.");
    const result = await applyChanges(docx, [{ paragraph: index, text: "Built the payments service." }]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].applied).toBe(true);
    expect((await snapshot(result.docx))[index].text).toBe("Built the payments service.");
  });

  it("keeps runs and inline formatting on paragraphs that weren't edited", async () => {
    const docx = await appendBodyXml(sampleDocx(), MULTI_RUN_PARAGRAPH);
    const { docx: exported } = await applyChanges(docx, [{ paragraph: 0, text: "Jordan Lee" }]);
    const paragraph = (await snapshot(exported)).find((p) => p.text === "Built the billing service.")!;
    expect(paragraph.runs.map((r) => r.text)).toEqual(["Built the ", "billing", " service."]);
    expect(paragraph.runs[1].bold).toBe(true);
  });

  it("clears hyperlink text when a paragraph is rewritten", async () => {
    const docx = await appendBodyXml(
      sampleDocx(),
      `<w:p><w:r><w:t xml:space="preserve">See </w:t></w:r><w:hyperlink r:id="rIdX"><w:r><w:t>my portfolio</w:t></w:r></w:hyperlink></w:p>`,
    );
    const index = (await snapshot(docx)).findIndex((p) => p.text === "See my portfolio");
    const result = await applyChanges(docx, [{ paragraph: index, text: "Portfolio available on request." }]);
    expect((await snapshot(result.docx))[index].text).toBe("Portfolio available on request.");
    expect(result.warnings).toHaveLength(1);
  });

  it("reports a missing or invalid paragraph instead of editing anything", async () => {
    for (const paragraph of [9999, -1]) {
      const { warnings } = await applyChanges(sampleDocx(), [{ paragraph, text: "x" }]);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].applied).toBe(false);
    }
  });
});
