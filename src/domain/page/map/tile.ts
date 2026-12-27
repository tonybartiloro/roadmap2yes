/**
 * Reader of Mapbox Vector Tiles (protobuf), just what the drawing needs and no dependency. The bytes
 * are untrusted: every length is checked and the work is capped, so what is broken or huge is `null`.
 */
export type TileValue = string | number | boolean;
export type TileFeature = {
  /** 1 point, 2 line, 3 polygon. */
  type: 1 | 2 | 3;
  tags: Readonly<Record<string, TileValue>>;
  /** Flat `[x, y, x, y…]` in tile units, one list per part or ring. */
  parts: number[][];
};
export type TileLayer = { name: string; extent: number; features: TileFeature[] };

const MAX_BYTES = 1_048_576;
const MAX_FEATURES = 60_000;
const MAX_POINTS = 600_000;
const MAX_COORDINATE = 1_000_000;

class Cursor {
  pos = 0;
  constructor(readonly bytes: Uint8Array) {}

  get done(): boolean {
    return this.pos >= this.bytes.length;
  }

  /** Up to 64 bits, as a number: values beyond 2^53 lose precision, none of ours get there. */
  varint(): number {
    let value = 0;
    let scale = 1;
    for (let i = 0; i < 10; i++) {
      const byte = this.bytes[this.pos++];
      if (byte === undefined) throw new Error("truncated");
      value += (byte & 0x7f) * scale;
      if (byte < 0x80) return value;
      scale *= 128;
    }
    throw new Error("varint too long");
  }

  take(length: number): Uint8Array {
    if (length > this.bytes.length - this.pos) throw new Error("truncated");
    const out = this.bytes.subarray(this.pos, this.pos + length);
    this.pos += length;
    return out;
  }

  block(): Uint8Array {
    return this.take(this.varint());
  }

  skip(wire: number): void {
    if (wire === 0) this.varint();
    else if (wire === 1) this.take(8);
    else if (wire === 2) this.block();
    else if (wire === 5) this.take(4);
    else throw new Error("unknown wire type");
  }
}

/** Calls `read` for every field of a message; `read` returns false for those it does not want. */
function fields(bytes: Uint8Array, read: (field: number, wire: number, at: Cursor) => boolean) {
  const at = new Cursor(bytes);
  while (!at.done) {
    const key = at.varint();
    const wire = key % 8;
    if (!read(Math.floor(key / 8), wire, at)) at.skip(wire);
  }
}

const utf8 = new TextDecoder();
const unzigzag = (n: number) => (n % 2 === 0 ? n / 2 : -(n + 1) / 2);

function readValue(bytes: Uint8Array): TileValue {
  let value: TileValue = "";
  fields(bytes, (field, wire, at) => {
    if (field === 1 && wire === 2) value = utf8.decode(at.block());
    else if ((field === 2 && wire === 5) || (field === 3 && wire === 1)) {
      const raw = at.take(wire === 5 ? 4 : 8);
      const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      value = wire === 5 ? view.getFloat32(0, true) : view.getFloat64(0, true);
    } else if ((field === 4 || field === 5) && wire === 0) value = at.varint();
    else if (field === 6 && wire === 0) value = unzigzag(at.varint());
    else if (field === 7 && wire === 0) value = at.varint() !== 0;
    else return false;
    return true;
  });
  return value;
}

type Budget = { features: number; points: number };

function readGeometry(bytes: Uint8Array, budget: Budget): number[][] {
  const at = new Cursor(bytes);
  const parts: number[][] = [];
  let part: number[] | null = null;
  let x = 0;
  let y = 0;
  while (!at.done) {
    const command = at.varint();
    const id = command % 8;
    const count = Math.floor(command / 8);
    // ClosePath: the ring is closed when it is drawn
    if (id === 7) continue;
    if (id !== 1 && id !== 2) throw new Error("unknown command");
    for (let i = 0; i < count; i++) {
      x += unzigzag(at.varint());
      y += unzigzag(at.varint());
      if (Math.abs(x) > MAX_COORDINATE || Math.abs(y) > MAX_COORDINATE) throw new Error("far");
      if (--budget.points < 0) throw new Error("too many points");
      if (id === 1) parts.push((part = [x, y]));
      else if (part) part.push(x, y);
      else throw new Error("line before move");
    }
  }
  return parts;
}

function readFeature(
  bytes: Uint8Array,
  keys: string[],
  values: TileValue[],
  budget: Budget,
): TileFeature | null {
  let type = 0;
  let geometry: Uint8Array | null = null;
  let pairs: Uint8Array | null = null;
  fields(bytes, (field, wire, at) => {
    if (field === 2 && wire === 2) pairs = at.block();
    else if (field === 3 && wire === 0) type = at.varint();
    else if (field === 4 && wire === 2) geometry = at.block();
    else return false;
    return true;
  });
  if ((type !== 1 && type !== 2 && type !== 3) || !geometry) return null;
  // no prototype: a key such as `__proto__` is just a key
  const tags: Record<string, TileValue> = Object.create(null);
  if (pairs) {
    const at = new Cursor(pairs);
    while (!at.done) {
      const key = keys[at.varint()];
      const value = values[at.varint()];
      if (key !== undefined && value !== undefined) tags[key] = value;
    }
  }
  return { type, tags, parts: readGeometry(geometry, budget) };
}

function readLayer(bytes: Uint8Array, wanted: ReadonlySet<string>, budget: Budget) {
  let name = "";
  let extent = 4096;
  const raw: Uint8Array[] = [];
  const keys: string[] = [];
  const values: Uint8Array[] = [];
  fields(bytes, (field, wire, at) => {
    if (field === 1 && wire === 2) name = utf8.decode(at.block());
    else if (field === 2 && wire === 2) raw.push(at.block());
    else if (field === 3 && wire === 2) keys.push(utf8.decode(at.block()));
    else if (field === 4 && wire === 2) values.push(at.block());
    else if (field === 5 && wire === 0) extent = at.varint();
    else return false;
    return true;
  });
  if (!wanted.has(name)) return null;
  if (extent < 1 || extent > 65_536) throw new Error("bad extent");
  budget.features -= raw.length;
  if (budget.features < 0) throw new Error("too many features");
  const decoded = values.map(readValue);
  const features = raw.flatMap((one) => readFeature(one, keys, decoded, budget) ?? []);
  return { name, extent, features };
}

/** The wanted layers of one tile, or `null` if the bytes are not a tile we can trust. */
export function readTile(bytes: Uint8Array, wanted: ReadonlySet<string>): TileLayer[] | null {
  if (bytes.length > MAX_BYTES * 4) return null;
  try {
    const budget: Budget = { features: MAX_FEATURES, points: MAX_POINTS };
    const layers: TileLayer[] = [];
    fields(bytes, (field, wire, at) => {
      if (field !== 3 || wire !== 2) return false;
      const layer = readLayer(at.block(), wanted, budget);
      if (layer) layers.push(layer);
      return true;
    });
    return layers;
  } catch {
    return null;
  }
}
