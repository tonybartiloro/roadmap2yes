// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { parseGuestsCsv } from "@/domain/guests/csv-import";
import { ImportPreview } from "./ImportPreview";

const NOTE = "Le colonne «presenza» e «preferenze alimentari» vengono ignorate";

function preview(text: string) {
  const result = parseGuestsCsv(text, {
    partners: { a: "Marco", b: "Anna" },
    groups: [],
    guests: [],
  });
  if (!result.ok) throw new Error(result.code);
  return result;
}

afterEach(cleanup);

describe("ImportPreview note on the RSVP columns (AC12)", () => {
  it.each([
    ["header, 10 columns", "nome;note;presenza;preferenze alimentari\nMario;;sì;Vegano"],
    ["no header, 10 columns", "Mario;;adulto;;;;;;sì;Vegano"],
  ])("says the columns are ignored (%s)", (_label, text) => {
    render(<ImportPreview preview={preview(text)} />);
    const note = screen.getByRole("note");
    expect(note.textContent).toContain(NOTE);
    expect(note.textContent).toContain("le risposte si cambiano dall'app");
  });

  it("shows no note for an 8-column file", () => {
    render(<ImportPreview preview={preview("nome;cognome\nMario;Rossi")} />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});
