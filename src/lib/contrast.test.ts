import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APPROVED_THEME_IDS } from "@/themes/approved";
import { contrastRatio, UI_MIN, TEXT_MIN } from "@/themes/contrast";
import type { Hex } from "@/themes/types";

/**
 * FEAT-2026-010 AC15, DES-29, QA-7: axe checks the contrast of TEXT, not the 3:1 of the lines and
 * fills of the Sala (table border, free seat outline, taken seat, room frame). So the pairs the Sala
 * draws are computed here over the GENERATED themes.css, in the 12 themes, light and dark:
 *  - `border-input` (table border, free seat, labels, frame `ring-input`) against `card` (the table
 *    face and the seat labels), `muted` (the room floor) and `background` (the Elenco around it);
 *  - `bg-primary` (taken seat, the dragged table border) against the same three, and its text
 *    (`primary-foreground`) at 4.5:1.
 * No screenshot: the colour never carries the state alone (the DOM has the words, see the e2e).
 */
const css = readFileSync(join(process.cwd(), "src/app/themes.css"), "utf8");

function parse(): Map<string, Record<string, Hex>> {
  const result = new Map<string, Record<string, Hex>>();
  for (const [, selector, body] of css.matchAll(/(\[data-theme[^{]+)\{([^}]*)\}/g)) {
    const m = /data-theme="([^"]+)"\](\[data-mode="dark"\])?/.exec(selector ?? "");
    if (!m) continue;
    const tokens: Record<string, Hex> = {};
    for (const [, name, value] of (body ?? "").matchAll(/--([a-z-]+):\s*(#[0-9A-Fa-f]{6});/g)) {
      tokens[(name ?? "").replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = value as Hex;
    }
    result.set(`${m[1]}:${m[2] ? "dark" : "light"}`, tokens);
  }
  return result;
}

const themes = parse();
const SURFACES = ["card", "muted", "background"] as const;
const keys = APPROVED_THEME_IDS.flatMap((id) => [`${id}:light`, `${id}:dark`]);

describe("AC15, DES-29: the Sala's lines and fills reach 3:1 in all 12 themes, light and dark", () => {
  it("has the 12 themes in both modes", () => {
    expect(APPROVED_THEME_IDS).toHaveLength(12);
    for (const k of keys) expect(themes.has(k), k).toBe(true);
  });

  it.each(keys)("%s: border-input and bg-primary against card, muted and background", (key) => {
    const t = themes.get(key)!;
    const failures: string[] = [];
    for (const fg of ["input", "primary"] as const)
      for (const bg of SURFACES) {
        const ratio = contrastRatio(t[fg]!, t[bg]!);
        if (ratio < UI_MIN) failures.push(`${fg} on ${bg}: ${ratio.toFixed(2)}`);
      }
    expect(failures, `${key} below ${UI_MIN}:1`).toEqual([]);
  });

  it.each(keys)("%s: the name on a taken seat (primary-foreground on primary) is real text, 4.5:1", (key) => {
    const t = themes.get(key)!;
    expect(contrastRatio(t["primaryForeground"]!, t["primary"]!)).toBeGreaterThanOrEqual(TEXT_MIN);
  });
});

describe("DES-29: the Sala draws only with the two tokens (plus black on white for the print)", () => {
  const dir = join(process.cwd(), "src/features/guests");
  const files = ["MapTable.tsx", "SeatMarks.tsx", "RoomMap.tsx", "MoveBar.tsx", "UnplacedList.tsx", "TouchBanner.tsx"];
  it.each(files)("%s has no raw palette colour or hex", (file) => {
    const text = readFileSync(join(dir, file), "utf8");
    // `black` and `white` are allowed only in the print marks (SeatMarks), everything else uses tokens
    const palette = text.match(/\b(?:bg|text|border|ring|fill|stroke)-(?:red|green|blue|amber|yellow|orange|pink|purple|gray|slate|zinc|neutral|stone|emerald|sky|indigo|rose)-\d{2,3}\b/g);
    expect(palette, file).toBeNull();
    expect(text.match(/#[0-9a-fA-F]{6}\b/g), file).toBeNull();
    if (file !== "SeatMarks.tsx") expect(text.match(/\b(?:bg|border|text)-(?:black|white)\b/g), file).toBeNull();
  });
});
