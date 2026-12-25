// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProgrammeEntry } from "./ProgrammeEntry";

afterEach(cleanup);

const EMPTY = "Gli orari e i luoghi, per chi ha detto sì.";

describe("the box of the programme in Inviti (FEAT-2026-037, AC1)", () => {
  it.each([
    ["empty", 0, false, true, EMPTY, "Scrivi il programma"],
    [
      "written, off",
      7,
      false,
      true,
      "7 momenti · gli invitati non lo vedono ancora.",
      "Apri il programma",
    ],
    ["written, on", 7, true, true, "7 momenti · lo vede chi ha detto sì.", "Apri il programma"],
    ["one moment", 1, true, true, "1 momento · lo vede chi ha detto sì.", "Apri il programma"],
    ["read only", 7, true, false, "7 momenti · lo vede chi ha detto sì.", "Guarda il programma"],
    ["read only, empty", 0, false, false, EMPTY, "Guarda il programma"],
    ["read failed", null, false, false, EMPTY, "Apri il programma"],
  ] as const)("%s", (_state, count, visible, canWrite, line, button) => {
    render(<ProgrammeEntry summary={{ count, visible, canWrite }} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Programma della giornata");
    expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByRole("link", { name: button }).getAttribute("href")).toBe(
      "/invitati/programma",
    );
  });
});
