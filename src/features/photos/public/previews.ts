/**
 * The small pictures the phone makes before sending: 400 and 1600 px JPEG, the first frame for a video. If this
 * phone cannot read the file there is simply no preview (BR15). Metadata is removed here (BR10): the server
 * refuses a preview that still carries it.
 */
import { stripJpeg, type FileKind } from "@/domain/photos";
import { PREVIEW_MAX_BYTES, PREVIEW_PIXELS } from "@/features/photos/contract";
import type { Previews } from "./upload-engine";

const WAIT_MS = 8_000;

/** Waits for one event of a media element; rejects on error or when nothing happens. */
function once(target: EventTarget, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), WAIT_MS);
    target.addEventListener(name, () => (clearTimeout(timer), resolve()), { once: true });
    target.addEventListener("error", () => (clearTimeout(timer), reject(new Error("decode"))), {
      once: true,
    });
  });
}

async function draw(
  source: CanvasImageSource,
  width: number,
  height: number,
  side: number,
): Promise<Blob | null> {
  const scale = Math.min(1, side / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.82, 0.65, 0.45]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (!blob) return null;
    const clean = stripJpeg(new Uint8Array(await new Response(blob).arrayBuffer()));
    if (clean && clean.length <= PREVIEW_MAX_BYTES) {
      return new Blob([clean], { type: "image/jpeg" });
    }
  }
  return null;
}

async function both(source: CanvasImageSource, width: number, height: number) {
  return {
    s: await draw(source, width, height, PREVIEW_PIXELS.s),
    m: await draw(source, width, height, PREVIEW_PIXELS.m),
    width,
    height,
  };
}

export async function makePreviews(file: File, kind: FileKind): Promise<Previews | null> {
  const url = URL.createObjectURL(file);
  try {
    if (kind === "photo") {
      // An `<img>` turns the picture the way it was taken, on every phone.
      const image = new Image();
      const loaded = once(image, "load");
      image.src = url;
      await loaded;
      if (!image.naturalWidth) return null;
      return {
        ...(await both(image, image.naturalWidth, image.naturalHeight)),
        durationMs: null,
      };
    }
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const loaded = once(video, "loadeddata");
    video.src = url;
    video.load();
    await loaded;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const seeked = once(video, "seeked");
    video.currentTime = Math.min(0.1, duration / 2);
    await seeked;
    if (!video.videoWidth) return null;
    return {
      ...(await both(video, video.videoWidth, video.videoHeight)),
      durationMs: duration ? Math.round(duration * 1000) : null,
    };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
