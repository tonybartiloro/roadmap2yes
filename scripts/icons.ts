import { deflateSync } from "node:zlib";
import { svgString } from "../src/components/brand/svg";
import { DEFAULT_THEME_ID, getTheme } from "../src/themes/approved";

/** Giardino fixed colours for everything outside the page (design.md, Favicon e icone). */
const GIARDINO = getTheme(DEFAULT_THEME_ID);
export const TILE_BG = GIARDINO.light.primary;
export const TILE_FG = GIARDINO.light.primaryForeground;
export const MARK_LIGHT = GIARDINO.light.primary;
export const MARK_DARK = GIARDINO.dark.primary;

export const LOGO_PNG = { width: 280, height: 66 } as const;
export const ICO_SIZES = [16, 32, 48] as const;
export const APPLE_SIZE = 180;
/** Mark share of the side: full tile for `any`/apple/ico, ~60% for the maskable safe circle. */
export const TILE_SCALE = 0.7;
export const MASKABLE_SCALE = 0.6;

export const PWA_ICONS = [
  { file: "icon-192.png", size: 192, scale: TILE_SCALE },
  { file: "icon-512.png", size: 512, scale: TILE_SCALE },
  { file: "icon-512-maskable.png", size: 512, scale: MASKABLE_SCALE },
] as const;

export function logoFileName(themeId: string): string {
  if (!/^[a-z0-9-]+$/.test(themeId)) throw new Error(`Invalid theme id: ${themeId}`);
  return `logo-${themeId}.png`;
}

/** Solid square tile with the mark centred at `scale` of the side. */
export function tileSvg(size: number, scale: number): string {
  const m = size * scale;
  const o = (size - m) / 2;
  const mark = svgString({ variant: "mark", color: TILE_FG, decorative: true }).replace(
    "<svg ",
    `<svg x="${o}" y="${o}" width="${m}" height="${m}" `,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="${TILE_BG}"/>${mark}</svg>`;
}

/** `icon.svg`: the mark, recoloured by the browser's colour scheme, transparent background. */
export function iconSvg(): string {
  const svg = svgString({ variant: "mark", color: "currentColor", decorative: true });
  const style = `<style>svg{color:${MARK_LIGHT}}@media(prefers-color-scheme:dark){svg{color:${MARK_DARK}}}</style>`;
  return svg.replace(/^(<svg[^>]*>)/, `$1${style}`);
}

/** Standalone `public/brand/{logo,mark}.svg`: named, Giardino primary, no size. */
export function brandSvg(variant: "logo" | "mark"): string {
  return svgString({ variant, color: TILE_BG });
}

/** Email logo: the theme's light primary on transparent. */
export function logoSvg(color: string): string {
  return svgString({ variant: "logo", color, decorative: true });
}

/** ICO container with embedded PNG images (Vista+; every current browser). */
export function buildIco(images: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt8(0, e + 2);
    header.writeUInt8(0, e + 3);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(png.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.png)]);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  let c = 0xffffffff;
  for (const b of body) c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}

/** Encodes raw 8-bit RGBA pixels as a PNG (colour type 6, filter 0). */
export function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** PNG colour type from IHDR (6 = 8-bit RGBA). */
export function pngColorType(png: Buffer): number {
  return png.readUInt8(25);
}

/** Width and height from a PNG's IHDR. */
export function pngSize(png: Buffer): { width: number; height: number } {
  if (png.subarray(1, 4).toString("ascii") !== "PNG") throw new Error("Not a PNG");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}
