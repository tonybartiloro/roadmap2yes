// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Chip } from "./Chip";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

afterEach(() => cleanup());

describe("Chip", () => {
  it("says whether it is chosen and asks for the opposite", async () => {
    const change = vi.fn();
    const { rerender } = render(
      <Chip pressed={false} onPressedChange={change}>
        In attesa
      </Chip>,
    );
    const chip = screen.getByRole("button", { name: "In attesa", pressed: false });
    await userEvent.click(chip);
    expect(change).toHaveBeenLastCalledWith(true);

    rerender(
      <Chip pressed onPressedChange={change}>
        In attesa
      </Chip>,
    );
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(chip);
    expect(change).toHaveBeenLastCalledWith(false);
  });
});
