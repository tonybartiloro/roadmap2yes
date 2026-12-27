import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import type { InviteContent } from "@/domain/invites";
import type { Stage } from "../scene/stage";
import type { FontFamilies } from "../scene/text";
import {
  abortable,
  close,
  encoderConfig,
  frameTime,
  isFull,
  VIDEO_FPS,
  VIDEO_LEAD,
  type VideoFormat,
} from "./encoder";
import type { VideoMusic } from "./music";

/**
 * The video of one invitation, made in the browser (plan section 4): from the closed invitation to the readable
 * one, with the music the couple chose, if any. Load this file with `import("…/files/video")` (the runner does): it
 * brings the muxer, and the animation comes after it. Nothing is sent anywhere.
 */

/** Chats take videos up to 16 MB. */
export const MAX_VIDEO_BYTES = 15_000_000;
/** The second one only when the first makes a file that is too big. */
const bitrates = (format: VideoFormat) => (isFull(format) ? [8e6, 5e6] : [4e6, 3e6]);
/** Seconds: the still invitation at the end. */
const STILL = 2;
/** One picture that stands alone every two seconds, to move along the video. */
const KEY_EVERY = 2 * VIDEO_FPS;
/** Frames waiting in the encoder: more would only fill the memory of the phone. */
const QUEUE = 6;
/** Work without giving the page a turn. */
const SLICE_MS = 24;
/** An encoder silent for this long will not speak again (Safari, after a time in the background). */
const STALL_MS = 5000;
/** After this many frames of the full size the pace is known: if the whole would take longer, the light one is better. */
const PACE_FRAMES = 90;
const PACE_MS = 40_000;

/** One name for every file: the names of the guests stay out of the phone's downloads. */
export const VIDEO_FILE_NAME = "invito.mp4";

/**
 * `unsupported`: no WebGL here. `too-big`: over 15 MB even with less quality. `lost`: the phone took the encoder or
 * the drawing away, as it does with a page in the background: starting again is fine. `heavy`: the full size would take
 * this phone too long, the light one is for it.
 */
export class VideoError extends Error {
  override name = "VideoError";
  constructor(
    readonly reason: "unsupported" | "too-big" | "lost" | "heavy",
    options?: ErrorOptions,
  ) {
    super(`Invitation video: ${reason}`, options);
  }
}

export type VideoOptions = Readonly<{
  format: VideoFormat;
  fonts: FontFamilies;
  /** Ready to be put in: who makes the video loads it, so that this file stays small. */
  music?: VideoMusic | null;
  /** Aborting stops within a few frames, gives everything back and rejects with the reason of the signal. */
  signal: AbortSignal;
  /** From 0 to 1; it starts again from 0 when the file has to be made again with less quality. */
  onProgress?: (done: number) => void;
  /** Asked before every frame: a promise holds the work until it resolves (page hidden). */
  hold?: () => Promise<void> | undefined;
}>;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The moment of the scene shown by a frame. The last second slows down to a stop, half a second before the scene's
 * own end (every scene is readable and settled by then), so sparkles do not freeze at once. Then nothing moves.
 */
export function moment(frame: number, length: number): number {
  const at = frame / VIDEO_FPS - VIDEO_LEAD;
  const brake = Math.min(1, Math.max(0, at - (length - 1)));
  return Math.min(at, length - 1) + brake - (brake * brake) / 2;
}

export const frameCount = (length: number): number =>
  Math.round((VIDEO_LEAD + length + STILL) * VIDEO_FPS);

export async function makeVideo(content: InviteContent, options: VideoOptions): Promise<File> {
  const { fonts, format, signal } = options;
  signal.throwIfAborted();
  const { createStage } = await abortable(import("../scene/stage"), signal);
  let lost = false;
  const canvas = document.createElement("canvas");
  let stage: Stage;
  try {
    stage = createStage(canvas, {
      fonts,
      quality: { density: 1, bloom: true },
      size: { width: format.width, height: format.height },
      onFallback: () => {
        lost = true;
      },
    });
  } catch (cause) {
    throw new VideoError("unsupported", { cause });
  }
  try {
    const info = await abortable(stage.load(content), signal);
    if (!info || lost) throw new VideoError("lost");
    for (const bitrate of bitrates(format)) {
      const buffer = await encode(stage, canvas, info.length, bitrate, options, () => lost);
      if (buffer) return new File([buffer], VIDEO_FILE_NAME, { type: "video/mp4" });
    }
    throw new VideoError("too-big");
  } catch (error) {
    // three.js fails in its own ways when the context goes away under it
    if (lost && !signal.aborted) throw new VideoError("lost", { cause: error });
    throw error;
  } finally {
    stage.dispose();
  }
}

/** One pass at one bitrate; null as soon as the file is over the limit. */
async function encode(
  stage: Stage,
  canvas: HTMLCanvasElement,
  length: number,
  bitrate: number,
  { format, music, signal, onProgress, hold }: VideoOptions,
  isLost: () => boolean,
): Promise<ArrayBuffer | null> {
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: "avc", width: format.width, height: format.height, frameRate: VIDEO_FPS },
    ...(music ? { audio: { ...music.config, codec: "aac" as const } } : {}),
    // the index before the pictures: a chat can start to play before it has the whole file
    fastStart: "in-memory",
  });
  let failure: { error: unknown } | null = null;
  let bytes = 0;
  let out = 0;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      // a throw in here would reach nobody
      try {
        muxer.addVideoChunk(chunk, meta);
        bytes += chunk.byteLength;
        out++;
      } catch (error) {
        failure ??= { error };
      }
    },
    error: (error) => {
      failure ??= { error };
    },
  });

  /** The music up to a frame, beside the pictures of that moment: a chat plays the file while it arrives. */
  let heard = 0;
  const addMusic = (frame: number) => {
    if (!music) return;
    for (let next; (next = music.packets[heard]) && next.at <= frameTime(frame); heard++)
      muxer.addAudioChunkRaw(next.data, "key", next.at, music.each, {
        decoderConfig: music.config,
      });
  };

  /** After every wait: the signal first, so that a cancel is never told as a failure. */
  const check = () => {
    signal.throwIfAborted();
    if (failure || isLost()) throw new VideoError("lost", { cause: failure?.error });
  };
  let began = performance.now();
  /** Holds while the page is hidden; true if it had to. */
  const held = async (): Promise<boolean> => {
    const wait = hold?.();
    if (!wait) return false;
    const since = performance.now();
    await abortable(wait, signal);
    began += performance.now() - since;
    check();
    return true;
  };
  const until = async (ready: () => boolean) => {
    let seen = out;
    let since = performance.now();
    while (!ready()) {
      await pause(2);
      check();
      if ((await held()) || out !== seen) {
        seen = out;
        since = performance.now();
      } else if (performance.now() - since > STALL_MS) throw new VideoError("lost");
    }
  };

  try {
    encoder.configure(encoderConfig(format, bitrate));
    const count = frameCount(length);
    onProgress?.(0);
    let slice = performance.now();
    for (let i = 0; i < count; i++) {
      await held();
      if (
        i === PACE_FRAMES &&
        isFull(format) &&
        ((performance.now() - began) / i) * count > PACE_MS
      )
        throw new VideoError("heavy");
      addMusic(i);
      const t = moment(i, length);
      stage.draw(t, t + 3);
      check();
      // In the same turn as the drawing: afterwards the browser empties the canvas. No `alpha: "discard"`: with it,
      // encoding a WebGL canvas crashes the whole page in WebKit 27.2.
      const frame = new VideoFrame(canvas, {
        timestamp: frameTime(i),
        duration: frameTime(1),
      });
      try {
        encoder.encode(frame, { keyFrame: i % KEY_EVERY === 0 });
      } finally {
        frame.close();
      }
      if (encoder.encodeQueueSize > QUEUE) {
        await until(() => encoder.encodeQueueSize <= QUEUE);
        slice = performance.now();
      } else if (performance.now() - slice > SLICE_MS) {
        await pause(0);
        check();
        slice = performance.now();
      }
      if (bytes > MAX_VIDEO_BYTES) return null;
      onProgress?.((i + 1) / (count + 1));
    }
    let flushed = false;
    encoder.flush().then(
      () => {
        flushed = true;
      },
      (error: unknown) => {
        failure ??= { error };
      },
    );
    await until(() => flushed);
    if (out !== count) throw new VideoError("lost");
    addMusic(count - 1);
    muxer.finalize();
    if (target.buffer.byteLength > MAX_VIDEO_BYTES) return null;
    onProgress?.(1);
    return target.buffer;
  } catch (error) {
    // `encode` and `configure` throw on an encoder the phone has closed
    if (!signal.aborted && encoder.state === "closed")
      throw new VideoError("lost", { cause: error });
    throw error;
  } finally {
    close(encoder);
  }
}
