import { quantize } from "gifenc";
import type { InviteContent } from "@/domain/invites";
import type { Stage } from "../scene/stage";
import type { FontFamilies } from "../scene/text";
import { abortable } from "./encoder";
import { createGifWriter, screenOf, tableOf, type Table } from "./gif-writer";

/**
 * The animation of one invitation for the email, made in the browser (plan section 4). It starts on the closed
 * invitation, which already has the names of the guests (Outlook shows only that), plays once and stays on the readable
 * one. Load this file with `import("…/files/gif")` (the runner does): it brings the GIF library, and the animation
 * comes after it. Nothing is sent from here.
 */

/** The email shows it 360 px wide, and a phone has two or three points for each of them. */
export const GIF_WIDTH = 600;
export const GIF_HEIGHT = 750;
/** Milliseconds of a frame. */
export const GIF_FRAME_MS = 120;
/** Above this the file is made again lighter, then there is no file: the server refuses it too. */
export const MAX_GIF_BYTES = 4_000_000;
/** One name for every file: the names of the guests stay out of it. */
export const GIF_FILE_NAME = "invito.gif";

/** Colours of the frames that move and how far one may be from the right one: the next try is lighter. */
const TRIES = [
  { colors: 255, loss: 20 },
  { colors: 127, loss: 20 },
  { colors: 127, loss: 30 },
  { colors: 63, loss: 40 },
] as const;
/** The first frame has a palette of its own, always full: Outlook shows only that. */
const FULL = 255;
/** Frames that share a palette, made from the first of them and the first of the next ones. */
const SHARED = 7;
/**
 * The last frame is the one people look at. A GIF has 256 colours for each picture, and flowers, paper and shadows need
 * more: it is painted in bands, each with 256 colours of its own, one right after the other.
 */
export const GIF_BANDS = 10;
const BAND_MS = 20;
/** The scene is drawn larger and made smaller: small letters stay clean. */
const SCALE = 1.5;
/** Seconds: the closed invitation at the start, and the moment of the scene where it stops (all are readable by then). */
const LEAD = 0.5;
const STOP = 7.3;
/** Work without giving the page a turn. */
const SLICE_MS = 24;

/**
 * `unsupported`: no WebGL here. `too-big`: over 4 MB even at the last try. `lost`: the browser took the drawing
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
  /** From 0 to 1; it starts again from 0 when the file has to be made again, lighter. */
  onProgress?: (done: number) => void;
  /** Asked before every frame: a promise holds the work until it resolves (page hidden). */
  hold?: () => Promise<void> | undefined;
}>;

export const GIF_FRAMES = Math.round(((LEAD + STOP + 0.5) * 1000) / GIF_FRAME_MS) + 1;

/** The moment of the scene shown by a frame. The last second slows down to a stop. */
export function gifMoment(frame: number): number {
  const at = (frame * GIF_FRAME_MS) / 1000 - LEAD;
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
    const samples: Uint8Array[] = [];
    for (let i = 0; i < GIF_FRAMES; i += SHARED) samples.push(quarter(await shoot(i)));
    samples.push(quarter(await shoot(GIF_FRAMES - 1)));
    const first = tableOf(quantize(samples[0]!, FULL));
    let tables: Table[] = [];
    let made = 0;
    for (const { colors, loss } of TRIES) {
      if (colors !== made) {
        tables = [];
        for (let i = 0; i < samples.length - 1; i++) {
          await breathe();
          tables.push(tableOf(quantize(joined(samples[i]!, samples[i + 1]!), colors)));
        }
        made = colors;
      }
      const tableAt = (frame: number) => (frame ? tables[Math.floor(frame / SHARED)]! : first);
      const bytes = await encode(tableAt, loss, shoot, breathe, onProgress);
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

/** One pixel in four: enough to choose the colours, in a buffer of its own (the library reads all of it). */
function quarter(rgba: Uint8ClampedArray): Uint8Array {
  const from = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length / 4);
  const some = new Uint32Array(Math.ceil(GIF_WIDTH / 2) * Math.ceil(GIF_HEIGHT / 2));
  let at = 0;
  for (let y = 0; y < GIF_HEIGHT; y += 2)
    for (let x = 0; x < GIF_WIDTH; x += 2) some[at++] = from[y * GIF_WIDTH + x]!;
  return new Uint8Array(some.buffer);
}

function joined(a: Uint8Array, b: Uint8Array): Uint8Array {
  const both = new Uint8Array(a.length + b.length);
  both.set(a);
  both.set(b, a.length);
  return both;
}

/** One pass; null as soon as the file is over the limit. */
async function encode(
  tableAt: (frame: number) => Table,
  loss: number,
  shoot: (frame: number) => Promise<Uint8ClampedArray>,
  breathe: () => Promise<void>,
  onProgress: GifOptions["onProgress"],
): Promise<Uint8Array<ArrayBuffer> | null> {
  const gif = createGifWriter(GIF_WIDTH, GIF_HEIGHT, tableAt(0).palette);
  const screen = screenOf(GIF_WIDTH * GIF_HEIGHT);
  onProgress?.(0);
  for (let i = 0; i < GIF_FRAMES - 1; i++) {
    gif.frame(await shoot(i), tableAt(i), screen, GIF_FRAME_MS, loss);
    if (gif.size() >= MAX_GIF_BYTES) return null;
    onProgress?.((i + 1) / (GIF_FRAMES + 1));
  }
  const end = await shoot(GIF_FRAMES - 1);
  const rows = GIF_HEIGHT / GIF_BANDS;
  for (let top = 0; top < GIF_HEIGHT; top += rows) {
    await breathe();
    const band = end.slice(top * GIF_WIDTH * 4, (top + rows) * GIF_WIDTH * 4);
    gif.band(band, quantize(band, 256), top, BAND_MS);
  }
  const bytes = gif.finish();
  if (bytes.length > MAX_GIF_BYTES) return null;
  onProgress?.(1);
  return bytes;
}
