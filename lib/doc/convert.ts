import { docxToHtml } from "@/lib/doc/docx-html";
import { htmlToPdf, pdfPageCount } from "@/lib/doc/pdf";

export async function docxToPdf(docx: Uint8Array): Promise<Uint8Array> {
  return htmlToPdf(await docxToHtml(docx));
}

export async function docxPageCount(docx: Uint8Array): Promise<number> {
  return pdfPageCount(await docxToPdf(docx));
}
