/**
 * A very small PDF writer (FEAT-2026-035, R3-8): A4 pages with one JPEG each, placed as many times as asked, and
 * filled rectangles drawn above it. No text, no fonts, no dependency. The file holds only the title it is given:
 * no author, no date, no name of a machine. Pure: it runs in the browser too.
 */

/** Millimetres from the top left corner of the sheet. */
export type PdfBox = Readonly<{ x: number; y: number; width: number; height: number }>;
export type PdfRect = PdfBox & Readonly<{ color: string }>;

export type PdfPage = Readonly<{
  /** A baseline RGB JPEG: `width` and `height` in pixels. */
  image: Readonly<{ jpeg: Uint8Array; width: number; height: number }>;
  places: readonly PdfBox[];
  /** Drawn in this order, above the image. */
  rects: readonly PdfRect[];
}>;

/** One page, or several (all A4). */
export type PdfDocument = Readonly<{ title: string }> &
  (PdfPage | Readonly<{ pages: readonly PdfPage[] }>);

export const A4 = { width: 210, height: 297 } as const;

const PT = 72 / 25.4;
const number = (value: number) => String(Number(value.toFixed(4)));
const pt = (mm: number) => number(mm * PT);

/** `#rrggbb` as the three numbers of `rg`. */
const rgb = (hex: string) =>
  [1, 3, 5].map((at) => number(parseInt(hex.slice(at, at + 2), 16) / 255)).join(" ");

/** UTF-16BE as hex: any letter of a title, with nothing to escape. */
const hexText = (text: string) =>
  `<FEFF${Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, "0")).join("")}>`;

function content({ places, rects }: PdfPage): string {
  // PDF counts from the bottom left corner.
  const bottom = (box: PdfBox) => pt(A4.height - box.y - box.height);
  const out = places.map(
    (box) => `q ${pt(box.width)} 0 0 ${pt(box.height)} ${pt(box.x)} ${bottom(box)} cm /I Do Q`,
  );
  // Neighbours of one colour are one path: filled together, no hairline shows between them.
  rects.forEach((rect, i) => {
    if (rects[i - 1]?.color !== rect.color) out.push(`${rgb(rect.color)} rg`);
    out.push(`${pt(rect.x)} ${bottom(rect)} ${pt(rect.width)} ${pt(rect.height)} re`);
    if (rects[i + 1]?.color !== rect.color) out.push("f");
  });
  return out.join("\n");
}

export function writePdf(document: PdfDocument): Uint8Array<ArrayBuffer> {
  const { title } = document;
  const pages = "pages" in document ? document.pages : [document];
  const ascii = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? ascii.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: string, stream?: Uint8Array) => {
    offsets.push(length);
    push(`${offsets.length} 0 obj\n${body}\n`);
    if (stream) {
      push("stream\n");
      push(stream);
      push("\nendstream\n");
    }
    push("endobj\n");
  };

  push("%PDF-1.4\n");
  // Four high bytes: the file is binary, not text.
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  object("<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>");
  // Each page takes three objects from number 3 on: itself, its drawing, its picture.
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  object(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  pages.forEach((page, i) => {
    const { image } = page;
    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(A4.width)} ${pt(A4.height)}] ` +
        `/Resources << /XObject << /I ${5 + i * 3} 0 R >> >> /Contents ${4 + i * 3} 0 R >>`,
    );
    const drawing = ascii.encode(content(page));
    object(`<< /Length ${drawing.length} >>`, drawing);
    object(
      `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.length} >>`,
      image.jpeg,
    );
  });
  object(`<< /Title ${hexText(title)} >>`);

  const start = length;
  const entries = offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("");
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${entries}`);
  push(
    `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R /Info ${offsets.length} 0 R >>\nstartxref\n${start}\n%%EOF\n`,
  );

  const file = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}
