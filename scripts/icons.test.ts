import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { THEMES } from "../src/themes/catalog";
import {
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
    expect(svg).toContain("#43573f");
    expect(svg).toContain("#a9c3a5");
    expect(svg).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  });
  it("maskable tile keeps the mark inside the safe circle", () => {
    const m = PWA_ICONS.find((i) => i.file.includes("maskable"));
    expect(m?.scale).toBeLessThanOrEqual(0.6);
    expect(tileSvg(512, 0.6)).toContain('width="307.2"');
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
      const png = ico.subarray(ico.readUInt32LE(6 + 16 * i + 12));
      expect(pngColorType(png)).toBe(6);
      expect(png[24]).toBe(8);
    });
  });
  it("has one 280x66 logo per theme", () => {
    for (const t of THEMES) {
      const p = `public/brand/email/${logoFileName(t.id)}`;
      expect(existsSync(join(root, p))).toBe(true);
      expect(pngSize(read(p))).toEqual(LOGO_PNG);
    }
    expect(existsSync(join(root, "src/app/icon.svg"))).toBe(true);
  });
});
