import { GIFEncoder, quantize, type Palette } from "gifenc";
import type { InviteContent } from "@/domain/invites";
import type { Stage } from "../scene/stage";
import type { FontFamilies } from "../scene/text";
import { abortable } from "./encoder";

/**
 * The animation of one invitation for the email, made in the browser (plan section 4). It starts on the closed
 * invitation, which already has the names of the guests (Outlook shows only that), plays once and stays on the readable
 * one. Load this file with `import("…/files/gif")` (the runner does): it brings the GIF library, and the animation
 * comes after it. Nothing is sent from here.
 */

export const GIF_WIDTH = 360;
export const GIF_HEIGHT = 450;
export const GIF_FPS = 10;
/** Above this the file is made again with fewer colours. */
export const GIF_GOAL_BYTES = 1_500_000;
/** Above this there is no file: the server refuses it too. */
export const MAX_GIF_BYTES = 3_000_000;
/** One name for every file: the names of the guests stay out of it. */
export const GIF_FILE_NAME = "invito.gif";

/** Colours of the frames in between. One index of each palette is "as before", so these fill 8, 7 and 6 bits. */
const COLORS = [255, 127, 63] as const;
/** The first and the last frame are the ones people look at: each has a palette of its own, always full. */
const FULL = 255;
/** The scene is drawn twice as large and made smaller: small letters stay clean. */
const SCALE = 2;
/** Seconds: the closed invitation at the start, and the moment of the scene where it stops (all are readable by then). */
const LEAD = 0.5;
const STOP = 7.3;
/** Points of the animation the palette in between is made from. */
const INSTANTS = [0, 0.3, 0.5, 0.75, 1] as const;
/** Work without giving the page a turn. */
const SLICE_MS = 24;

/**
 * `unsupported`: no WebGL here. `too-big`: over 3 MB even with the fewest colours. `lost`: the browser took the drawing
 * away, as it does with a page in the background: starting again is fine.
 */
export class GifError extends Error {
  override name = "GifError";
  constructor(
    readonly reason: "unsupported" | "too-big" | "lost",
    options?: ErrorOptions,
  ) {
    super(`Invitation GIF: ${reason}`, options);
  }
}

export type GifOptions = Readonly<{
  fonts: FontFamilies;
  /** Aborting stops within a few frames, gives everything back and rejects with the reason of the signal. */
  signal: AbortSignal;
  /** From 0 to 1; it starts again from 0 when the file has to be made again with fewer colours. */
  onProgress?: (done: number) => void;
  /** Asked before every frame: a promise holds the work until it resolves (page hidden). */
  hold?: () => Promise<void> | undefined;
}>;

export const GIF_FRAMES = Math.round((LEAD + STOP + 0.5) * GIF_FPS) + 1;

/** The moment of the scene shown by a frame. The last second slows down to a stop. */
export function gifMoment(frame: number): number {
  const at = frame / GIF_FPS - LEAD;
  const brake = Math.min(1, Math.max(0, at - (STOP - 0.5)));
  return Math.min(at, STOP - 0.5) + brake - (brake * brake) / 2;
}

export async function makeGif(content: InviteContent, options: GifOptions): Promise<File> {
  const { fonts, signal, hold, onProgress } = options;
  signal.throwIfAborted();
  const { createStage } = await abortable(import("../scene/stage"), signal);
  let lost = false;
  const canvas = document.createElement("canvas");
  const small = document.createElement("canvas");
  small.width = GIF_WIDTH;
  small.height = GIF_HEIGHT;
  const pen = small.getContext("2d", { willReadFrequently: true });
  if (!pen) throw new GifError("unsupported");
  pen.imageSmoothingQuality = "high";
  let stage: Stage;
  try {
    stage = createStage(canvas, {
      fonts,
      quality: { density: 1, bloom: true },
      size: { width: GIF_WIDTH * SCALE, height: GIF_HEIGHT * SCALE },
      onFallback: () => {
        lost = true;
      },
    });
  } catch (cause) {
    throw new GifError("unsupported", { cause });
  }

  let slice = performance.now();
  /** Gives the page its turn; after every wait the signal first, so that a cancel is never told as a failure. */
  const breathe = async () => {
    const wait = hold?.();
    if (wait) await abortable(wait, signal);
    else if (performance.now() - slice > SLICE_MS)
      await new Promise<void>((resolve) => setTimeout(resolve));
    else return;
    slice = performance.now();
    signal.throwIfAborted();
    if (lost) throw new GifError("lost");
  };
  /** The pixels of a frame, read in the same turn as the drawing: afterwards the browser empties the canvas. */
  const shoot = async (frame: number): Promise<Uint8ClampedArray> => {
    await breathe();
    const t = gifMoment(frame);
    stage.draw(t, t + 3);
    pen.drawImage(canvas, 0, 0, GIF_WIDTH, GIF_HEIGHT);
    signal.throwIfAborted();
    if (lost) throw new GifError("lost");
    return pen.getImageData(0, 0, GIF_WIDTH, GIF_HEIGHT).data;
  };

  try {
    const info = await abortable(stage.load(content), signal);
    if (!info || lost) throw new GifError("lost");
    onProgress?.(0);
    const size = GIF_WIDTH * GIF_HEIGHT * 4;
    const sample = new Uint8Array(INSTANTS.length * size);
    for (const [i, instant] of INSTANTS.entries())
      sample.set(await shoot(Math.round(instant * (GIF_FRAMES - 1))), i * size);
    // copies: the library reads the whole buffer behind an array
    const first = tableOf(quantize(sample.slice(0, size), FULL));
    await breathe();
    const last = tableOf(quantize(sample.slice(-size), FULL));
    for (const colors of COLORS) {
      await breathe();
      const limit = colors === COLORS.at(-1) ? MAX_GIF_BYTES : GIF_GOAL_BYTES;
      const tables = { first, middle: tableOf(quantize(sample, colors)), last };
      const bytes = await encode(tables, limit, shoot, onProgress);
      if (bytes) return new File([bytes], GIF_FILE_NAME, { type: "image/gif" });
    }
    throw new GifError("too-big");
  } catch (error) {
    // three.js fails in its own ways when the context goes away under it
    if (lost && !signal.aborted) throw new GifError("lost", { cause: error });
    throw error;
  } finally {
    stage.dispose();
    // Safari keeps the memory of a canvas for a while, unless it is empty
    small.width = small.height = 0;
  }
}

/** A palette and, for each colour of 5-6-5 bits, its nearest one: found the first time it is needed, -1 before. */
export type Table = Readonly<{ palette: Palette; nearest: Int16Array }>;

export const tableOf = (palette: Palette): Table => ({
  palette,
  nearest: new Int16Array(65536).fill(-1),
});

function lookUp({ palette, nearest }: Table, key: number): number {
  const r = ((key >> 11) << 3) | 4;
  const g = (((key >> 5) & 63) << 2) | 2;
  const b = ((key & 31) << 3) | 4;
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
  return (nearest[key] = best);
}

/** One pass; null as soon as the file is over the limit. */
async function encode(
  tables: Readonly<Record<"first" | "middle" | "last", Table>>,
  limit: number,
  shoot: (frame: number) => Promise<Uint8ClampedArray>,
  onProgress: GifOptions["onProgress"],
): Promise<Uint8Array<ArrayBuffer> | null> {
  const gif = GIFEncoder();
  const paint = createPainter(GIF_WIDTH * GIF_HEIGHT);
  onProgress?.(0);
  for (let i = 0; i < GIF_FRAMES; i++) {
    const end = i === GIF_FRAMES - 1;
    const table = i === 0 ? tables.first : end ? tables.last : tables.middle;
    const same = table.palette.length;
    gif.writeFrame(paint(await shoot(i), table, end), GIF_WIDTH, GIF_HEIGHT, {
      palette: [...table.palette, [0, 0, 0]],
      colorDepth: Math.ceil(Math.log2(same + 1)),
      delay: 1000 / GIF_FPS,
      repeat: -1,
      dispose: 1,
      transparent: i > 0,
      transparentIndex: same,
    });
    if (gif.bytesView().length >= limit) return null;
    onProgress?.((i + 1) / (GIF_FRAMES + 1));
  }
  gif.finish();
  onProgress?.(1);
  return gif.bytes();
}

/**
 * Turns the pixels of each frame into indexes of a table. A pixel that hardly changed stays "as before" (the index
 * after the last colour), which is what keeps the file small. With `exact` it stays only if the table has nothing nearer.
 */
export function createPainter(
  pixels: number,
): (rgba: Uint8ClampedArray, table: Table, exact?: boolean) => Uint8Array {
  const shown = new Uint8Array(pixels * 3);
  let begun = false;
  return (rgba, table, exact = false) => {
    const { palette, nearest } = table;
    const same = palette.length;
    const out = new Uint8Array(pixels);
    for (let i = 0, p = 0, s = 0; i < pixels; i++, p += 4, s += 3) {
      const r = rgba[p]!;
      const g = rgba[p + 1]!;
      const b = rgba[p + 2]!;
      const key = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
      let index = nearest[key]!;
      if (index < 0) index = lookUp(table, key);
      const color = palette[index]!;
      if (begun) {
        const off =
          Math.abs(shown[s]! - r) + Math.abs(shown[s + 1]! - g) + Math.abs(shown[s + 2]! - b);
        const best = Math.abs(color[0] - r) + Math.abs(color[1] - g) + Math.abs(color[2] - b);
        // The eye sees a small step in the dark, not in the light. A wider margin leaves ghosts of what moved away.
        if (off <= best || (!exact && off < 3 + (r + g + b) / 114)) {
          out[i] = same;
          continue;
        }
      }
      out[i] = index;
      shown[s] = color[0];
      shown[s + 1] = color[1];
      shown[s + 2] = color[2];
    }
    begun = true;
    return out;
  };
}
