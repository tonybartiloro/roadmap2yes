/**
 * A zip without compression (photos and videos are already compressed), built as a Blob that points at the data
 * instead of copying it. No ZIP64: what would need it is refused.
 */

export type ZipEntry = {
  name: string;
  data: Blob;
  /** CRC-32 of the data, from `crc32`. */
  crc: number;
  modified?: Date;
};

export class ZipTooBigError extends Error {
  constructor() {
    super("Too big for a zip without ZIP64");
    this.name = "ZipTooBigError";
  }
}

const MAX_32 = 0xffffffff;
const MAX_16 = 0xffff;

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** Incremental: give the previous answer with the next chunk. */
export function crc32(bytes: Uint8Array, previous = 0): number {
  let crc = ~previous >>> 0;
  for (let i = 0; i < bytes.length; i++) crc = TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  return ~crc >>> 0;
}

/** Version 2.0; bit 11 = the name is UTF-8; method 0 = stored. */
const VERSION = 20;
const UTF8_FLAG = 0x0800;

function record(fields: (readonly [2 | 4, number])[], name: Uint8Array): Uint8Array<ArrayBuffer> {
  const size = fields.reduce((sum, [width]) => sum + width, 0);
  const bytes = new Uint8Array(size + name.length);
  const view = new DataView(bytes.buffer);
  let at = 0;
  for (const [width, value] of fields) {
    if (width === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += width;
  }
  bytes.set(name, at);
  return bytes;
}

/** DOS date and time, in the computer's own time; 1980 is the first year it can say. */
function dosTime(at: Date): { date: number; time: number } {
  const year = Math.max(at.getFullYear(), 1980);
  return {
    date: ((year - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate(),
    time: (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1),
  };
}

export function zipBlob(entries: readonly ZipEntry[]): Blob {
  if (entries.length >= MAX_16) throw new ZipTooBigError();
  const body: BlobPart[] = [];
  const directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const { name, data, crc, modified } of entries) {
    const encoded = new TextEncoder().encode(name.normalize("NFC"));
    const size = data.size;
    if (size >= MAX_32 || offset >= MAX_32 || encoded.length > MAX_16) throw new ZipTooBigError();
    const { date, time } = dosTime(modified ?? new Date(1980, 0, 1));
    // The fields that the local header and the directory share.
    const shared: (readonly [2 | 4, number])[] = [
      [2, VERSION],
      [2, UTF8_FLAG],
      [2, 0],
      [2, time],
      [2, date],
      [4, crc],
      [4, size],
      [4, size],
      [2, encoded.length],
      [2, 0],
    ];
    const local = record([[4, 0x04034b50], ...shared], encoded);
    directory.push(
      record(
        [
          [4, 0x02014b50],
          [2, VERSION],
          ...shared,
          [2, 0], // comment
          [2, 0], // disk
          [2, 0], // internal attributes
          [4, 0], // external attributes
          [4, offset],
        ],
        encoded,
      ),
    );
    body.push(local, data);
    offset += local.length + size;
  }
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  if (offset >= MAX_32 || directorySize >= MAX_32) throw new ZipTooBigError();
  const end = record(
    [
      [4, 0x06054b50],
      [2, 0],
      [2, 0],
      [2, entries.length],
      [2, entries.length],
      [4, directorySize],
      [4, offset],
      [2, 0],
    ],
    new Uint8Array(),
  );
  return new Blob([...body, ...directory, end], { type: "application/zip" });
}
