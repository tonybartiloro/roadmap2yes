/**
 * The two sizes of a photo, made on the phone: the picture turned the way it was taken, JPEG, without
 * metadata (so without the place where it was taken) and within the limits the server checks again.
 */
import { PAGE_LIMITS } from "@/domain/page/contract";
import { stripJpeg } from "@/domain/photos";

export type ReadyPhoto = { large: Blob; small: Blob; url: string };

async function encode(
  image: HTMLImageElement,
  side: number,
  maxBytes: number,
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  // a heavy picture is tried again a bit smaller
  for (const shrink of [1, 0.8, 0.6]) {
    const scale = Math.min(1, (side * shrink) / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    // JPEG has no transparency: without this a clear PNG would turn black
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.75, 0.62]) {
      const blob = await new Promise<Blob | null>((done) =>
        canvas.toBlob(done, "image/jpeg", quality),
      );
      if (!blob) return null;
      const clean = stripJpeg(new Uint8Array(await blob.arrayBuffer()));
      if (clean && clean.length <= maxBytes) return new Blob([clean], { type: "image/jpeg" });
    }
  }
  return null;
}

/** null = this browser cannot read the file. The caller revokes `url`. */
export async function preparePhoto(file: File): Promise<ReadyPhoto | null> {
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const large = await encode(image, 2000, PAGE_LIMITS.largeBytes);
    const small = await encode(image, 1200, PAGE_LIMITS.smallBytes);
    return large && small ? { large, small, url: URL.createObjectURL(small) } : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(source);
  }
}
