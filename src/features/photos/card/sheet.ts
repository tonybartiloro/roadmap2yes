/** Puts the card on the A4 sheet: the preview on a canvas and the PDF, from the same drawing. */
import { createPen, fontCss, type FontFamilies, type FontKey } from "@/features/invites/scene/text";
import type { InviteEvent } from "@/domain/invites";
import { A4, writePdf } from "@/lib/pdf";
import { canvasMeasure, drawCard } from "./draw";
import {
  cardLayout,
  qrShapes,
  sheetLayout,
  type CardStyle,
  type Format,
  type Words,
} from "./layout";

export type CardOptions = Readonly<{
  format: Format;
  event: InviteEvent;
  style: CardStyle;
  words: Words;
  url: string;
}>;

/** The title inside the file: nothing about the couple (plan AC15). */
export const PDF_TITLE = "Cartoncino con il codice QR";

const PREVIEW_DPI = 150;

/** Waits for the faces, asked with the texts so that the extended letters come too. A missing face is not fatal. */
export async function loadCardFonts(fonts: FontFamilies, { names, title, line }: Words) {
  const text = `${names.join(" e ")} ${title} ${line} &`;
  const keys: FontKey[] = ["light", "italic", "caps", "deco"];
  await Promise.all(
    keys.map(async (key) => {
      const real = {
        ...fonts,
        garamond: fonts.garamond.split(",")[0]!,
        italiana: fonts.italiana.split(",")[0]!,
      };
      try {
        await document.fonts.load(fontCss(real, key, 40), text);
      } catch {
        // offline or blocked: the text is drawn with the next family
      }
    }),
  );
}

function context(canvas: HTMLCanvasElement, width: number, height: number) {
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("card: no 2d canvas");
  return g;
}

/** The picture of one card, at `dpi`, and where its QR goes. */
function cardPicture(fonts: FontFamilies, options: CardOptions, dpi: number) {
  const sheet = sheetLayout(options.format);
  const { width, height } = sheet.cards[0]!;
  const ppm = dpi / 25.4;
  const canvas = document.createElement("canvas");
  const g = context(canvas, Math.round(width * ppm), Math.round(height * ppm));
  const layout = cardLayout(
    { width, height, qrSide: sheet.qrSide },
    options.event,
    options.words,
    canvasMeasure(g, fonts),
  );
  drawCard(g, layout, options.style, createPen(fonts), ppm);
  return { sheet, layout, canvas };
}

/** Everything that is drawn as shapes above the pictures: the codes, then the cutting marks. */
export function sheetShapes(
  url: string,
  format: Format,
  qr: Readonly<{ x: number; y: number; side: number }>,
) {
  const sheet = sheetLayout(format);
  return [
    ...sheet.cards.flatMap((card) =>
      qrShapes(url, { x: card.x + qr.x, y: card.y + qr.y, side: qr.side }),
    ),
    ...sheet.marks,
  ];
}

/** The whole sheet as it will be printed. */
export function drawSheet(target: HTMLCanvasElement, fonts: FontFamilies, options: CardOptions) {
  const ppm = PREVIEW_DPI / 25.4;
  const { sheet, layout, canvas } = cardPicture(fonts, options, PREVIEW_DPI);
  const g = context(target, Math.round(A4.width * ppm), Math.round(A4.height * ppm));
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, target.width, target.height);
  for (const card of sheet.cards) {
    g.drawImage(canvas, card.x * ppm, card.y * ppm, card.width * ppm, card.height * ppm);
  }
  for (const shape of sheetShapes(options.url, options.format, layout.qr)) {
    g.fillStyle = shape.color;
    // a hair wider and taller: no seam between the rows of the code on screen
    g.fillRect(shape.x * ppm, shape.y * ppm, shape.width * ppm + 0.25, shape.height * ppm + 0.25);
  }
}

function jpegBytes(canvas: HTMLCanvasElement): Uint8Array {
  const base64 = canvas.toDataURL("image/jpeg", 0.92).split(",")[1]!;
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

export function cardPdf(fonts: FontFamilies, options: CardOptions): Uint8Array<ArrayBuffer> {
  const { sheet, layout, canvas } = cardPicture(fonts, options, sheetLayout(options.format).dpi);
  return writePdf({
    title: PDF_TITLE,
    image: { jpeg: jpegBytes(canvas), width: canvas.width, height: canvas.height },
    places: sheet.cards,
    rects: sheetShapes(options.url, options.format, layout.qr),
  });
}

export const pdfName = (format: Format) =>
  format === "four" ? "cartoncini-foto-4-per-foglio.pdf" : "cartello-foto-a4.pdf";
