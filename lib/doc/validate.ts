import JSZip from "jszip";

import { docxPageCount } from "@/lib/doc/convert";
import { DocError } from "@/lib/doc/errors";
import { DOCUMENT_PART } from "@/lib/doc/ooxml";
import { openPdf } from "@/lib/doc/pdfjs";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_PAGES = 3;
const OLE2_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

const TOO_MANY_PAGES = () => new DocError("too_many_pages", `This resume is longer than ${MAX_PAGES} pages. Trim it and try again.`);

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((byte, i) => bytes[i] === byte);
}

export function checkSize(bytes: Uint8Array): void {
  if (bytes.length > MAX_UPLOAD_BYTES) throw new DocError("file_too_large", "This file is larger than 5 MB. Try a smaller copy.");
  if (bytes.length === 0) throw new DocError("empty_file", "This file is empty.");
}

/** File type from the bytes themselves - never the filename or a client-sent content type. */
export function sniffFileType(bytes: Uint8Array): "docx" | "pdf" {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // "%PDF-"
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return "docx"; // zip
  if (startsWith(bytes, OLE2_SIGNATURE)) {
    // Office wraps an encrypted .docx in this legacy container; so does a real .doc.
    throw new DocError(
      "password_protected",
      "This file is password-protected or an older .doc file. Remove the password, or save it as .docx, and try again.",
    );
  }
  throw new DocError("unsupported_file_type", "Only DOCX or PDF files are supported.");
}

async function validateDocx(bytes: Uint8Array): Promise<void> {
  const damaged = () => new DocError("invalid_docx", "This file could not be read. It may be damaged.");
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw damaged();
  }
  if (!zip.file(DOCUMENT_PART)) throw damaged();
  if ((await docxPageCount(bytes)) > MAX_PAGES) throw TOO_MANY_PAGES();
}

async function validatePdf(bytes: Uint8Array): Promise<void> {
  const doc = await openPdf(bytes);
  try {
    if (doc.numPages > MAX_PAGES) throw TOO_MANY_PAGES();
    let text = "";
    for (let n = 1; n <= doc.numPages && !text.trim(); n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      text += content.items.map((item) => ("str" in item ? item.str : "")).join("");
    }
    if (!text.trim()) {
      throw new DocError("unreadable_pdf", "No text could be read from this PDF. If it's a scanned image, upload a DOCX file instead.");
    }
  } finally {
    await doc.loadingTask.destroy();
  }
}

/** Runs every upload check and returns the sniffed type, or throws DocError with the matching code. */
export async function validateUpload(bytes: Uint8Array): Promise<"docx" | "pdf"> {
  checkSize(bytes);
  const type = sniffFileType(bytes);
  if (type === "docx") await validateDocx(bytes);
  else await validatePdf(bytes);
  return type;
}
