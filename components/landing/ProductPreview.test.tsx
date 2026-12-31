// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { ProductPreview } from "@/components/landing/ProductPreview";

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() {
      return false;
    },
  })) as typeof window.matchMedia;
});

afterEach(cleanup);

describe("Product preview", () => {
  it("shows the finished tailored resume when motion is reduced", () => {
    render(<ProductPreview />);

    expect(screen.getByText("How Resumind works")).not.toBeNull();
    expect(screen.getByText("Priya Shah · Product Analyst")).not.toBeNull();
    expect(screen.getByText(/Ran 14 A\/B experiments on checkout/)).not.toBeNull();
    expect(screen.getByText("Priya_Shah_Acme.docx")).not.toBeNull();
  });
});
