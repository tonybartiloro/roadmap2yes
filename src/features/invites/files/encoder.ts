/**
 * Can this browser make the video of the invitation (plan section 4)? The only honest answer comes from trying:
 * Safari says yes to H.264 Main and High and then never gives a frame back, without an error.
 */

export const VIDEO_FPS = 30;
/** Seconds of the closed invitation at the start of the video, before the opening and its music. */
export const VIDEO_LEAD = 0.8;

export type VideoFormat = Readonly<{ codec: string; width: number; height: number }>;

const sized = (width: number, height: number, codecs: string[]) =>
  codecs.map((codec): VideoFormat => ({ codec, width, height }));
/** For the phones that cannot make the full one. Baseline first: it works everywhere. */
const LIGHT = sized(720, 900, ["avc1.42e01f", "avc1.42001f", "avc1.4d0028"]);
/**
 * As wide as the screen of a phone: narrower, the phone enlarges it and it looks grainy. H.264 High keeps more detail
 * in the same bytes.
 */
const FULL = sized(1080, 1350, ["avc1.640028", "avc1.42e028"]);
export const isFull = ({ width }: VideoFormat): boolean => width === 1080;
const TRIAL_FRAMES = 6;
const TRIAL_MS = 1500;

export const encoderConfig = (
  { codec, width, height }: VideoFormat,
  bitrate: number,
): VideoEncoderConfig => ({
  codec,
  width,
  height,
  framerate: VIDEO_FPS,
  bitrate,
  avc: { format: "avc" },
});

/** Microseconds of a frame. */
export const frameTime = (frame: number): number => Math.round((frame * 1e6) / VIDEO_FPS);

/** The promise, or the reason of the signal as soon as it aborts: a step that never ends cannot hold a "cancel". */
export function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    signal.addEventListener("abort", stop, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

/** Encodes a few real frames: true only when all come out, with the header an MP4 needs. */
async function gives(format: VideoFormat): Promise<boolean> {
  let encoder: VideoEncoder | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const trial = async () => {
    const config = encoderConfig(format, 4e6);
    if (!(await VideoEncoder.isConfigSupported(config)).supported) return false;
    let frames = 0;
    let header = false;
    encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (chunk.byteLength > 0) frames++;
        if (meta?.decoderConfig?.description) header = true;
      },
      error: () => {},
    });
    encoder.configure(config);
    const canvas = document.createElement("canvas");
    canvas.width = format.width;
    canvas.height = format.height;
    const pen = canvas.getContext("2d");
    if (!pen) return false;
    for (let i = 0; i < TRIAL_FRAMES; i++) {
      pen.fillStyle = `hsl(${i * 50} 60% 60%)`;
      pen.fillRect(0, 0, format.width, format.height);
      const frame = new VideoFrame(canvas, { timestamp: frameTime(i), duration: frameTime(1) });
      try {
        encoder.encode(frame, { keyFrame: i === 0 });
      } finally {
        frame.close();
      }
    }
    await encoder.flush();
    return frames === TRIAL_FRAMES && header;
  };
  try {
    return await Promise.race([
      trial(),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), TRIAL_MS);
      }),
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    close(encoder);
  }
}

/** `close()` throws on an encoder that already closed itself after an error. */
export function close(encoder: VideoEncoder | null): void {
  if (encoder && encoder.state !== "closed") encoder.close();
}

const answers = new Map<boolean, Promise<VideoFormat | null>>();

/**
 * The format to use, or null when this browser cannot make the video. `light`: only the ones that ask less of the
 * phone. Tried once per page: later calls share the answer. A "no" found while the page was hidden is not kept,
 * because there encoders are stopped.
 */
export function videoFormat(light = false): Promise<VideoFormat | null> {
  const known = answers.get(light);
  if (known) return known;
  const mine = find(light ? LIGHT : [...FULL, ...LIGHT]).then(({ format, sure }) => {
    if (!sure && answers.get(light) === mine) answers.delete(light);
    return format;
  });
  answers.set(light, mine);
  return mine;
}

async function find(
  formats: readonly VideoFormat[],
): Promise<{ format: VideoFormat | null; sure: boolean }> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined")
    return { format: null, sure: true };
  let hidden = document.hidden;
  const watch = () => {
    hidden ||= document.hidden;
  };
  document.addEventListener("visibilitychange", watch);
  try {
    for (const format of formats)
      if (await gives(format)) return { format, sure: !hidden || format === formats[0] };
    return { format: null, sure: !hidden };
  } finally {
    document.removeEventListener("visibilitychange", watch);
  }
}
