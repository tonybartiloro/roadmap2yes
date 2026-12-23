/**
 * Can this browser make the video of the invitation (plan section 4)? The only honest answer comes from trying:
 * Safari says yes to H.264 Main and High and then never gives a frame back, without an error.
 */

export const VIDEO_WIDTH = 720;
export const VIDEO_HEIGHT = 900;
export const VIDEO_FPS = 30;

/** H.264 baseline first: it works everywhere, also in the chats of old phones. */
const CODECS = ["avc1.42e01f", "avc1.42001f", "avc1.4d0028"] as const;
const TRIAL_FRAMES = 6;
const TRIAL_MS = 1500;

export type VideoFormat = Readonly<{ codec: string }>;

export const encoderConfig = (codec: string, bitrate: number): VideoEncoderConfig => ({
  codec,
  width: VIDEO_WIDTH,
  height: VIDEO_HEIGHT,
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
async function gives(codec: string): Promise<boolean> {
  let encoder: VideoEncoder | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const trial = async () => {
    const config = encoderConfig(codec, 4e6);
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
    canvas.width = VIDEO_WIDTH;
    canvas.height = VIDEO_HEIGHT;
    const pen = canvas.getContext("2d");
    if (!pen) return false;
    for (let i = 0; i < TRIAL_FRAMES; i++) {
      pen.fillStyle = `hsl(${i * 50} 60% 60%)`;
      pen.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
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

let answer: Promise<VideoFormat | null> | null = null;

/**
 * The format to use, or null when this browser cannot make the video. Tried once per page: later calls share the
 * answer. A "no" found while the page was hidden is not kept, because there encoders are stopped.
 */
export function videoFormat(): Promise<VideoFormat | null> {
  if (answer) return answer;
  const mine = find().then(({ format, sure }) => {
    if (!sure && answer === mine) answer = null;
    return format;
  });
  answer = mine;
  return mine;
}

async function find(): Promise<{ format: VideoFormat | null; sure: boolean }> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined")
    return { format: null, sure: true };
  let hidden = document.hidden;
  const watch = () => {
    hidden ||= document.hidden;
  };
  document.addEventListener("visibilitychange", watch);
  try {
    for (const codec of CODECS) if (await gives(codec)) return { format: { codec }, sure: true };
    return { format: null, sure: !hidden };
  } finally {
    document.removeEventListener("visibilitychange", watch);
  }
}
