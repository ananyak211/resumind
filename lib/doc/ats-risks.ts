import { DocxPackage, paragraphText, R_NS, wAttr, wChildren, type XmlElement } from "@/lib/doc/ooxml";
import type { AtsRisksResponse } from "@/lib/doc/types";

/** Tables, inline images and header/footer text - things many ATS parsers mishandle and that
 * never reach the parsed content, so they're read from the original file. Floating images
 * aren't detected (same documented gap as before). */
export async function detectAtsRisks(bytes: Uint8Array): Promise<AtsRisksResponse> {
  const pkg = await DocxPackage.open(bytes);

  const partHasText = async (ref: XmlElement): Promise<boolean> => {
    const target = pkg.relTarget(ref.getAttributeNS(R_NS, "id") ?? "");
    const part = target ? await pkg.partDocument(target) : null;
    if (!part) return false;
    return wChildren(part.documentElement, "p").some((p) => paragraphText(p).trim() !== "");
  };

  let hasHeaderFooterContent = false;
  for (const sectPr of pkg.sectPrs()) {
    // Only a section's own default header/footer counts; a missing reference means "linked to previous".
    const refs = [...wChildren(sectPr, "headerReference"), ...wChildren(sectPr, "footerReference")].filter(
      (ref) => (wAttr(ref, "type") ?? "default") === "default",
    );
    for (const ref of refs) {
      if (await partHasText(ref)) {
        hasHeaderFooterContent = true;
        break;
      }
    }
    if (hasHeaderFooterContent) break;
  }

  return {
    has_tables: pkg.tables().length > 0,
    has_images: pkg.inlineShapeCount() > 0,
    has_header_footer_content: hasHeaderFooterContent,
  };
}
