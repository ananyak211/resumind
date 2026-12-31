import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ExperienceChatScreen } from "@/components/ExperienceChatScreen";
import { mockApi } from "@/tests/fakeApi";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CHAT = "GET /resumes/resume-1/jobs/job-1/chat";
const SEND = "POST /resumes/resume-1/jobs/job-1/chat";
const STATEMENTS = "PUT /resumes/resume-1/jobs/job-1/statements";

function renderScreen(handlers: Record<string, unknown> = {}) {
  const api = mockApi({ [CHAT]: { body: { messages: [], drafts: {} } }, ...handlers });
  render(<ExperienceChatScreen resumeId="resume-1" jobId="job-1" />);
  return { ...api, user: userEvent.setup() };
}

describe("ExperienceChatScreen", () => {
  it("shows a hint when the chat is empty", async () => {
    renderScreen();

    expect(await screen.findByText(/It only drafts a statement for something you actually/)).toBeTruthy();
  });

  it("loads existing history and drafts", async () => {
    renderScreen({
      [CHAT]: {
        body: {
          messages: [
            { role: "user", text: "I once set up CI for a side project" },
            { role: "assistant", text: "Tell me more about that." },
          ],
          drafts: {
            "preferred_skills.0": {
              requirement_id: "preferred_skills.0",
              requirement_text: "CI/CD experience",
              text: "Set up a CI pipeline for a side project.",
            },
          },
        },
      },
    });

    expect(await screen.findByText("I once set up CI for a side project")).toBeTruthy();
    expect(screen.getByText("Tell me more about that.")).toBeTruthy();
    expect(screen.getByText("CI/CD experience")).toBeTruthy();
    expect(screen.getByText("Set up a CI pipeline for a side project.")).toBeTruthy();
  });

  it("sends a message and appends the assistant's reply", async () => {
    const api = renderScreen({
      [SEND]: {
        body: {
          messages: [
            { role: "user", text: "I helped mentor two junior engineers" },
            { role: "assistant", text: "Got it — what did that mentoring involve?" },
          ],
          drafts: {},
        },
      },
    });

    await screen.findByLabelText("Message");
    await api.user.type(screen.getByLabelText("Message"), "I helped mentor two junior engineers");
    await api.user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Got it — what did that mentoring involve?")).toBeTruthy();
    expect(api.bodyOf(SEND)).toEqual({ message: "I helped mentor two junior engineers" });
  });

  it("sends on Enter, and inserts a newline on Shift+Enter instead", async () => {
    const api = renderScreen({
      [SEND]: { body: { messages: [{ role: "user", text: "Line one" }], drafts: {} } },
    });

    const input = await screen.findByLabelText("Message");
    await api.user.type(input, "Line one{Shift>}{Enter}{/Shift}Line two");
    expect((input as HTMLTextAreaElement).value).toBe("Line one\nLine two");

    await api.user.keyboard("{Enter}");

    await vi.waitFor(() => expect(api.bodyOf(SEND)).toEqual({ message: "Line one\nLine two" }));
  });

  it("rejects an empty message without contacting the server", async () => {
    const api = renderScreen();

    await screen.findByLabelText("Message");
    await api.user.click(screen.getByRole("button", { name: "Send" }));

    expect(screen.getByRole("alert").textContent).toBe("Type a message before sending.");
    expect(api.calls.some((c) => c.key === SEND)).toBe(false);
  });

  it("saves a draft as the statement for its requirement", async () => {
    const api = renderScreen({
      [CHAT]: {
        body: {
          messages: [],
          drafts: {
            "preferred_skills.0": {
              requirement_id: "preferred_skills.0",
              requirement_text: "CI/CD experience",
              text: "Set up a CI pipeline for a side project.",
            },
          },
        },
      },
      [STATEMENTS]: { body: { resume_id: "resume-1", job_id: "job-1", mapped: true, items: [] } },
    });

    const useButton = await screen.findByRole("button", { name: "Add to resume" });
    await api.user.click(useButton);

    expect(await screen.findByRole("button", { name: "Added ✓" })).toBeTruthy();
    expect(api.bodyOf(STATEMENTS)).toEqual({
      statements: { "preferred_skills.0": "Set up a CI pipeline for a side project." },
    });
  });

  it("clicking a prompt suggestion fills the message input", async () => {
    const api = renderScreen();

    await screen.findByLabelText("Message");
    await api.user.click(screen.getByRole("button", { name: "Describe my leadership experience" }));

    expect(screen.getByLabelText("Message")).toHaveProperty("value", "Describe my leadership experience");
  });

  it("edits a draft before adding it to the resume", async () => {
    const api = renderScreen({
      [CHAT]: {
        body: {
          messages: [],
          drafts: {
            "preferred_skills.0": {
              requirement_id: "preferred_skills.0",
              requirement_text: "CI/CD experience",
              text: "Set up a CI pipeline for a side project.",
            },
          },
        },
      },
      [STATEMENTS]: { body: { resume_id: "resume-1", job_id: "job-1", mapped: true, items: [] } },
    });

    await api.user.click(await screen.findByRole("button", { name: "Edit" }));
    const editBox = screen.getByLabelText("Edit draft for CI/CD experience");
    await api.user.clear(editBox);
    await api.user.type(editBox, "Built and maintained a CI pipeline for a side project.");
    await api.user.click(screen.getByRole("button", { name: "Add to resume" }));

    await screen.findByRole("button", { name: "Added ✓" });
    expect(api.bodyOf(STATEMENTS)).toEqual({
      statements: { "preferred_skills.0": "Built and maintained a CI pipeline for a side project." },
    });
  });

  it("copies a draft to the clipboard", async () => {
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const api = renderScreen({
      [CHAT]: {
        body: {
          messages: [],
          drafts: {
            "preferred_skills.0": {
              requirement_id: "preferred_skills.0",
              requirement_text: "CI/CD experience",
              text: "Set up a CI pipeline for a side project.",
            },
          },
        },
      },
    });

    await api.user.click(await screen.findByRole("button", { name: "Copy" }));

    expect(writeText).toHaveBeenCalledWith("Set up a CI pipeline for a side project.");
    await screen.findByRole("button", { name: "Copied" });
  });

  it("explains a chat failure and lets the user try again", async () => {
    const api = renderScreen({ [SEND]: { status: 502, body: { error: { code: "llm_error" } } } });

    await screen.findByLabelText("Message");
    await api.user.type(screen.getByLabelText("Message"), "Here's something I did");
    await api.user.click(screen.getByRole("button", { name: "Send" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/couldn't finish/);
    expect(screen.getByRole("button", { name: "Send" })).toHaveProperty("disabled", false);
  });
});
