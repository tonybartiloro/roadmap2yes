import type { FileKind } from "./limits";

/**
 * What a file is (BR13: decided by the content, not by the name). `sniffMime` reads the first bytes the service
 * holds; `guessType` is only the phone's guess, before sending, so that the server can reserve the space.
 */
const ascii = (bytes: Uint8Array, from: number, length: number) =>
  String.fromCharCode(...bytes.subarray(from, from + length));

const startsWith = (bytes: Uint8Array, signature: number[]) =>
  signature.every((value, i) => bytes[i] === value);

/** ISO base media (`ftyp`): HEIC, AVIF, MP4 and QuickTime share the box, the brands tell them apart. */
function fromBrands(head: Uint8Array): string | null {
  const size = ((head[0]! << 24) | (head[1]! << 16) | (head[2]! << 8) | head[3]!) >>> 0;
  if (size < 12) return null;
  const major = ascii(head, 8, 4);
  const brands = [major];
  for (let at = 16; at + 4 <= Math.min(size, head.length); at += 4) brands.push(ascii(head, at, 4));
  const has = (...names: string[]) => names.some((name) => brands.includes(name));

  if (["avif", "avis"].includes(major)) return "image/avif";
  if (["heic", "heix", "heim", "heis", "hevc", "hevx"].includes(major)) return "image/heic";
  if (["mif1", "msf1"].includes(major)) {
    if (has("avif", "avis")) return "image/avif";
    return has("heic", "heix", "hevc", "hevx") ? "image/heic" : "image/heif";
  }
  if (major === "qt  ") return "video/quicktime";
  if (/^3g[p2]/.test(major)) return "video/3gpp";
  // Sound alone is not a video.
  if (["M4A ", "M4B ", "M4P "].includes(major)) return null;
  return has("isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ", "MSNV", "dash")
    ? "video/mp4"
    : null;
}

/** JPEG, PNG, WebP, GIF, HEIC/AVIF, MP4/MOV; null for anything else (HTML and SVG included). */
export function sniffMime(head: Uint8Array): string | null {
  if (head.length < 12) return null;
  if (startsWith(head, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (ascii(head, 0, 6) === "GIF87a" || ascii(head, 0, 6) === "GIF89a") return "image/gif";
  if (ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 4) === "WEBP") return "image/webp";
  if (ascii(head, 4, 4) === "ftyp") return fromBrands(head);
  return null;
}

const BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  avif: "image/avif",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  "3gp": "video/3gpp",
};

/** What `sniffMime` can say: nothing else is accepted when a file is declared. */
const ACCEPTED = new Set(Object.values(BY_EXTENSION));
/** Other names phones give to the same things. */
const ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/heic-sequence": "image/heic",
  "image/heif-sequence": "image/heif",
  "video/x-m4v": "video/mp4",
  "video/3gpp2": "video/3gpp",
};

/**
 * From what the phone says (`File.type` is often empty for HEIC), else from the name. Null = not a photo or
 * video: refused before sending.
 */
export function guessType(name: string, type: string): { kind: FileKind; mime: string } | null {
  const said = type.toLowerCase();
  const mime = said
    ? (ALIASES[said] ?? said)
    : BY_EXTENSION[name.slice(name.lastIndexOf(".") + 1).toLowerCase()];
  if (!mime || !ACCEPTED.has(mime)) return null;
  return { kind: mime.startsWith("image/") ? "photo" : "video", mime };
}
