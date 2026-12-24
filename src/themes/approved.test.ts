import { describe, expect, it } from "vitest";
import {
  APPROVED_THEME_IDS,
  currentThemeId,
  getTheme,
  resolveThemeId,
  retiredThemeName,
} from "./approved";

/** FEAT-2026-029 AC1, plan table 1: every name that may be saved, the theme shown and the label. */
const SAVED: ReadonlyArray<readonly [string, string, string | null]> = [
  ["giardino", "giardino", null],
  ["essenziale", "giardino", "Essenziale"],
  ["art-deco", "giardino", "Art déco"],
  ["velluto", "velluto", null],
  ["rosa-antico", "velluto", "Rosa antico"],
  ["toscana", "velluto", "Toscana"],
  ["boho", "velluto", "Boho"],
  ["sera", "velluto", "Sera"],
  ["vivace", "velluto", "Vivace"],
  ["mediterraneo", "mediterraneo", null],
  ["amalfi", "mediterraneo", "Amalfi"],
  ["provenza", "provenza", null],
];

const UNKNOWN = [
  "",
  "Giardino",
  "TOSCANA",
  "nope",
  "<script>",
  "constructor",
  "__proto__",
  null,
  undefined,
  7,
];

describe("translation of the saved theme names", () => {
  it("offers 4 themes and covers all 12 saved names", () => {
    expect(APPROVED_THEME_IDS).toEqual(["giardino", "velluto", "mediterraneo", "provenza"]);
    expect(new Set(SAVED.map(([name]) => name)).size).toBe(12);
  });

  it.each(SAVED)("%s is shown as %s", (saved, shown, label) => {
    expect(currentThemeId(saved)).toBe(shown);
    expect(retiredThemeName(saved)).toBe(label);
    expect(getTheme(saved).id).toBe(shown);
    // Translated BEFORE the check: a removed name never falls to the next source.
    expect(resolveThemeId(saved, "provenza")).toBe(shown);
    expect(resolveThemeId(null, saved)).toBe(shown);
  });

  it.each(UNKNOWN)("%j is unknown", (value) => {
    expect(currentThemeId(value)).toBeNull();
    expect(retiredThemeName(value)).toBeNull();
  });
});
