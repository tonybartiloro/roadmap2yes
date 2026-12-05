import { describe, expect, it } from "vitest";
import { giftsToCsv, type GiftsCsvReceived } from "./csv-export";

const row = (over: Partial<GiftsCsvReceived>): GiftsCsvReceived => ({
  itemId: null,
  giver: "Mario",
  what: "Vaso",
  amountCents: null,
  receivedOn: "2026-11-01",
  thankedOn: null,
  notes: null,
  deleted: false,
  ...over,
});

const lines = (csv: string) => csv.replace("﻿", "").split("\r\n");

describe("giftsToCsv (AC13)", () => {
  it("AC13: neutralises formulas in Da chi, Cosa and Note (=, +, -, @, tab, CR)", () => {
    for (const lead of ["=", "+", "-", "@", "\t", "\r"]) {
      const csv = giftsToCsv(
        [],
        [row({ giver: `${lead}g`, what: `${lead}w`, notes: `${lead}n` })],
      );
      expect(csv).toContain(`'${lead}g`);
      expect(csv).toContain(`'${lead}w`);
      expect(csv).toContain(`'${lead}n`);
    }
  });

  it("AC13: quotes semicolons, quotes and line breaks", () => {
    const csv = giftsToCsv([], [row({ giver: 'A;"B"', notes: "uno\ndue" })]);
    expect(csv).toContain('"A;""B"""');
    expect(csv).toContain('"uno\ndue"');
  });

  it("AC13: amounts with a decimal comma, ISO dates, empty cells for null", () => {
    const csv = giftsToCsv(
      [],
      [
        row({ amountCents: 123456, thankedOn: "2026-11-05" }),
        row({ amountCents: 10, giver: "B" }),
        row({ amountCents: null, giver: "C" }),
      ],
    );
    expect(lines(csv).slice(1, 4)).toEqual([
      "2026-11-01;Mario;Vaso;1234,56;2026-11-05;",
      "2026-11-01;B;Vaso;0,10;;",
      "2026-11-01;C;Vaso;;;",
    ]);
  });

  it("AC13: the BOM leads the file and deleted rows are excluded", () => {
    const csv = giftsToCsv([], [row({ giver: "Viva" }), row({ giver: "Morta", deleted: true })]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("Viva");
    expect(csv).not.toContain("Morta");
  });

  it("AC13: Cosa is the entry name, also when the entry was deleted", () => {
    const csv = giftsToCsv([{ id: "i1", name: "Frullatore" }], [row({ itemId: "i1", what: null })]);
    expect(lines(csv)[1]).toBe("2026-11-01;Mario;Frullatore;;;");
  });
});
