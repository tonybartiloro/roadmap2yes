/**
 * The printed card (AC15): where everything goes, in millimetres. Pure, so preview, PDF and tests share it.
 * The QR is not part of the picture of the card: `qrShapes` draws it above as rectangles.
 */
import { coupleMark, resolveStyle, type InviteEvent } from "@/domain/invites";
import { contrastRatio, luminance, type CardColors, type StyleId } from "@/domain/invites";
import { mix } from "@/features/invites/public/tones";
import { resolveFont, type FontKey } from "@/features/invites/scene/text";
import { A4, type PdfBox, type PdfRect } from "@/lib/pdf";
import { encodeQr, QR_MARGIN } from "@/lib/qr";

export type Format = "four" | "one";

/** White left around each card: home printers cannot reach the edge of the sheet. */
export const WHITE_EDGE = 7;
const MARK = { gap: 1, length: 4, thick: 0.15, color: "#6b6b6b" } as const;
export const QR_DARK = "#1c1012";

export type Sheet = Readonly<{
  cards: readonly PdfBox[];
  /** Cutting marks, outside the cards. */
  marks: readonly PdfRect[];
  /** Side of the QR with its margin. */
  qrSide: number;
  /** Of the picture of one card. */
  dpi: number;
}>;

export function sheetLayout(format: Format): Sheet {
  if (format === "one") {
    const card = {
      x: WHITE_EDGE,
      y: WHITE_EDGE,
      width: A4.width - 2 * WHITE_EDGE,
      height: A4.height - 2 * WHITE_EDGE,
    };
    return { cards: [card], marks: [], qrSide: 110, dpi: 200 };
  }
  const [w, h] = [A4.width / 2, A4.height / 2];
  const cards = [0, 1, 2, 3].map((i) => ({
    x: (i % 2) * w + WHITE_EDGE,
    y: Math.floor(i / 2) * h + WHITE_EDGE,
    width: w - 2 * WHITE_EDGE,
    height: h - 2 * WHITE_EDGE,
  }));
  const { gap, length, thick, color } = MARK;
  const marks = cards.flatMap((card) =>
    [card.x, card.x + card.width].flatMap((x, right) =>
      [card.y, card.y + card.height].flatMap((y, low) => [
        {
          x: right ? x + gap : x - gap - length,
          y: y - thick / 2,
          width: length,
          height: thick,
          color,
        },
        {
          x: x - thick / 2,
          y: low ? y + gap : y - gap - length,
          width: thick,
          height: length,
          color,
        },
      ]),
    ),
  );
  return { cards, marks, qrSide: 55, dpi: 300 };
}

/** The QR in its white square (margin included), dark modules joined in runs along each row. */
export function qrShapes(text: string, box: Readonly<{ x: number; y: number; side: number }>) {
  const { size, modules } = encodeQr(text);
  const unit = box.side / (size + 2 * QR_MARGIN);
  const shapes: PdfRect[] = [
    { x: box.x, y: box.y, width: box.side, height: box.side, color: "#ffffff" },
  ];
  modules.forEach((row, y) => {
    let from = -1;
    for (let x = 0; x <= size; x++) {
      if (row[x]) {
        if (from < 0) from = x;
      } else if (from >= 0) {
        shapes.push({
          x: box.x + (from + QR_MARGIN) * unit,
          y: box.y + (y + QR_MARGIN) * unit,
          width: (x - from) * unit,
          height: unit,
          color: QR_DARK,
        });
        from = -1;
      }
    }
  });
  return shapes;
}

// ---- texts

export const TITLE_MAX = 60;
export const LINE_MAX = 90;

export const DEFAULT_TITLE: Readonly<Record<InviteEvent, string>> = {
  wedding: "Il nostro matrimonio, visto da voi",
  party: "La nostra festa, vista da voi",
};
export const defaultLine = (videos: boolean) =>
  videos
    ? "Inquadra il codice e mandaci le tue foto e i tuoi video."
    : "Inquadra il codice e mandaci le tue foto.";

export type Words = Readonly<{ names: readonly string[]; title: string; line: string }>;

// ---- colours

/** `color` made darker until it reads well on white paper. */
function onWhite(color: string): string {
  let dark = color;
  for (let t = 0.1; contrastRatio(dark, "#ffffff") < 6 && t <= 1; t += 0.1)
    dark = mix(color, "#000000", t);
  return dark;
}

export type CardStyle = Readonly<{
  style: StyleId;
  colors: CardColors;
  /** "Sfondo chiaro": white paper, the colours of the style kept for words and ornaments. */
  light: boolean;
}>;

export function cardStyle(
  event: InviteEvent,
  style: unknown,
  palette: unknown,
  light: boolean,
): CardStyle {
  const look = resolveStyle(event, style, palette);
  const { colors } = look.def;
  if (!light) return { style: look.style.id, colors, light };
  const dark = luminance(colors.bg) < 0.2;
  return {
    style: look.style.id,
    light,
    colors: {
      bg: "#ffffff",
      ink: onWhite(dark ? colors.bg : colors.ink),
      accent: onWhite(dark ? colors.bg : colors.accent),
      edge: colors.edge,
      seal: colors.seal,
    },
  };
}

// ---- the card

/** Width of a text in `font`, for a size of 1. */
export type Measure = (font: FontKey, text: string) => number;

export type Block = Readonly<{
  font: FontKey;
  size: number;
  lineHeight: number;
  lines: readonly string[];
  /** Top of the block; baselines are `top + size * BASELINE + i * lineHeight`. */
  top: number;
}>;
export const BASELINE = 0.86;
const LINE_HEIGHT = 1.14;

export type CardLayout = Readonly<{
  width: number;
  height: number;
  /** A hundredth of the width: the unit of the ornaments. */
  unit: number;
  mark: string;
  seal: Readonly<{ x: number; y: number; r: number }> | null;
  names: Block | null;
  title: Block;
  /** The white square of the QR, margin included, and the frame around it drawn in the picture. */
  qr: Readonly<{ x: number; y: number; side: number }>;
  frame: number;
  line: Block;
}>;

const graphemes = (text: string): string[] =>
  Array.from(new Intl.Segmenter("it").segment(text), (part) => part.segment);

/** Lines no wider than `max`, broken between words; `split` also inside a word longer than a line. */
function wrap(
  text: string,
  max: number,
  width: (t: string) => number,
  split: boolean,
): string[] | null {
  const lines: string[] = [];
  let row = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = row ? `${row} ${word}` : word;
    if (width(joined) <= max) {
      row = joined;
      continue;
    }
    if (row) lines.push(row);
    row = "";
    if (width(word) <= max) row = word;
    else if (!split) return null;
    else {
      for (const letter of graphemes(word)) {
        if (row && width(row + letter) > max) {
          lines.push(row);
          row = "";
        }
        row += letter;
      }
    }
  }
  if (row) lines.push(row);
  return lines;
}

/** First on more lines, then smaller, never cut. */
export function fitText(
  text: string,
  box: Readonly<{ width: number; size: number; maxLines: number; font: FontKey }>,
  measure: Measure,
): Omit<Block, "top"> {
  const font = resolveFont(box.font, text);
  let size = box.size;
  let lines: string[] | null = null;
  const at = (max: number, split: boolean) =>
    wrap(text, max, (t) => measure(font, t) * size, split);
  for (;;) {
    // a word is broken only when smaller letters have not been enough
    const split = size < box.size * 0.6;
    lines = at(box.width, split);
    if (lines && lines.length <= box.maxLines) break;
    size *= 0.95;
  }
  // Same number of lines in a narrower box: no word left alone on the last line.
  for (let max = box.width * 0.97; lines.length > 1 && max > box.width * 0.4; max *= 0.97) {
    const next = at(max, false);
    if (!next || next.length > lines.length) break;
    lines = next;
  }
  return { font, size, lineHeight: size * LINE_HEIGHT, lines };
}

const heightOf = (block: Omit<Block, "top"> | null) =>
  block ? block.lines.length * block.lineHeight : 0;

export function cardLayout(
  card: Readonly<{ width: number; height: number; qrSide: number }>,
  event: InviteEvent,
  words: Words,
  measure: Measure,
): CardLayout {
  const { width, height, qrSide } = card;
  const u = width / 100;
  const top = 8 * u;
  const bottom = 9 * u;
  const frame = 1.5 * u;
  const names = words.names.filter(Boolean);
  const mark = coupleMark(names);
  const joined =
    names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : (names[0] ?? "");

  for (let k = 1; ; k *= 0.95) {
    const blockNames = joined
      ? fitText(
          joined,
          {
            width: 78 * u,
            size: 9.6 * u * k,
            maxLines: 2,
            font: event === "party" ? "deco" : "light",
          },
          measure,
        )
      : null;
    const title = fitText(
      words.title,
      { width: 80 * u, size: 6.8 * u * k, maxLines: 3, font: "italic" },
      measure,
    );
    const line = fitText(
      words.line,
      { width: 68 * u, size: 4.6 * u * k, maxLines: 3, font: "caps" },
      measure,
    );
    const sealSide = mark ? 17 * u * Math.max(k, 0.8) : 0;
    // [height, gap before it]
    const stack = [
      [sealSide, 0],
      [heightOf(blockNames), blockNames && sealSide ? 2.5 * u : 0],
      [heightOf(title), 2 * u],
      [qrSide + 2 * frame, 3.5 * u],
      [heightOf(line), 3.5 * u],
    ] as const;
    const total = stack.reduce((sum, [h, gap]) => sum + h + gap, 0);
    const free = height - top - bottom - total;
    if (free < 0 && k > 0.3) continue;
    // Room to spare opens the gaps a little; the rest is shared above and below.
    const air = Math.max(0, Math.min(free / 6, 3.5 * u));
    let y = top + Math.max(0, free - 4 * air) / 2;
    const tops = stack.map(([h, gap], i) => {
      y += gap + (i > 0 && gap ? air : 0);
      const here = y;
      y += h;
      return here;
    });
    return {
      width,
      height,
      unit: u,
      mark,
      seal: mark ? { x: width / 2, y: tops[0]! + sealSide / 2, r: sealSide / 2 } : null,
      names: blockNames ? { ...blockNames, top: tops[1]! } : null,
      title: { ...title, top: tops[2]! },
      qr: { x: (width - qrSide) / 2, y: tops[3]! + frame, side: qrSide },
      frame,
      line: { ...line, top: tops[4]! },
    };
  }
}
