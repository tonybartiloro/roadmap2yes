// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OptionRow } from "./OptionRow";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

afterEach(() => cleanup());

describe("OptionRow", () => {
  it("is one link holding title, detail and extra; the icons are hidden", () => {
    render(
      <OptionRow
        href="/altro/aspetto"
        icon={<svg />}
        title="Aspetto"
        detail="Il tema dell'app."
        extra={<span>Giardino</span>}
      />,
    );
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/altro/aspetto");
    expect(link.textContent).toBe("Aspetto Il tema dell'app.Giardino");
    expect(link.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
});
