// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DeviceCopyCard } from "./DeviceCopyCard";

describe("after the wedding (REV-10)", () => {
  it("offers no switch that could only fail, and says why", () => {
    render(<DeviceCopyCard over />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText(/il telefono non ne tiene più una copia/)).toBeTruthy();
  });
});
