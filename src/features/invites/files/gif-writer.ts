import type { Palette } from "gifenc";

/**
 * Writes the GIF of an invitation. The usual encoders look for exactly the same run of colours seen before; this one,
 * when there is none, also takes a run that is nearly the same (`loss`). So the flowers that move keep 255 colours at
 * the weight they had with 63: with few colours shadows and petals break into stripes.
 */

/** A palette and, for each colour of 5-6-5 bits, its nearest one: found the first time it is needed, -1 before. */
export type Table = Readonly<{ palette: Palette; nearest: Int16Array }>;

export const tableOf = (palette: Palette): Table => ({
  palette,
  nearest: new Int16Array(65536).fill(-1),
});

function nearestTo(palette: Palette, r: number, g: number, b: number): number {
  let best = 0;
  let least = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const [pr, pg, pb] = palette[i]!;
    const far = (pr - r) ** 2 + (pg - g) ** 2 + (pb - b) ** 2;
    if (far < least) {
      least = far;
      best = i;
    }
  }
  return best;
}

function fromTable({ palette, nearest }: Table, r: number, g: number, b: number): number {
  const key = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
  const known = nearest[key]!;
  if (known >= 0) return known;
  return (nearest[key] = nearestTo(palette, (r & 248) | 4, (g & 252) | 2, (b & 248) | 4));
}

/** What is on screen: the colours painted so far, 3 bytes a pixel. */
export type Screen = { readonly colors: Uint8Array; begun: boolean };

export const screenOf = (pixels: number): Screen => ({
  colors: new Uint8Array(pixels * 3),
  begun: false,
});

export type GifWriter = Readonly<{
  /**
   * A whole frame, painted over the one before. A pixel that hardly changed stays "as before" (the index after the last
   * colour, so a table has at most 255). `loss`: how far a colour can be from the right one, 0 = not at all.
   */
  frame(rgba: Uint8ClampedArray, table: Table, screen: Screen, delay: number, loss: number): void;
  /** Full rows from `top`, every pixel with the nearest of up to 256 colours. */
  band(rgba: Uint8ClampedArray, palette: Palette, top: number, delay: number): void;
  size(): number;
  finish(): Uint8Array<ArrayBuffer>;
}>;

const MAX_CODES = 4096;

/** `first`: the palette of the first frame, the one of the whole file. Plays once: nothing says to repeat. */
export function createGifWriter(width: number, height: number, first: Palette): GifWriter {
  let bytes = new Uint8Array(1 << 20);
  let length = 0;
  const put = (...values: number[]) => {
    if (length + values.length > bytes.length) {
      const larger = new Uint8Array(bytes.length * 2);
      larger.set(bytes);
      bytes = larger;
    }
    for (const value of values) bytes[length++] = value;
  };
  const word = (value: number) => put(value & 255, value >> 8);
  const colors = (palette: Palette, depth: number) => {
    for (let i = 0; i < 1 << depth; i++) put(...(palette[i] ?? [0, 0, 0]));
  };

  /** The runs already written, as a tree: the first longer run, the next one as long, the colour it ends with. */
  const child = new Int16Array(MAX_CODES);
  const sibling = new Int16Array(MAX_CODES);
  const ending = new Uint8Array(MAX_CODES);

  for (const letter of "GIF89a") put(letter.charCodeAt(0));
  word(width);
  word(height);
  put(0xf7, 0, 0); // a palette of 256 for the whole file
  colors(first, 8);
  let pictures = 0;

  /** Timing, place, palette and pixels of a picture. `pick`: the index of a pixel; `like`: another one that will do. */
  const picture = (
    {
      top,
      rows,
      palette,
      delay,
      same,
    }: { top: number; rows: number; palette: Palette; delay: number; same: number },
    pick: (pixel: number) => number,
    like: ((pixel: number, index: number) => number) | null,
    painted: ((pixel: number, index: number) => void) | null,
  ) => {
    const depth = Math.max(2, Math.ceil(Math.log2(same < 0 ? palette.length : same + 1)));
    const clearing = same >= 0 && pictures > 0;
    put(0x21, 0xf9, 4, 4 | (clearing ? 1 : 0));
    word(Math.round(delay / 10));
    put(clearing ? same : 0, 0, 0x2c, 0, 0);
    word(top);
    word(width);
    word(rows);
    if (pictures === 0) put(0);
    else {
      put(0x80 | (depth - 1));
      colors(palette, depth);
    }
    // the first picture reads the palette of the file, always of 256
    const bits = pictures === 0 ? 8 : depth;
    pictures++;
    put(bits);

    let block = length;
    put(0);
    let held = 0;
    let waiting = 0;
    let size = bits + 1;
    const clear = 1 << bits;
    let count = 0;
    const write = (code: number) => {
      held |= code << waiting;
      waiting += size;
      for (; waiting >= 8; waiting -= 8, held >>>= 8) byte(held & 255);
    };
    const byte = (value: number) => {
      if (length - block === 256) {
        bytes[block] = 255;
        block = length;
        put(0);
      }
      put(value);
    };
    const restart = () => {
      write(clear);
      child.fill(-1);
      size = bits + 1;
      count = clear + 2;
    };
    restart();
    let run = -1;
    for (let i = 0; i < width * rows; i++) {
      let index = pick(i);
      if (run < 0) run = index;
      else {
        let found = -1;
        let near = -1;
        let least = 1;
        for (let code = child[run]!; code >= 0; code = sibling[code]!) {
          if (ending[code] === index) {
            found = code;
            break;
          }
          const far = like ? like(i, ending[code]!) : 1;
          if (far < least) {
            least = far;
            near = code;
          }
        }
        if (found < 0) found = near;
        if (found >= 0) {
          run = found;
          index = ending[found]!;
        } else {
          write(run);
          if (count === MAX_CODES) restart();
          else {
            ending[count] = index;
            sibling[count] = child[run]!;
            child[run] = count;
            if (count === 1 << size && size < 12) size++;
            count++;
          }
          run = index;
        }
      }
      painted?.(i, index);
    }
    write(run);
    if (count === 1 << size && size < 12) size++;
    write(clear + 1);
    if (waiting > 0) byte(held & 255);
    bytes[block] = length - block - 1;
    put(0);
  };

  return {
    frame(rgba, table, screen, delay, loss) {
      const { palette } = table;
      const same = palette.length;
      const shown = screen.colors;
      const { begun } = screen;
      const limit = loss * loss;
      picture(
        { top: 0, rows: height, palette, delay, same },
        (i) => {
          const r = rgba[i * 4]!;
          const g = rgba[i * 4 + 1]!;
          const b = rgba[i * 4 + 2]!;
          const index = fromTable(table, r, g, b);
          if (!begun) return index;
          const s = i * 3;
          const off =
            Math.abs(shown[s]! - r) + Math.abs(shown[s + 1]! - g) + Math.abs(shown[s + 2]! - b);
          // The eye sees a small step in the dark, not in the light. A wider margin leaves ghosts of what moved away.
          if (off < 3 + (r + g + b) / 114) return same;
          const color = palette[index]!;
          const best = Math.abs(color[0] - r) + Math.abs(color[1] - g) + Math.abs(color[2] - b);
          return off <= best ? same : index;
        },
        begun && loss > 0
          ? (i, index) => {
              const p = i * 4;
              const s = i * 3;
              const color = index === same ? null : palette[index]!;
              const r = (color ? color[0] : shown[s]!) - rgba[p]!;
              const g = (color ? color[1] : shown[s + 1]!) - rgba[p + 1]!;
              const b = (color ? color[2] : shown[s + 2]!) - rgba[p + 2]!;
              return (r * r + g * g + b * b) / limit;
            }
          : null,
        (i, index) => {
          if (index === same) return;
          shown.set(palette[index]!, i * 3);
        },
      );
      screen.begun = true;
    },
    band(rgba, palette, top, delay) {
      const known = new Map<number, number>();
      picture(
        { top, rows: rgba.length / 4 / width, palette, delay, same: -1 },
        (i) => {
          const p = i * 4;
          const key = (rgba[p]! << 16) | (rgba[p + 1]! << 8) | rgba[p + 2]!;
          let index = known.get(key);
          if (index === undefined) {
            index = nearestTo(palette, rgba[p]!, rgba[p + 1]!, rgba[p + 2]!);
            known.set(key, index);
          }
          return index;
        },
        null,
        null,
      );
    },
    size: () => length,
    finish() {
      put(0x3b);
      return bytes.slice(0, length);
    },
  };
}
