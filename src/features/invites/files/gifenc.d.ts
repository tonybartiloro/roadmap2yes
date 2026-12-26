/** The part of `gifenc` 1.0.3 used by `gif.ts` and by the tests: the package has no types of its own. */
declare module "gifenc" {
  export type Palette = [red: number, green: number, blue: number][];
  export function quantize(rgba: Uint8Array | Uint8ClampedArray, maxColors: number): Palette;
  export function GIFEncoder(): {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options: {
        /** Needed on the first frame, for the whole file; on another one, only for that frame. */
        palette?: Palette;
        /** Milliseconds, rounded to hundredths of a second. */
        delay: number;
        /** Read on the first frame. -1 = plays once, 0 = for ever. */
        repeat: number;
        /** 1 = the next frame is painted over this one. */
        dispose: number;
        transparent: boolean;
        transparentIndex: number;
        /** Bits of an index: the palette, transparent one included, has at most 2^colorDepth colours. */
        colorDepth: number;
      },
    ): void;
    finish(): void;
    bytes(): Uint8Array<ArrayBuffer>;
    bytesView(): Uint8Array<ArrayBuffer>;
  };
}
