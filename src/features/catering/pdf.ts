/**
 * The PDF of the sheet, made on the phone: each page is drawn on a canvas, so every name is written whatever its
 * letters are, and put in `writePdf`. Nothing is sent to the server and nothing is stored.
 */
import type { CateringSheet, SheetHead } from "@/domain/catering";
import { writePdf, type PdfPage } from "@/lib/pdf";
import { layoutSheet, PAGE, type Font } from "./pdf-layout";

export const PDF_TITLE = "Foglio per il catering";
/** Nothing about the couple or the guests in the name of the file. */
export const PDF_NAME = "foglio-catering.pdf";

const DPI = 200;
const PPMM = DPI / 25.4;

export interface Faces {
  body: string;
  title: string;
}

/** The faces of the sheet on screen. */
export function facesOf(sheet: Element | null): Faces {
  const family = (el: Element | null | undefined) =>
    (el && getComputedStyle(el).fontFamily) || "sans-serif";
  return { body: family(sheet), title: family(sheet?.querySelector("h2") ?? sheet) };
}

export async function cateringPdf(
  head: SheetHead,
  sheet: CateringSheet,
  faces: Faces,
): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(PAGE.width * PPMM);
  canvas.height = Math.round(PAGE.height * PPMM);
  const g = canvas.getContext("2d");
  if (!g) throw new Error("catering: no 2d canvas");
  // points to pixels at this resolution
  const css = (f: Font) =>
    `${f.bold ? 700 : 400} ${(f.size * DPI) / 72}px ${f.title ? faces.title : faces.body}`;
  try {
    await Promise.all(
      [{ size: 10 }, { size: 10, bold: true }, { size: 24, title: true }].map((f) =>
        document.fonts.load(css(f)),
      ),
    );
  } catch {
    // a missing face is not fatal: the text is drawn with the next family
  }
  const measure = (text: string, font: Font) => {
    g.font = css(font);
    return g.measureText(text).width / PPMM;
  };

  const pages: PdfPage[] = [];
  for (const page of layoutSheet(head, sheet, measure)) {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    for (const rule of page.rules) {
      g.fillStyle = rule.color;
      g.fillRect(
        PAGE.margin * PPMM,
        rule.y * PPMM,
        (PAGE.width - PAGE.margin * 2) * PPMM,
        Math.max(1, rule.height * PPMM),
      );
    }
    g.fillStyle = "#000000";
    g.textBaseline = "alphabetic";
    for (const mark of page.texts) {
      g.font = css(mark);
      g.textAlign = mark.align;
      g.fillText(mark.text, mark.x * PPMM, mark.y * PPMM);
    }
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
    if (!blob) throw new Error("catering: no picture");
    pages.push({
      image: {
        jpeg: new Uint8Array(await blob.arrayBuffer()),
        width: canvas.width,
        height: canvas.height,
      },
      places: [{ x: 0, y: 0, width: PAGE.width, height: PAGE.height }],
      rects: [],
    });
  }
  return new File([writePdf({ title: PDF_TITLE, pages })], PDF_NAME, { type: "application/pdf" });
}

/** "Scarica il PDF", where files cannot be shared. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
