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
  it("has 24 combinations, 4 per style", () => {
    expect(combos).toHaveLength(24);
    for (const style of Object.values(STYLES)) expect(style.palettes).toHaveLength(4);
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
      expect(new Set(style.palettes.map((p) => p.id)).size).toBe(4);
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
    expect(STYLES.ceralacca.palettes.map((p) => p.name)).toEqual(["Salvia e rosso", "Cipria e bordeaux", "Azzurro e blu", "Avorio e oro"]);
    expect(STYLES.luci.palettes.map((p) => p.name)).toEqual(["Tramonto", "Notte blu", "Crepuscolo", "Ora verde"]);
  });

  it("starts from Ceralacca and Nero e oro, first palette", () => {
    expect(resolveStyle("wedding", null, null)).toMatchObject({ palette: 1, style: { id: "ceralacca" } });
    expect(resolveStyle("party", undefined, undefined).style.id).toBe(DEFAULT_STYLE.party);
  });

  it("an unknown style, a style of the other event or a bad palette falls back, never throws", () => {
    expect(resolveStyle("wedding", "luci", 2).style.id).toBe("ceralacca");
    expect(resolveStyle("party", "nope", 9)).toMatchObject({ palette: 1, style: { id: "nero-oro" } });
    expect(resolveStyle("wedding", "fedi", 4).def.name).toBe("Seta blu notte");
    expect(isStyleId("__proto__")).toBe(false);
  });

  it("gives the CSS variables of design section 4", () => {
    expect(Object.keys(cardCssVariables(STYLES.fedi.palettes[0].colors))).toEqual([
      "--inv-bg", "--inv-ink", "--inv-accent", "--inv-edge", "--inv-seal",
    ]);
  });
});
