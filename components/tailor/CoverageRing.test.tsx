// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CoverageRing } from "@/components/tailor/CoverageRing";

describe("CoverageRing", () => {
  it("renders the before value when there's no after yet", () => {
    render(<CoverageRing before={42} after={null} />);
    expect(screen.getByLabelText("Coverage 42%")).not.toBeNull();
    expect(screen.getByText("Coverage before tailoring")).not.toBeNull();
  });

  it("renders before → after once coverage_after is known", () => {
    render(<CoverageRing before={42} after={78} />);
    expect(screen.getByLabelText("Coverage 78%")).not.toBeNull();
  });
});
