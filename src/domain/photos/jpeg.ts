/**
 * BR10: a preview never says where the photo was taken. The phone removes every metadata segment from what its
 * canvas wrote (Safari adds Exif), and the server accepts only a JPEG that has none.
 */
type Segment = { from: number; to: number; drop: boolean };

const label = (data: Uint8Array, at: number, text: string) =>
  [...text].every((char, i) => data[at + i] === char.charCodeAt(0));

/** APP0 (JFIF), the colour profile (APP2) and Adobe's colour flag (APP14) stay; other APPn and comments do not. */
function isMetadata(data: Uint8Array, marker: number, body: number): boolean {
  if (marker === 0xfe) return true;
  if (marker < 0xe0 || marker > 0xef) return false;
  if (marker === 0xe0) return !label(data, body, "JFIF\0");
  if (marker === 0xe2) return !label(data, body, "ICC_PROFILE\0");
  return marker !== 0xee;
}

/** The parts of the file between the start and the end marker; null if it is not a whole JPEG. */
function segments(data: Uint8Array): { parts: Segment[]; end: number } | null {
  if (data[0] !== 0xff || data[1] !== 0xd8) return null;
  const parts: Segment[] = [];
  let at = 2;
  while (at + 1 < data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1]!;
    if (marker === 0xff) {
      at += 1; // padding
      continue;
    }
    if (marker === 0xd9) return { parts, end: at + 2 };
    const length = (data[at + 2]! << 8) | data[at + 3]!;
    let next = at + 2 + length;
    if (!(length >= 2) || next > data.length) return null;
    if (marker === 0xda) {
      // Entropy data goes on until a marker that is neither a stuffed byte nor a restart.
      while (next + 1 < data.length) {
        const after = data[next + 1]!;
        if (data[next] === 0xff && after !== 0x00 && !(after >= 0xd0 && after <= 0xd7)) break;
        next += 1;
      }
    }
    parts.push({ from: at, to: next, drop: isMetadata(data, marker, at + 4) });
    at = next;
  }
  return null;
}

/** False if it is not a whole JPEG, or if it carries metadata or anything after its end. */
export function cleanJpeg(data: Uint8Array): boolean {
  const read = segments(data);
  return read !== null && read.end === data.length && !read.parts.some((part) => part.drop);
}

/** The same picture without metadata and without what follows its end; null if it is not a whole JPEG. */
export function stripJpeg(data: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const read = segments(data);
  if (!read) return null;
  const kept = read.parts.filter((part) => !part.drop);
  const out = new Uint8Array(4 + kept.reduce((sum, part) => sum + part.to - part.from, 0));
  out.set([0xff, 0xd8]);
  let at = 2;
  for (const part of kept) {
    out.set(data.subarray(part.from, part.to), at);
    at += part.to - part.from;
  }
  out.set([0xff, 0xd9], at);
  return out;
}
