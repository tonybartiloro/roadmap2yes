import { describe, expect, it } from "vitest";
import { FLOOR, MAX_NAMES_HEIGHT, MAX_NAMES_WIDTH, MIN_READABLE, balanceLines, baseSizeFraction, layoutNames, type Measure } from "./layout";

// A deliberately wide font (0.55 em per character) so that passing here is not luck.
const measure: Measure = (text, size) => [...text].length * size * 0.55;
const NAMES = ["Anna", "Luca", "Marta", "Paolo", "Sofia", "Leo", "Nina", "Zoë", "Giulia", "Matteo", "Chiara", "Pietro", "Elena", "Franco", "Irene", "Dario", "Sara", "Elia", "Rita", "Gino"];
const SIZES: readonly (readonly [number, number])[] = [[320, 400], [360, 450], [720, 900]];

describe("layoutNames (design 2.5, BR1)", () => {
  it("follows the table of sizes", () => {
    expect(baseSizeFraction(1)).toBe(0.09);
    expect(baseSizeFraction(2)).toBe(0.09);
    expect(baseSizeFraction(3)).toBe(0.075);
    expect(baseSizeFraction(5)).toBe(0.065);
    expect(baseSizeFraction(8)).toBe(0.058);
    expect(baseSizeFraction(12)).toBe(0.052);
  });

  it.each(SIZES)("1 to 20 names at %i px: fits width and height, never empty, 12 names stay readable", (w, h) => {
    for (let n = 1; n <= 20; n += 1) {
      const names = NAMES.slice(0, n);
      const layout = layoutNames(names, w, h, measure);
      expect(layout.lines.length).toBeGreaterThan(0);
      expect(layout.size).toBeGreaterThanOrEqual(FLOOR * w - 1e-9);
      for (const line of layout.lines) expect(measure(line, layout.size)).toBeLessThanOrEqual(w * MAX_NAMES_WIDTH + 1e-9);
      expect(layout.lines.length * layout.lineHeight).toBeLessThanOrEqual(h * MAX_NAMES_HEIGHT + 1e-9);
      if (n <= 12) {
        expect(layout.size).toBeGreaterThanOrEqual(MIN_READABLE * w - 1e-9);
        expect(layout.small).toBe(false);
      }
      expect(layout.lines.join(" ").replace(/,/g, "")).toBe(
        n === 1 ? names[0] : `${names.slice(0, -1).join(" ")} e ${names[n - 1]}`,
      );
    }
  });

  it("1-2 names use 9 % of W (29, 32 and 65 px as in the design, rounded)", () => {
    expect(Math.round(layoutNames(["Marta", "Luca"], 320, 400, measure).size)).toBe(29);
    expect(Math.round(layoutNames(["Marta", "Luca"], 360, 450, measure).size)).toBe(32);
    expect(Math.round(layoutNames(["Marta", "Luca"], 720, 900, measure).size)).toBe(65);
  });

  it("more than 12 names: all there, smaller, marked small, not below 4 % of W", () => {
    const layout = layoutNames(NAMES, 320, 400, measure);
    expect(layout.small).toBe(true);
    expect(layout.size).toBeLessThanOrEqual(MIN_READABLE * 320 + 1e-9);
    expect(layout.size).toBeGreaterThanOrEqual(0.04 * 320 - 1e-9);
    // Many long names do not fit at 5.2 %: they shrink toward the floor.
    const wide = layoutNames(NAMES.map((n) => `${n}${n}${n}`), 320, 400, measure);
    expect(wide.size).toBeLessThan(MIN_READABLE * 320);
    expect(wide.lines.join(" ")).toContain("GinoGinoGino");
    expect(layout.lines.join(" ")).toContain("Gino");
  });

  it("a long name goes to the next line whole and the size shrinks for it", () => {
    const layout = layoutNames(["Maria Grazia", "D'Amico", "Łukasz"], 320, 400, measure);
    expect(layout.lines.join("|")).toContain("Maria Grazia");
    for (const line of layout.lines) expect(measure(line, layout.size)).toBeLessThanOrEqual(320 * 0.84 + 1e-9);
    const long = "Maximilianus Bartholomaeus Wolfgangus";
    const l2 = layoutNames([long], 320, 400, measure);
    expect(l2.lines.join(" ")).toBe(long);
  });

  it("a line never ends with a dangling 'e'", () => {
    for (let n = 2; n <= 9; n += 1) {
      for (const line of layoutNames(NAMES.slice(0, n), 320, 400, measure).lines) expect(line.endsWith(" e")).toBe(false);
    }
  });

  it("a name longer than a line at the floor is broken by characters, not cut", () => {
    const word = "W".repeat(60);
    const layout = layoutNames([word], 320, 400, measure);
    expect(layout.lines.join("")).toBe(word);
    for (const line of layout.lines) expect(measure(line, layout.size)).toBeLessThanOrEqual(320 * 0.84 + 1e-9);
  });

  it("no names gives no lines", () => {
    expect(layoutNames([], 320, 400, measure).lines).toEqual([]);
  });
});

describe("extreme texts (SEC2-6)", () => {
  it("balances short phrases on similar lines, with nothing lost", () => {
    expect(balanceLines("CON GIOIA VI INVITIAMO AL NOSTRO MATRIMONIO", 2)).toEqual(["CON GIOIA VI INVITIAMO", "AL NOSTRO MATRIMONIO"]);
    expect(balanceLines("uno", 2)).toEqual(["uno"]);
    expect(balanceLines("", 2)).toEqual([""]);
    expect(balanceLines("a bb ccc dddd eeeee", 3).join(" ")).toBe("a bb ccc dddd eeeee");
  });
  it("thousands of words: one pass, similar lines, all the words", () => {
    // the full search would need millions of splits and never end within the test
    const words = Array.from({ length: 6000 }, (_, i) => NAMES[i % NAMES.length]!);
    const lines = balanceLines(words.join(" "), 3);
    expect(lines).toHaveLength(3);
    expect(lines.join(" ")).toBe(words.join(" "));
    const lengths = lines.map((line) => line.length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThan(20);
  });
  it("names: the work grows with the names, not with their square", () => {
    const calls = (count: number) => {
      let n = 0;
      layoutNames(Array.from({ length: count }, (_, i) => NAMES[i % NAMES.length]!), 320, 400, (text, size) => (n++, measure(text, size)));
      return n;
    };
    expect(calls(400)).toBeLessThan(calls(200) * 2.5);
  });
});
