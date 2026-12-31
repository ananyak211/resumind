import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SuggestionCard } from "@/components/SuggestionCard";
import type { SuggestionDecision } from "@/lib/suggestions";
import type { Suggestion } from "@/lib/types";

afterEach(cleanup);

const SUGGESTION: Suggestion = {
  bullet_id: "p2",
  original: "Helped migrate the billing service.",
  suggested: "Led the migration of the billing service.",
  reason: "Addresses 'Strong Python'.",
  supporting_requirement: "Strong Python",
};

function setup(decision: SuggestionDecision = { status: "pending" }, location: string | null = "Experience — Engineer, Acme") {
  const handlers = { onAccept: vi.fn(), onEdit: vi.fn(), onReject: vi.fn(), onReset: vi.fn() };
  render(<SuggestionCard suggestion={SUGGESTION} decision={decision} location={location} busy={false} {...handlers} />);
  return { ...handlers, user: userEvent.setup() };
}

describe("SuggestionCard", () => {
  it("shows the supporting requirement, the reason, and where in the resume it is", () => {
    setup();

    expect(screen.getByText("Strong Python")).toBeTruthy();
    expect(screen.getByText("Addresses 'Strong Python'.")).toBeTruthy();
    expect(screen.getByText("Experience — Engineer, Acme")).toBeTruthy();
  });

  it("omits the location line when none is known", () => {
    setup({ status: "pending" }, null);

    expect(screen.queryByText("Experience — Engineer, Acme")).toBeNull();
  });

  /** Every word is wrapped in its own <span>; a non-empty className marks it as changed. */
  function wordSpans(container: HTMLElement): { word: string; changed: boolean }[] {
    return [...container.querySelectorAll("span")]
      .map((el) => ({ word: el.textContent ?? "", changed: el.className !== "" }))
      .filter((t) => t.word.trim().length > 0);
  }

  it("highlights only the changed words on each side of the diff, leaving the shared tail alone", () => {
    setup();

    const [original, suggested] = screen.getAllByText(
      (_, el) => el?.tagName === "P" && (el.className as string).includes("diffText"),
    );
    expect(original.textContent).toBe("Helped migrate the billing service.");
    expect(suggested.textContent).toBe("Led the migration of the billing service.");

    expect(wordSpans(original)).toEqual([
      { word: "Helped", changed: true },
      { word: "migrate", changed: true },
      { word: "the", changed: false },
      { word: "billing", changed: false },
      { word: "service.", changed: false },
    ]);
    expect(wordSpans(suggested)).toEqual([
      { word: "Led", changed: true },
      { word: "the", changed: true },
      { word: "migration", changed: true },
      { word: "of", changed: true },
      { word: "the", changed: false },
      { word: "billing", changed: false },
      { word: "service.", changed: false },
    ]);
  });

  it("has no status badge while pending", () => {
    setup();

    expect(screen.queryByText("Accepted")).toBeNull();
    expect(screen.queryByText("Rejected")).toBeNull();
  });

  it.each([
    ["accepted" as const, "Accepted"],
    ["rejected" as const, "Rejected"],
  ])("shows a %s badge", (status, label) => {
    setup({ status });

    expect(screen.getByText(label)).toBeTruthy();
  });

  it("marks an edited suggestion as authored by the user", () => {
    setup({ status: "edited", text: "Owned the billing migration end to end." });

    expect(screen.getByText("Edited by you")).toBeTruthy();
    expect(screen.getByText("Your edit (new)")).toBeTruthy(); // diff column label
    const [, edited] = screen.getAllByText(
      (_, el) => el?.tagName === "P" && (el.className as string).includes("diffText"),
    );
    expect(edited.textContent).toBe("Owned the billing migration end to end.");
  });

  it("calls onAccept, onReject and onReset", async () => {
    const { onAccept, onReject, onReset, user } = setup({ status: "edited", text: "x" });

    await user.click(screen.getByRole("button", { name: "Accept" }));
    await user.click(screen.getByRole("button", { name: "Reject" }));
    await user.click(screen.getByRole("button", { name: "Reset" }));

    expect(onAccept).toHaveBeenCalledOnce();
    expect(onReject).toHaveBeenCalledOnce();
    expect(onReset).toHaveBeenCalledOnce();
  });

  it("disables Reset while pending, and Accept/Reject once already in that state", () => {
    const { rerender } = render(
      <SuggestionCard suggestion={SUGGESTION} decision={{ status: "pending" }} location={null} busy={false} onAccept={vi.fn()} onEdit={vi.fn()} onReject={vi.fn()} onReset={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: "Reset" })).toHaveProperty("disabled", true);

    rerender(
      <SuggestionCard suggestion={SUGGESTION} decision={{ status: "accepted" }} location={null} busy={false} onAccept={vi.fn()} onEdit={vi.fn()} onReject={vi.fn()} onReset={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: "Accept" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Reject" })).toHaveProperty("disabled", false);
  });

  it("edits the suggestion: Save commits the typed text, Cancel discards it", async () => {
    const { onEdit, user } = setup();

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const input = screen.getByLabelText("Your wording");
    await user.clear(input);
    await user.type(input, "Reworded in my own words.");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onEdit).toHaveBeenCalledWith("Reworded in my own words.");
    expect(screen.queryByLabelText("Your wording")).toBeNull(); // edit mode closed

    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Your wording"));
    await user.type(screen.getByLabelText("Your wording"), "Something else entirely.");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onEdit).toHaveBeenCalledOnce(); // the cancelled edit was never committed
    expect(screen.queryByLabelText("Your wording")).toBeNull();
  });

  it("cannot save an empty edit", async () => {
    const { onEdit, user } = setup();

    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Your wording"));

    expect(screen.getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
    expect(onEdit).not.toHaveBeenCalled();
  });
});
