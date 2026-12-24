import { describe, expect, it } from "vitest";
import { familyVariables, latinFacesOf, neededFaces, pickFiles } from "./check-font-budget";
import { THEMES } from "../src/themes/catalog";

const face = (family: string, weight: string, style: string, file: string) =>
  `@font-face{unicode-range:U+??,U+131;font-family:${family};src:url(../media/${file})format("woff2");font-weight:${weight};font-style:${style}}`;

const VARIABLES =
  '.a{--font-cormorant-garamond:"cormorant", "cormorant Fallback"}' +
  '.b{--font-cormorant-garamond-italic:"cormorantItalic", "cormorantItalic Fallback"}' +
  '.c{--font-figtree:"Figtree", "Figtree Fallback"}' +
  "[data-theme]{--font-body:var(--font-figtree), sans-serif}";

const APP =
  face("cormorant", "600", "normal", "h.woff2") +
  face("cormorantItalic", "500", "italic", "i.woff2") +
  face("Figtree", "400", "normal", "b.woff2") +
  face("Figtree", "600", "normal", "b.woff2");

const needed = neededFaces(THEMES[0]!, familyVariables(VARIABLES));
const pick = (css: string) => pickFiles(needed, latinFacesOf(css, "/x/chunks"), (f) => f.length);

describe("check:fonts, what a page really downloads (FEAT-2026-029 AC11)", () => {
  it("resolves the family names behind the variables", () => {
    expect(needed.map((n) => `${n.family} ${n.weight} ${n.style}`)).toEqual([
      "cormorant 600 normal",
      "cormorantItalic 500 italic",
      "Figtree 400 normal",
      "Figtree 600 normal",
    ]);
  });

  it("counts one file per face", () => {
    expect(pick(APP)).toEqual({
      files: ["/x/media/h.woff2", "/x/media/i.woff2", "/x/media/b.woff2"],
      failures: [],
    });
  });

  it("fails when another sheet declares the same face, and counts the heaviest", () => {
    const result = pick(APP + face("cormorant", "600", "normal", "variable-and-bigger.woff2"));
    expect(result.files[0]).toBe("/x/media/variable-and-bigger.woff2");
    expect(result.failures).toEqual(['"cormorant" 600 normal is declared by 2 different files']);
  });

  it("fails on a missing face", () => {
    expect(pick("").failures).toHaveLength(4);
  });
});
