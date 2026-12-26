import { describe, expect, it } from "vitest";
import { MIN_TEXT_CONTRAST, contrastRatio } from "./contrast";
import {
  DEFAULT_STYLE,
  STYLES,
  allCombinations,
  cardCssVariables,
  isStyleId,
  resolveStyle,
} from "./styles";

describe("contrast (AC7)", () => {
  it("computes known WCAG ratios", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });

  const combos = allCombinations();
  it("has 29 combinations: 5 per style, 4 for Fioritura", () => {
    expect(combos).toHaveLength(29);
    for (const style of Object.values(STYLES)) expect(style.palettes).toHaveLength(style.id === "fioritura" ? 4 : 5);
  });

  it.each(combos.map((c) => [`${c.style.id} / ${c.def.name}`, c] as const))(
    "%s: ink, accent and button text reach 4.5:1",
    (_name, { def }) => {
      const { bg, ink, accent } = def.colors;
      expect(contrastRatio(ink, bg)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio(accent, bg)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      // "Rispondi": accent as background, bg as text: the same ratio, asserted both ways.
      expect(contrastRatio(bg, accent)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    },
  );

  it("every colour is a #rrggbb value and ids are unique inside a style", () => {
    for (const style of Object.values(STYLES)) {
      expect(new Set(style.palettes.map((p) => p.id)).size).toBe(style.palettes.length);
      for (const palette of style.palettes) {
        for (const value of [...Object.values(palette.colors), ...palette.dots]) expect(value).toMatch(/^#[0-9a-f]{6}$/i);
        expect(palette.name.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("styles", () => {
  it("keeps the archive ids and the palette names of the design", () => {
    expect(Object.keys(STYLES)).toEqual(["ceralacca", "fioritura", "fedi", "nero-oro", "champagne", "luci"]);
    expect(STYLES.ceralacca.palettes.map((p) => p.name)).toEqual(["Salvia e rosso", "Cipria e bordeaux", "Azzurro e blu", "Avorio e oro", "Papavero e cachi"]);
    expect(STYLES.luci.palettes.map((p) => p.name)).toEqual(["Tramonto", "Notte blu", "Crepuscolo", "Ora verde", "Papavero e cachi"]);
  });

  it("Papavero e cachi is in every style once, with the same two dots", () => {
    for (const style of Object.values(STYLES)) {
      const found = style.palettes.filter((p) => p.name === "Papavero e cachi");
      expect(found.map((p) => p.dots), style.id).toEqual([["#a62d02", "#e07a2c"]]);
    }
  });

  it("starts from Ceralacca and Nero e oro, first palette", () => {
    expect(resolveStyle("wedding", null, null)).toMatchObject({ palette: 1, style: { id: "ceralacca" } });
    expect(resolveStyle("party", undefined, undefined).style.id).toBe(DEFAULT_STYLE.party);
  });

  it("an unknown style, a style of the other event or a bad palette falls back, never throws", () => {
    expect(resolveStyle("wedding", "luci", 2).style.id).toBe("ceralacca");
    expect(resolveStyle("party", "nope", 9)).toMatchObject({ palette: 1, style: { id: "nero-oro" } });
    expect(resolveStyle("wedding", "fedi", 4).def.name).toBe("Seta blu notte");
    // Fioritura has four: a fifth falls back to its first
    expect(resolveStyle("wedding", "fioritura", 5)).toMatchObject({ palette: 1, def: { id: "pesca" } });
    expect(resolveStyle("party", "champagne", 5)).toMatchObject({ palette: 5, def: { id: "papavero" } });
    expect(isStyleId("__proto__")).toBe(false);
  });

  it("gives the CSS variables of design section 4", () => {
    expect(Object.keys(cardCssVariables(STYLES.fedi.palettes[0].colors))).toEqual([
      "--inv-bg", "--inv-ink", "--inv-accent", "--inv-edge", "--inv-seal",
    ]);
  });
});
