import { MAX_EMAIL_GIF_BYTES } from "./answer";

const WIDTH = 600;
const HEIGHT = 750;
/**
 * The app draws 79 pictures (`GIF_FRAMES`, the last one in `GIF_BANDS` bands); the rest is margin. No picture is larger
 * than the card, so this also caps the pixels to draw at 90 × 600 × 750: a small file cannot keep a mail app busy (SEC4-5).
 */
const MAX_PICTURES = 90;

/**
 * Is this the animation the app draws? Read block by block to the end, from the bytes alone: name and type of the file
 * prove nothing. Only pictures and their timing are let through: no loop (NETSCAPE), no comments, nothing hidden after
 * the end. The pixels are not decoded: what they show cannot be checked (plan, "Sicurezza").
 */
export function isInviteGif(bytes: Uint8Array): boolean {
  if (bytes.length < 14 || bytes.length > MAX_EMAIL_GIF_BYTES) return false;
  const u16 = (at: number) => bytes[at]! | (bytes[at + 1]! << 8);
  if (String.fromCharCode(...bytes.subarray(0, 6)) !== "GIF89a") return false;
  if (u16(6) !== WIDTH || u16(8) !== HEIGHT) return false;
  const table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);

  let at = 13 + table(bytes[10]!);
  /** Moves past the data blocks; false when they run over the end. */
  const skipData = (): boolean => {
    while (at < bytes.length) {
      const size = bytes[at]!;
      at += size + 1;
      if (size === 0) return true;
    }
    return false;
  };

  let pictures = 0;
  while (at < bytes.length) {
    const block = bytes[at];
    if (block === 0x3b) return pictures > 0 && at === bytes.length - 1;
    if (block === 0x21) {
      if (bytes[at + 1] !== 0xf9 || bytes[at + 2] !== 4 || bytes[at + 7] !== 0) return false;
      at += 8;
    } else if (block === 0x2c) {
      if (pictures === MAX_PICTURES || at + 11 > bytes.length) return false;
      const [x, y, width, height] = [u16(at + 1), u16(at + 3), u16(at + 5), u16(at + 7)];
      if (width === 0 || height === 0 || x + width > WIDTH || y + height > HEIGHT) return false;
      at += 10 + table(bytes[at + 9]!);
      const codeSize = bytes[at];
      if (codeSize === undefined || codeSize < 2 || codeSize > 8 || bytes[at + 1] === 0) return false;
      at += 1;
      if (!skipData()) return false;
      pictures += 1;
    } else return false;
  }
  return false;
}
