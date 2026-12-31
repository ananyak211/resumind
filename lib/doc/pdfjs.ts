import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";

import { DocError } from "@/lib/doc/errors";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");

let pdfjsPromise: Promise<PdfJs> | null = null;

function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= import("pdfjs-dist/legacy/build/pdf.mjs");
  return pdfjsPromise;
}

/** Opens a PDF for reading. A password-protected file and a damaged one map to the same
 * error codes the upload flow already shows. */
export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfJs();
  try {
    return await pdfjs.getDocument({
      data: new Uint8Array(bytes), // pdfjs detaches the buffer it's given
      useSystemFonts: false,
      disableFontFace: true,
      fontExtraProperties: true,
      verbosity: 0,
    }).promise;
  } catch (error) {
    if ((error as { name?: string })?.name === "PasswordException") {
      throw new DocError("password_protected", "This file is password-protected. Remove the password and try again.");
    }
    throw new DocError("invalid_pdf", "This file could not be read as a PDF.");
  }
}
