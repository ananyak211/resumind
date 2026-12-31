import { describe, expect, it } from "vitest";

import { detectAtsRisks } from "@/lib/doc/ats-risks";
import { appendBodyXml, editPart, sampleDocx } from "@/lib/doc/test-helpers";
import { W_NS, wChild } from "@/lib/doc/ooxml";

const REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";

async function withHeader(docx: Uint8Array, text: string): Promise<Uint8Array> {
  const withRel = await editPart(docx, "word/_rels/document.xml.rels", (doc, zip) => {
    const rel = doc.createElementNS(REL_NS, "Relationship");
    rel.setAttribute("Id", "rIdHdr1");
    rel.setAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header");
    rel.setAttribute("Target", "header1.xml");
    doc.documentElement!.appendChild(rel);
    zip.file("word/header1.xml", `<?xml version="1.0" encoding="UTF-8"?><w:hdr xmlns:w="${W_NS}"><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:hdr>`);
  });
  return editPart(withRel, "word/document.xml", (doc) => {
    const sectPr = wChild(wChild(doc.documentElement, "body"), "sectPr")!;
    const ref = doc.createElementNS(W_NS, "w:headerReference");
    ref.setAttributeNS(W_NS, "w:type", "default");
    ref.setAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "r:id", "rIdHdr1");
    sectPr.insertBefore(ref, sectPr.firstChild);
  });
}

describe("detectAtsRisks", () => {
  it("finds nothing in the plain sample", async () => {
    expect(await detectAtsRisks(sampleDocx())).toEqual({ has_tables: false, has_images: false, has_header_footer_content: false });
  });

  it("detects a table", async () => {
    const docx = await appendBodyXml(sampleDocx(), "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>a</w:t></w:r></w:p></w:tc></w:tr></w:tbl>");
    expect((await detectAtsRisks(docx)).has_tables).toBe(true);
  });

  it("detects an inline image", async () => {
    const docx = await appendBodyXml(
      sampleDocx(),
      `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="9525" cy="9525"/><wp:docPr id="1" name="Picture 1"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="rIdImg"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`,
    );
    expect((await detectAtsRisks(docx)).has_images).toBe(true);
  });

  it("detects header text", async () => {
    expect((await detectAtsRisks(await withHeader(sampleDocx(), "Confidential - Jordan Lee"))).has_header_footer_content).toBe(true);
  });

  it("ignores an empty header", async () => {
    expect((await detectAtsRisks(await withHeader(sampleDocx(), "   "))).has_header_footer_content).toBe(false);
  });
});
