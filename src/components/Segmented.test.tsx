// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Segmented } from "./Segmented";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

afterEach(() => cleanup());

const options = [
  { value: "miei", label: "Miei" },
  { value: "tutti", label: "Tutti", testId: "all" },
] as const;

describe("Segmented", () => {
  it("is a named group of pressed buttons that reports only a new choice", () => {
    const onChange = vi.fn();
    render(<Segmented label="Chi" value="miei" onChange={onChange} options={options} />);

    expect(screen.getByRole("group", { name: "Chi" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Miei" }).getAttribute("aria-pressed")).toBe("true");
    const all = screen.getByTestId("all");
    expect(all.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Miei" }));
    fireEvent.keyDown(all, { key: "ArrowRight" });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(all);
    expect(onChange).toHaveBeenCalledWith("tutti");
  });

  it("is as wide as its words unless the caller says otherwise", () => {
    render(
      <Segmented
        label="Chi"
        value="miei"
        onChange={() => {}}
        options={options}
        className="w-full"
      />,
    );
    const group = screen.getByRole("group");
    expect(group.classList.contains("w-full")).toBe(true);
    expect(group.classList.contains("w-fit")).toBe(false);
  });
});
