import { afterAll, describe, expect, it } from "vitest";

import { closeBrowser } from "@/lib/doc/pdf";
import { chromiumAvailable, imageOnlyPdf, sampleDocx, textPdf } from "@/lib/doc/test-helpers";
import { MAX_UPLOAD_BYTES, sniffFileType, validateUpload } from "@/lib/doc/validate";

afterAll(closeBrowser);

async function rejectionCode(bytes: Uint8Array): Promise<string> {
  try {
    await validateUpload(bytes);
    return "accepted";
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
}

const ascii = (text: string) => new TextEncoder().encode(text);

describe("validateUpload", () => {
  it.skipIf(!chromiumAvailable)("accepts the sample DOCX", async () => {
    expect(await validateUpload(sampleDocx())).toBe("docx");
  }, 60_000);

  it("accepts a one-page text PDF", async () => {
    expect(await validateUpload(await textPdf(["Jordan Lee - a short one-page resume."]))).toBe("pdf");
  });

  it("rejects a PDF longer than 3 pages", async () => {
    expect(await rejectionCode(await textPdf(["Page {n} of a long resume."], 5))).toBe("too_many_pages");
  });

  it("rejects a file over 5 MB", async () => {
    const big = new Uint8Array(MAX_UPLOAD_BYTES + 1 + 9);
    big.set(ascii("%PDF-1.4\n"));
    expect(await rejectionCode(big)).toBe("file_too_large");
  });

  it("rejects an empty file", async () => {
    expect(await rejectionCode(new Uint8Array())).toBe("empty_file");
  });

  it("rejects a file that isn't DOCX or PDF, whatever its name", async () => {
    expect(await rejectionCode(new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]))).toBe("unsupported_file_type");
    expect(await rejectionCode(ascii("just plain text"))).toBe("unsupported_file_type");
  });

  it("rejects a password-protected (OLE2-wrapped) file", async () => {
    const ole = new Uint8Array(108);
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(await rejectionCode(ole)).toBe("password_protected");
  });

  it("rejects a damaged DOCX", async () => {
    expect(await rejectionCode(ascii("PK\x03\x04this is not a real zip body"))).toBe("invalid_docx");
  });

  it("rejects a damaged PDF", async () => {
    expect(await rejectionCode(ascii("%PDF-1.4\nthis is not a real pdf body"))).toBe("invalid_pdf");
  });

  it("rejects a scanned / image-only PDF", async () => {
    expect(await rejectionCode(await imageOnlyPdf())).toBe("unreadable_pdf");
  });
});

describe("sniffFileType", () => {
  it("reads the type from the bytes", async () => {
    expect(sniffFileType(sampleDocx())).toBe("docx");
    expect(sniffFileType(await textPdf(["x"]))).toBe("pdf");
  });
});
