// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SideIndex } from "./SideIndex";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

afterEach(() => cleanup());

describe("SideIndex", () => {
  it('marks the current link as "page", in a named nav with named groups', () => {
    render(
      <SideIndex
        label="Opzioni"
        current="look"
        groups={[
          {
            title: "Voi",
            entries: [{ id: "me", label: "Profili", href: "/altro/profili" }],
          },
          { entries: [{ id: "look", label: "Aspetto", href: "/altro/aspetto" }] },
        ]}
      />,
    );
    expect(screen.getByRole("navigation", { name: "Opzioni" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Voi" })).toBeTruthy();
    const current = screen.getByRole("link", { name: "Aspetto" });
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Profili" }).hasAttribute("aria-current")).toBe(false);
  });

  it('marks the current button as "true" and reports the chosen one', () => {
    const onSelect = vi.fn();
    render(
      <SideIndex
        label="Mesi"
        current="late"
        onSelect={onSelect}
        groups={[
          {
            entries: [
              { id: "late", label: "In ritardo", count: 3, late: true },
              { id: "2027-02", label: "Febbraio", count: 1 },
            ],
          },
        ]}
      />,
    );
    const late = screen.getByRole("button", { name: "In ritardo 3" });
    expect(late.getAttribute("aria-current")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Febbraio 1" }));
    expect(onSelect).toHaveBeenCalledWith("2027-02");
  });
});
