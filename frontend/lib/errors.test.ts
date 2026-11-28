import { describe, expect, it } from "vitest";

import { ApiError, MAX_UPLOAD_BYTES, checkFileBeforeUpload, messageFor } from "@/lib/errors";

function file(name: string, size: number): File {
  const f = new File(["x"], name);
  Object.defineProperty(f, "size", { value: size });
  return f;
}

describe("checkFileBeforeUpload", () => {
  it("accepts a .docx up to 5 MB", () => {
    expect(checkFileBeforeUpload(file("Resume.DOCX", MAX_UPLOAD_BYTES))).toBeNull();
  });

  it("accepts a .pdf up to 5 MB", () => {
    expect(checkFileBeforeUpload(file("Resume.PDF", MAX_UPLOAD_BYTES))).toBeNull();
  });

  it.each([
    ["resume.doc", 1000, /Only Word .docx or PDF/],
    ["resume.txt", 1000, /Only Word .docx or PDF/],
    ["resume.docx", MAX_UPLOAD_BYTES + 1, /larger than 5 MB/],
    ["resume.docx", 0, /couldn't read this file/],
  ])("rejects %s (%i bytes)", (name, size, message) => {
    expect(checkFileBeforeUpload(file(name, size))).toMatch(message);
  });
});

describe("messageFor", () => {
  it("explains known server error codes", () => {
    expect(messageFor(new ApiError(422, "password_protected"))).toMatch(/password-protected/);
    expect(messageFor(new ApiError(0, "network_error"))).toMatch(/couldn't reach the server/);
  });

  it("falls back for unknown codes and other errors", () => {
    expect(messageFor(new ApiError(500, "weird"))).toBe("Something went wrong. Please try again.");
    expect(messageFor(new Error("boom"))).toBe("Something went wrong. Please try again.");
  });
});
