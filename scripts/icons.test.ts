import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_THEME_ID, getTheme } from "../src/themes/approved";
import { THEMES } from "../src/themes/catalog";
import {
  brandSvg,
  ICO_SIZES,
  LOGO_PNG,
  PWA_ICONS,
  buildIco,
  encodeRgbaPng,
  iconSvg,
  logoFileName,
  pngColorType,
  pngSize,
  tileSvg,
} from "./icons";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p));

describe("buildIco", () => {
  it("writes a valid header and directory", () => {
    const a = Buffer.from("aaaa");
    const b = Buffer.from("bbbbbb");
    const ico = buildIco([
      { size: 16, png: a },
      { size: 32, png: b },
    ]);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(2);
    expect(ico[6]).toBe(16);
    expect(ico.readUInt32LE(6 + 8)).toBe(4);
    expect(ico.readUInt32LE(6 + 12)).toBe(38);
    expect(ico.readUInt32LE(22 + 12)).toBe(42);
    expect(ico.subarray(38).toString()).toBe("aaaabbbbbb");
  });
});

describe("encodeRgbaPng", () => {
  it("writes an 8-bit RGBA PNG of the given size", () => {
    const png = encodeRgbaPng(2, 3, new Uint8Array(2 * 3 * 4));
    expect(pngSize(png)).toEqual({ width: 2, height: 3 });
    expect(pngColorType(png)).toBe(6);
    expect(png[24]).toBe(8);
  });
});

describe("naming and svg", () => {
  it("names one logo per theme and rejects unsafe ids", () => {
    expect(logoFileName("giardino")).toBe("logo-giardino.png");
    expect(() => logoFileName("../x")).toThrow();
  });
  it("icon.svg switches colour with the scheme and has no external reference", () => {
    const svg = iconSvg();
    expect(svg).toContain("prefers-color-scheme:dark");
    const g = getTheme(DEFAULT_THEME_ID);
    expect(svg).toContain(`color:${g.light.primary}`);
    expect(svg).toContain(`color:${g.dark.primary}`);
    expect(svg).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  });
  it("maskable mark lies inside the 80% safe circle", () => {
    const m = PWA_ICONS.find((i) => i.file.includes("maskable"));
    expect(m?.scale).toBeLessThanOrEqual(0.6);
    const size = 512;
    const svg = tileSvg(size, m?.scale ?? 1);
    const [, x, y, w] = /<svg x="([\d.]+)" y="([\d.]+)" width="([\d.]+)"/.exec(svg) ?? [];
    const box = Number(w) / 64;
    const c = size / 2;
    // Farthest corner of the drawn mark (rings reach x 6.5..57.5, y 4.75..57.5 of 64).
    const far = Math.max(
      ...[6.5, 57.5].flatMap((px) =>
        [4.75, 57.5].map((py) => Math.hypot(Number(x) + px * box - c, Number(y) + py * box - c)),
      ),
    );
    expect(far).toBeLessThanOrEqual(0.4 * size);
  });
  it("brand SVGs are named and use the Giardino primary", () => {
    for (const v of ["logo", "mark"] as const) {
      expect(brandSvg(v)).toContain('role="img"');
      expect(brandSvg(v)).toContain(getTheme(DEFAULT_THEME_ID).light.primary);
    }
  });
});

describe("committed files", () => {
  it("has icons with the right dimensions", () => {
    expect(pngSize(read("src/app/apple-icon.png"))).toEqual({ width: 180, height: 180 });
    for (const { file, size } of PWA_ICONS) {
      expect(pngSize(read(`public/icons/${file}`))).toEqual({ width: size, height: size });
    }
  });
  it("has a 16/32/48 favicon.ico", () => {
    const ico = read("src/app/favicon.ico");
    expect(ico.readUInt16LE(4)).toBe(ICO_SIZES.length);
    ICO_SIZES.forEach((s, i) => {
      expect(ico[6 + 16 * i]).toBe(s);
      const len = ico.readUInt32LE(6 + 16 * i + 8);
      const off = ico.readUInt32LE(6 + 16 * i + 12);
      const png = ico.subarray(off, off + len);
      expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
      expect(pngSize(png)).toEqual({ width: s, height: s });
      expect(pngColorType(png)).toBe(6);
      expect(png[24]).toBe(8);
    });
  });
  // All 12: emails already received still load the logos of the removed themes.
  it("has one 280x66 logo per theme name, removed ones included", () => {
    const names = [
      ...THEMES.map((t) => t.id),
      "essenziale",
      "art-deco",
      "rosa-antico",
      "toscana",
      "boho",
      "sera",
      "vivace",
      "amalfi",
    ];
    expect(new Set(names).size).toBe(12);
    for (const name of names) {
      const p = `public/brand/email/${logoFileName(name)}`;
      expect(existsSync(join(root, p))).toBe(true);
      expect(pngSize(read(p))).toEqual(LOGO_PNG);
    }
  });
  it("has generated SVGs equal to their generators", () => {
    expect(read("src/app/icon.svg").toString()).toBe(iconSvg());
    expect(read("public/brand/logo.svg").toString()).toBe(brandSvg("logo"));
    expect(read("public/brand/mark.svg").toString()).toBe(brandSvg("mark"));
  });
});
