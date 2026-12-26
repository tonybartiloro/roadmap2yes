/**
 * A video kept where the phone cannot play it from (FEAT-2026-035, AC10): the pieces are fetched a few at a
 * time and joined in memory. No React; the caller makes and revokes the object URL of the Blob.
 */
import { VIDEO_PIECE_BYTES, VIDEO_PIECES_MAX_BYTES, VIDEO_PIECES_PARALLEL } from "../contract";

export type PiecesVideo = { pieces: string[]; bytes: number; mime: string };

/** `stopped` = by the person ("Ferma"); `size` = not what was promised; `unavailable` = a piece did not come. */
export type JoinResult =
  { ok: true; blob: Blob } | { ok: false; reason: "stopped" | "unavailable" | "size" };

export type JoinOptions = {
  signal?: AbortSignal;
  /** 0 to 100, a whole number. */
  onProgress?: (percent: number) => void;
  fetch?: typeof globalThis.fetch;
};

export async function joinPieces(
  video: PiecesVideo,
  options: JoinOptions = {},
): Promise<JoinResult> {
  const { pieces, bytes, mime } = video;
  const get = options.fetch ?? globalThis.fetch.bind(globalThis);
  if (
    !(bytes > 0 && bytes <= VIDEO_PIECES_MAX_BYTES) ||
    pieces.length !== Math.ceil(bytes / VIDEO_PIECE_BYTES)
  ) {
    return { ok: false, reason: "size" };
  }
  if (options.signal?.aborted) return { ok: false, reason: "stopped" };

  // Our own, so that one failure stops the other downloads too.
  const stop = new AbortController();
  const onStop = () => stop.abort();
  options.signal?.addEventListener("abort", onStop);

  const parts = new Array<Blob>(pieces.length);
  let next = 0;
  let got = 0;
  let failure: "unavailable" | "size" | null = null;
  const fail = (reason: "unavailable" | "size") => {
    failure ??= reason;
    stop.abort();
  };

  async function worker() {
    while (next < pieces.length && !stop.signal.aborted) {
      const n = next++;
      const expected = Math.min(VIDEO_PIECE_BYTES, bytes - n * VIDEO_PIECE_BYTES);
      try {
        const response = await get(pieces[n]!, { signal: stop.signal });
        if (!response.ok) return fail("unavailable");
        const part = await response.blob();
        if (stop.signal.aborted) return;
        if (part.size !== expected) return fail("size");
        parts[n] = part;
        got += part.size;
        options.onProgress?.(Math.floor((got * 100) / bytes));
      } catch {
        if (!stop.signal.aborted) fail("unavailable");
        return;
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: VIDEO_PIECES_PARALLEL }, worker));
  } finally {
    options.signal?.removeEventListener("abort", onStop);
  }
  if (options.signal?.aborted) return { ok: false, reason: "stopped" };
  if (failure) return { ok: false, reason: failure };
  return { ok: true, blob: new Blob(parts, { type: mime }) };
}
