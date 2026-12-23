import { describe, expect, it } from "vitest";
import { deadlineLine, formatDateIt, formatDayIt, formatTimeIt, clockIt } from "./dates";
import {
  coupleMark,
  cleanName,
  coupleNames,
  inviteNames,
  joinNames,
  orderPeople,
  viWord,
} from "./names";

describe("names (BR1, BR2)", () => {
  it("lists adults, children, infants, keeping the given order inside each band", () => {
    const names = inviteNames([
      { firstName: "Nina", category: "infant" },
      { firstName: "Sofia", category: "child" },
      { firstName: "Marta", category: "adult" },
      { firstName: "Leo", category: "child" },
      { firstName: "Luca", category: "adult" },
    ]);
    expect(names).toEqual(["Marta", "Luca", "Sofia", "Leo", "Nina"]);
    expect(joinNames(names)).toBe("Marta, Luca, Sofia, Leo e Nina");
  });

  it("joins one, two, three names", () => {
    expect(joinNames([])).toBe("");
    expect(joinNames(["Anna"])).toBe("Anna");
    expect(joinNames(["Marta", "Luca"])).toBe("Marta e Luca");
    expect(joinNames(["Anna", "Paolo", "Zoë"])).toBe("Anna, Paolo e Zoë");
  });

  it("is stable, does not mutate, and the same name twice stays twice", () => {
    const input = [
      { firstName: "Marco", category: "adult" as const },
      { firstName: "Marco", category: "adult" as const },
    ];
    expect(orderPeople(input)).toEqual(input);
    expect(joinNames(inviteNames(input))).toBe("Marco e Marco");
  });

  it("REV2-4: with the server's positions that order is the truth, even a child first or a newcomer last", () => {
    const withPosition = [
      { firstName: "Sofia", category: "child" as const, position: 0 },
      { firstName: "Marta", category: "adult" as const, position: 1 },
      { firstName: "Luca", category: "adult" as const, position: 2 },
      { firstName: "Paolo", category: "adult" as const, position: 3 },
    ];
    expect(joinNames(inviteNames([...withPosition].reverse()))).toBe("Sofia, Marta, Luca e Paolo");
    // one person without a position: the order is not known, the default (age) applies
    expect(
      inviteNames([...withPosition.slice(0, 3), { firstName: "Leo", category: "child" }]),
    ).toEqual(["Marta", "Luca", "Sofia", "Leo"]);
  });

  it("cleans spaces, drops empty names, composes accents", () => {
    expect(cleanName("  Maria   Grazia ")).toBe("Maria Grazia");
    expect(cleanName("Zoe\u0308")).toBe("Zoë");
    expect(
      inviteNames([
        { firstName: "  ", category: "adult" },
        { firstName: "Łukasz", category: "adult" },
      ]),
    ).toEqual(["Łukasz"]);
  });

  it("'ti' for one person, 'vi' for more", () => {
    expect(viWord(1)).toBe("ti");
    expect(viWord(2)).toBe("vi");
    expect(viWord(12)).toBe("vi");
  });
});

describe("couple order and a partner without a name (AC4, BR4)", () => {
  it("follows the chosen order", () => {
    expect(coupleNames("Jolanda", "Tito")).toEqual(["Jolanda", "Tito"]);
    expect(coupleNames("Jolanda", "Tito", 2)).toEqual(["Tito", "Jolanda"]);
  });

  it("leaves out a partner without a name; none at all gives an empty list", () => {
    expect(coupleNames("Jolanda", null, 2)).toEqual(["Jolanda"]);
    expect(coupleNames(" ", "Tito")).toEqual(["Tito"]);
    expect(coupleNames(null, undefined)).toEqual([]);
  });
});

describe("dates and times in Italian", () => {
  it("formats a date without zero or weekday", () => {
    expect(formatDateIt("2027-06-12")).toBe("12 giugno 2027");
    expect(formatDateIt("2027-03-01")).toBe("1 marzo 2027");
    expect(formatDateIt("2027-12-31")).toBe("31 dicembre 2027");
    expect(formatDateIt("2027-02-30")).toBeNull();
    expect(formatDateIt(null)).toBeNull();
    expect(formatDateIt("giugno 2027")).toBeNull();
    expect(formatDayIt("2027-06-12")).toBe("sabato 12 giugno 2027");
    expect(formatDayIt("2028-02-29")).toBe("martedì 29 febbraio 2028");
    expect(formatDayIt("2022-12-31")).toBe("sabato 31 dicembre 2022");
    expect(formatDayIt("2027-02-30")).toBeNull();
    expect(formatDayIt(null)).toBeNull();
  });

  it("formats the time as 'ore 16.30' and 'dalle 21.30'; no time, no line", () => {
    expect(formatTimeIt("wedding", "16:30")).toBe("ore 16.30");
    expect(formatTimeIt("party", "21:30")).toBe("dalle 21.30");
    expect(formatTimeIt("party", "21:30:00")).toBe("dalle 21.30");
    expect(formatTimeIt("wedding", "09:05")).toBe("ore 9.05");
    expect(formatTimeIt("wedding", "00:00")).toBe("ore 0.00");
    expect(formatTimeIt("wedding", null)).toBeNull();
    expect(formatTimeIt("wedding", "24:00")).toBeNull();
    expect(clockIt("7:30")).toBeNull();
  });

  it("deadline line: still there on the day itself, gone the day after (BR6)", () => {
    expect(deadlineLine("2027-06-12", "2027-06-11")).toBe("Risposte entro il 12 giugno.");
    expect(deadlineLine("2027-06-12", "2027-06-12")).toBe("Risposte entro il 12 giugno.");
    expect(deadlineLine("2027-06-12", "2027-06-13")).toBeNull();
    expect(deadlineLine("2027-06-08", "2027-06-01")).toBe("Risposte entro l'8 giugno.");
    expect(deadlineLine("2027-06-11", "2027-06-01")).toBe("Risposte entro l'11 giugno.");
    expect(deadlineLine(null, "2027-06-13")).toBeNull();
  });
});

it("the seal has the initials of whoever has a name", () => {
  expect(coupleMark(["Jolanda", "Tito"])).toBe("J&T");
  expect(coupleMark(["Zoë"])).toBe("Z");
  expect(coupleMark([])).toBe("");
});
