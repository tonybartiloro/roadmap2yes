import { GIFEncoder } from "gifenc";

/** A real small GIF, written by the same library and with the same options as the app: 360×450, once. */
export function makeInviteGif({ width = 360, height = 450, repeat = -1, frames = 2 } = {}): Uint8Array<ArrayBuffer> {
  const gif = GIFEncoder();
  for (let i = 0; i < frames; i += 1) {
    gif.writeFrame(new Uint8Array(width * height).fill(i % 2), width, height, {
      palette: [
        [250, 240, 230],
        [120, 20, 40],
        [0, 0, 0],
      ],
      colorDepth: 2,
      delay: 100,
      repeat,
      dispose: 1,
      transparent: i > 0,
      transparentIndex: 2,
    });
  }
  gif.finish();
  return gif.bytes().slice();
}

/** Bytes put in just before the end. */
export const withBlock = (gif: Uint8Array, block: readonly number[]): Uint8Array<ArrayBuffer> =>
  Uint8Array.from([...gif.subarray(0, -1), ...block, 0x3b]);
