import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UploadForm } from "@/components/UploadForm";
import { sampleResume } from "@/tests/fixtures";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup() {
  const onUploaded = vi.fn();
  const user = userEvent.setup({ applyAccept: false });
  render(<UploadForm onUploaded={onUploaded} />);
  return { user, onUploaded, input: screen.getByLabelText("Resume file") as HTMLInputElement };
}

function mockFetch(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const docx = () => new File(["PK"], "resume.docx");
const pdf = () => new File(["%PDF"], "resume.pdf", { type: "application/pdf" });

describe("UploadForm", () => {
  it("has a labelled file input and a submit button", () => {
    setup();

    expect(screen.getByLabelText("Resume file").getAttribute("type")).toBe("file");
    expect(screen.getByRole("button", { name: "Upload and review" })).toBeTruthy();
  });

  it("asks for a file when none is chosen and moves focus to the input", async () => {
    const { user, input } = setup();

    await user.click(screen.getByRole("button", { name: "Upload and review" }));

    expect(screen.getByRole("alert").textContent).toBe("Choose a .docx or .pdf file to upload.");
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("rejects unsupported file types without contacting the server", async () => {
    const fetchMock = mockFetch(201, {});
    const { user, input } = setup();

    await user.upload(input, new File(["old doc"], "resume.doc", { type: "application/msword" }));
    await user.click(screen.getByRole("button", { name: "Upload and review" }));

    expect(screen.getByRole("alert").textContent).toMatch(/Only Word .docx or PDF/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uploads a .pdf file", async () => {
    const resume = sampleResume();
    const fetchMock = mockFetch(201, resume);
    const { user, input, onUploaded } = setup();

    await user.upload(input, pdf());
    await user.click(screen.getByRole("button", { name: "Upload and review" }));

    await vi.waitFor(() => expect(onUploaded).toHaveBeenCalledWith(resume));
    expect((fetchMock.mock.calls[0][1].body as FormData).get("file")).toBeInstanceOf(File);
  });

  it.each([
    ["password_protected", 422, /password-protected/],
    ["invalid_docx", 422, /may be damaged/],
    ["invalid_pdf", 422, /couldn't read this PDF/],
    ["unreadable_pdf", 422, /No text could be read/],
    ["unsupported_file_type", 415, /Only Word .docx or PDF/],
    ["file_too_large", 413, /larger than 5 MB/],
  ])("explains the server's %s error", async (code, status, message) => {
    mockFetch(status, { error: { code, message: "server text" } });
    const { user, input, onUploaded } = setup();

    await user.upload(input, docx());
    await user.click(screen.getByRole("button", { name: "Upload and review" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(message);
    expect(onUploaded).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Upload and review" })).toHaveProperty("disabled", false);
  });

  it("uploads the file and hands back the parsed resume", async () => {
    const resume = sampleResume();
    const fetchMock = mockFetch(201, resume);
    const { user, input, onUploaded } = setup();

    await user.upload(input, docx());
    await user.click(screen.getByRole("button", { name: "Upload and review" }));

    await vi.waitFor(() => expect(onUploaded).toHaveBeenCalledWith(resume));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/resumes$/);
    expect(init.method).toBe("POST");
    expect((init.body as FormData).get("file")).toBeInstanceOf(File);
  });
});
