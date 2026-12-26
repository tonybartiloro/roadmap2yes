import {
  MAX_NAMES_HEIGHT,
  MAX_NAMES_WIDTH,
  NAMES_LINE_HEIGHT,
  balanceLines,
  baseSizeFraction,
  coupleMark,
  layoutNames,
  type InviteContent,
  type InviteEvent,
  type Measure,
} from "@/domain/invites";

/**
 * Text drawn on canvas for the scenes. Every word comes from `InviteContent`; the position and size of each line
 * are those of the approved prototype when names and phrase have its length, and make room when they are longer.
 * No three.js here: this file is pure canvas and can be tested alone.
 */

export type Ctx = CanvasRenderingContext2D;

/** `fontFamily` values given by `next/font` (`inviteFonts` in `../fonts`). */
export type FontFamilies = Readonly<{ garamond: string; italiana: string }>;

export type FontKey = "light" | "lightItalic" | "italic" | "caps" | "deco";
const FONTS: Readonly<Record<FontKey, { style: string; family: keyof FontFamilies }>> = {
  light: { style: "300", family: "garamond" },
  lightItalic: { style: "italic 300", family: "garamond" },
  italic: { style: "italic 500", family: "garamond" },
  caps: { style: "600", family: "garamond" },
  deco: { style: "400", family: "italiana" },
};

/** Italiana has Western European letters only ("Ł" is missing): such a text goes whole to Cormorant. */
const ITALIANA = /^[\u0020-\u007E\u00A0-\u00FF\u0131\u0152\u0153\u2013\u2014\u2018\u2019\u201C\u201D]*$/;
export const italianaCovers = (text: string): boolean => ITALIANA.test(text);

/** The key really used for a text, after the check on the letters. */
export const resolveFont = (key: FontKey, text: string): FontKey =>
  key === "deco" && !italianaCovers(text) ? "light" : key;

export function fontCss(fonts: FontFamilies, key: FontKey, size: number): string {
  const { style, family } = FONTS[key];
  return `${style} ${size}px ${fonts[family]}`;
}

/** What the scenes print, already in the shape of the card. */
export type InviteLines = Readonly<{
  event: InviteEvent;
  names: readonly string[];
  /** The phrase in capitals, on two lines (three when long). */
  lead: readonly string[];
  a: string;
  /** Null with one partner only. */
  b: string | null;
  /** "J&T", for the seal. */
  mark: string;
  day: string;
  time: string | null;
  place: string;
}>;

const upper = (text: string) => text.toLocaleUpperCase("it");
const LEAD_TWO_LINES = 56;

export function inviteLines(content: InviteContent): InviteLines {
  const [a = "", b = null] = content.couple;
  return {
    event: content.event,
    names: content.names,
    lead: balanceLines(upper(content.phrase), content.phrase.length > LEAD_TWO_LINES ? 3 : 2),
    a,
    b,
    mark: coupleMark(content.couple),
    day: upper(content.dayText),
    time: content.timeText === null ? null : upper(content.timeText),
    place: content.placeText,
  };
}

export type Pen = Readonly<{
  /** One centred line, shrunk until it fits in `max`. `track` = letter spacing in em, `weight` = extra stroke in em. Returns the size used. */
  line(g: Ctx, text: string, x: number, y: number, size: number, font: FontKey, max: number, track?: number, weight?: number): number;
  /** The place on one line; a long one on two, rather than too small to read. */
  venue(g: Ctx, text: string, x: number, y: number, size: number, font: FontKey, max: number, weight?: number): void;
  /** Width of a text at a size, for `fitNames`. */
  measure(g: Ctx, font: FontKey): Measure;
}>;

const MIN_PX = 10;

/** Safari before `letterSpacing` on canvas: the letters are placed one by one. */
function spaced(g: Ctx, text: string, x: number, y: number, gap: number, stroke: boolean): void {
  const letters = [...text];
  const align = g.textAlign;
  g.textAlign = "left";
  let at = x - letters.reduce((sum, letter) => sum + g.measureText(letter).width + gap, 0) / 2;
  for (const letter of letters) {
    g.fillText(letter, at, y);
    if (stroke) g.strokeText(letter, at, y);
    at += g.measureText(letter).width + gap;
  }
  g.textAlign = align;
}

export function createPen(fonts: FontFamilies): Pen {
  const line: Pen["line"] = (g, text, x, y, size, font, max, track = 0, weight = 0) => {
    const key = resolveFont(font, text);
    const native = "letterSpacing" in g;
    const byHand = !native && track > 0.05;
    let s = size;
    const width = () => {
      g.font = fontCss(fonts, key, s);
      if (native) g.letterSpacing = `${track * s}px`;
      return g.measureText(text).width + (byHand ? [...text].length * track * s : 0);
    };
    while (width() > max && s > MIN_PX) s *= 0.96;
    const at = x + (track * s) / 2;
    g.lineWidth = weight * s;
    g.lineJoin = "round";
    if (byHand) spaced(g, text, at, y, track * s, weight > 0);
    else {
      g.fillText(text, at, y);
      if (weight > 0) g.strokeText(text, at, y);
    }
    return s;
  };
  return {
    line,
    venue(g, text, x, y, size, font, max, weight) {
      if (text.length <= 32) {
        line(g, text, x, y, size, font, max, 0, weight);
        return;
      }
      const cut = text.indexOf(",");
      const rows =
        cut > 8 && cut < text.length - 4
          ? [text.slice(0, cut), text.slice(cut + 1).trim()]
          : balanceLines(text, 2);
      rows.forEach((row, i) =>
        line(g, row, x, y - size * 0.24 + i * size * 0.9, size * 0.84, font, max, 0, weight),
      );
    },
    measure: (g, font) => (text, size) => {
      if ("letterSpacing" in g) g.letterSpacing = "0px";
      g.font = fontCss(fonts, font, size);
      return g.measureText(text).width;
    },
  };
}

export type NamesBox = Readonly<{
  /** Size of one or two names (the prototype's). More names start from the same size, or smaller. */
  size: number;
  /** Width of the whole FRAME in the same unit: the sizes of design 2.5 are fractions of what the guest sees. */
  frame: number;
  maxWidth: number;
  maxHeight: number;
  /** Goes under the minimum size of the design to stay in the box: only where the names are repeated (envelope). */
  mustFit?: boolean;
}>;
export type FittedNames = Readonly<{ size: number; lineHeight: number; lines: readonly string[] }>;

/** `layoutNames` (the one rule for names) inside a box of the scene, with lines of similar length. */
export function fitNames(names: readonly string[], box: NamesBox, measure: Measure): FittedNames {
  const base = baseSizeFraction(names.length);
  const first = names.length <= 2 ? box.size : Math.min(box.size, base * box.frame);
  const at = (start: number, maxWidth: number) => {
    const card = start / base;
    const k = (card * MAX_NAMES_WIDTH) / maxWidth;
    return layoutNames(names, card, box.maxHeight / MAX_NAMES_HEIGHT, (text, size) => measure(text, size) * k);
  };
  let start = first;
  let best = at(start, box.maxWidth);
  while (box.mustFit && best.lines.length * best.lineHeight > box.maxHeight + 1e-6 && start > first * 0.25) {
    start *= 0.94;
    best = at(start, box.maxWidth);
  }
  // Same size and number of lines in a narrower box: no name left alone on the last line.
  for (let width = box.maxWidth * 0.96; width > box.maxWidth * 0.4 && best.lines.length > 1; width *= 0.96) {
    const next = at(start, width);
    if (next.size < best.size - 1e-6 || next.lines.length > best.lines.length) break;
    best = next;
  }
  return { size: best.size, lineHeight: best.size * NAMES_LINE_HEIGHT, lines: best.lines };
}

/** Baselines of the prototype, in hundredths of the card height. `top` = highest first baseline, `bottom` = lowest last one. */
type CardSpec = Readonly<
  Record<"top" | "names" | "lead" | "leadStep" | "a" | "amp" | "b" | "rule" | "day" | "time" | "place" | "bottom", number>
>;
const WEDDING: CardSpec = { top: 13, names: 17, lead: 25, leadStep: 4, a: 45, amp: 53.5, b: 66, rule: 71.4, day: 77, time: 81.6, place: 87.2, bottom: 88.6 };
const PARTY: CardSpec = { top: 17.2, names: 18, lead: 25.5, leadStep: 3.9, a: 46, amp: 54.4, b: 66, rule: 71, day: 75.5, time: 79.8, place: 85.4, bottom: 88 };

export type Flow = Readonly<
  Record<"names" | "lead" | "leadStep" | "a" | "amp" | "b" | "rule" | "day" | "time" | "place", number> & {
    /** Scale of the couple's names. */
    scale: number;
    /** Scale of the small text, which gives way later. */
    small: number;
  }
>;

/** Longer names or phrase push the rest down and tighten it. With one line and a two-line phrase: the prototype. */
export function cardFlow(
  event: InviteEvent,
  input: Readonly<{ nameLines: number; nameStep: number; leadLines: number; time: boolean; couple: 1 | 2 }>,
): Flow {
  const spec = event === "wedding" ? WEDDING : PARTY;
  const extra = Math.max(0, input.nameLines - 1) * input.nameStep;
  const names = Math.max(spec.top, spec.names - extra);
  const lead = names + extra + (spec.lead - spec.names);
  const leadExtra = (input.leadLines - 2) * spec.leadStep;
  const scale = Math.max(0.42, Math.min(1, (spec.bottom - lead) / (spec.place - spec.lead + leadExtra)));
  const y = (v: number) => lead + (v - spec.lead + leadExtra) * scale;
  return {
    names,
    lead,
    leadStep: spec.leadStep * scale,
    a: y(input.couple === 2 ? spec.a : (spec.a + spec.b) / 2 + 2),
    amp: y(spec.amp),
    b: y(spec.b),
    rule: y(spec.rule),
    day: y(spec.day),
    time: y(spec.time),
    // when all is tighter, a place on two lines must not touch the time
    place: y(input.time ? spec.place : spec.time + 1.2) + (1 - scale) * 4,
    scale,
    small: Math.min(1, scale * 1.3),
  };
}

/** `foil` = only what is gilded, `ink` = only what is printed, `all` = everything in one material. */
export type WordsPart = "foil" | "ink" | "all";
export type WordsOptions = Readonly<{
  part?: WordsPart;
  /** Border of the card. */
  frame?: boolean;
  /** Width of the card over the width of the frame when the invitation is open. */
  visible?: number;
}>;

/**
 * Ink of what is printed on the wedding cards (guests, phrase, date, time, place), one per palette of `STYLES`.
 * Darker than the inks of the still card: on the 3D card thin letters are softened and come out paler.
 * The last two of Fedi are dark silks, with light ink.
 */
export const PRINT_INK = {
  ceralacca: ["#2a1809", "#2a1809", "#2a1809", "#2a1809", "#2a1809"],
  fioritura: ["#34170f", "#2f170b", "#18230f", "#22152f"],
  fedi: ["#291a08", "#34110c", "#101a0b", "#fff3dc", "#fff3dc"],
} as const;
/** Extra stroke of the small lines (phrase, date, time, place) printed on the wedding cards, in em. */
export const SMALL_WEIGHT = 0.03;

/** The envelope's card fills this part of the frame's width. */
export const CARD_VISIBLE = 0.7;

/** The printed invitation of the wedding: couple in gold, the rest in ink. */
export function weddingWords(g: Ctx, w: number, h: number, lines: InviteLines, pen: Pen, options: WordsOptions = {}): void {
  const { part = "all", frame = true, visible = CARD_VISIBLE } = options;
  const x = w / 2;
  const u = h / 100;
  const names = fitNames(
    lines.names,
    { size: u * 5.8, frame: w / visible, maxWidth: w * 0.76, maxHeight: h * MAX_NAMES_HEIGHT },
    pen.measure(g, "italic"),
  );
  const at = flowOf(lines, names, u);
  if (part !== "foil") {
    names.lines.forEach((row, i) =>
      pen.line(g, row, x, u * at.names + i * names.lineHeight, names.size, "italic", w * 0.8),
    );
    lines.lead.forEach((row, i) =>
      pen.line(g, row, x, u * (at.lead + i * at.leadStep), u * 2.5 * at.small, "caps", w * 0.8, 0.16, SMALL_WEIGHT),
    );
    pen.line(g, lines.day, x, u * at.day, u * 2.9 * at.small, "caps", w * 0.82, 0.12, SMALL_WEIGHT);
    if (lines.time) pen.line(g, lines.time, x, u * at.time, u * 2.9 * at.small, "caps", w * 0.7, 0.12, SMALL_WEIGHT);
    pen.venue(g, lines.place, x, u * at.place, u * 4.3 * at.small, "italic", w * 0.76, SMALL_WEIGHT);
  }
  if (part === "ink") return;
  if (frame) {
    g.lineWidth = u * 0.16;
    g.strokeRect(w * 0.055, w * 0.055, w * 0.89, h - w * 0.11);
    g.lineWidth = u * 0.09;
    g.strokeRect(w * 0.072, w * 0.072, w * 0.856, h - w * 0.144);
  }
  pen.line(g, lines.a, x, u * at.a, u * 16 * at.scale, "light", w * 0.8, -0.01);
  if (lines.b) {
    pen.line(g, "&", x, u * at.amp, u * 8.5 * at.scale, "lightItalic", w * 0.3);
    pen.line(g, lines.b, x, u * at.b, u * 16 * at.scale, "light", w * 0.8, -0.01);
  }
  g.fillRect(x - w * 0.06, u * at.rule, w * 0.12, u * 0.12);
}

/** Both names in the same face, also when only one has a letter Italiana lacks. */
const coupleFont = (lines: InviteLines): FontKey => resolveFont("deco", lines.a + (lines.b ?? ""));

/** The invitation to the party, all in gold. */
export function partyWords(g: Ctx, w: number, h: number, lines: InviteLines, pen: Pen, options: WordsOptions = {}): void {
  const { frame = false, visible = 1 } = options;
  const x = w / 2;
  const u = h / 100;
  if (frame) decoCorners(g, w, h);
  const names = fitNames(
    lines.names,
    { size: u * 6, frame: w / visible, maxWidth: w * 0.76, maxHeight: h * MAX_NAMES_HEIGHT },
    pen.measure(g, "italic"),
  );
  const at = flowOf(lines, names, u);
  names.lines.forEach((row, i) =>
    pen.line(g, row, x, u * at.names + i * names.lineHeight, names.size, "italic", w * 0.8),
  );
  lines.lead.forEach((row, i) =>
    pen.line(g, row, x, u * (at.lead + i * at.leadStep), u * 2.5 * at.small, "caps", w * 0.76, 0.16),
  );
  const couple = coupleFont(lines);
  pen.line(g, lines.a, x, u * at.a, u * 14 * at.scale, couple, w * 0.76);
  if (lines.b) {
    pen.line(g, "&", x, u * at.amp, u * 8 * at.scale, "italic", w * 0.3);
    pen.line(g, lines.b, x, u * at.b, u * 14 * at.scale, couple, w * 0.76);
  }
  pen.line(g, lines.day, x, u * at.day, u * 2.7 * at.small, "caps", w * 0.76, 0.13);
  if (lines.time) pen.line(g, lines.time, x, u * at.time, u * 2.7 * at.small, "caps", w * 0.7, 0.13);
  pen.venue(g, lines.place, x, u * at.place, u * 4.2 * at.small, "italic", w * 0.7);
}

const flowOf = (lines: InviteLines, names: FittedNames, u: number): Flow =>
  cardFlow(lines.event, {
    nameLines: names.lines.length,
    nameStep: names.lineHeight / u,
    leadLines: lines.lead.length,
    time: lines.time !== null,
    couple: lines.b ? 2 : 1,
  });

function decoCorners(g: Ctx, w: number, h: number): void {
  const margin = w * 0.06;
  const corner = w * 0.13;
  g.lineWidth = (h / 100) * 0.14;
  for (const k of [0, 1, 2]) {
    const q = margin + k * w * 0.014;
    const r = corner - k * w * 0.02;
    g.beginPath();
    let started = false;
    for (const [sx, sy] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      const px = sx ? w - q : q;
      const py = sy ? h - q : q;
      const ix = sx ? -1 : 1;
      const iy = sy ? -1 : 1;
      const points: [number, number][] = [
        [px, py + iy * r],
        [px + ix * r * 0.42, py + iy * r],
        [px + ix * r * 0.42, py + iy * r * 0.42],
        [px + ix * r, py + iy * r * 0.42],
        [px + ix * r, py],
      ];
      if (sx !== sy) points.reverse();
      for (const [a, b] of points) {
        if (started) g.lineTo(a, b);
        else g.moveTo(a, b);
        started = true;
      }
    }
    g.closePath();
    g.stroke();
  }
}

/** Names on a strip `w` x `h` (label of the envelope, tag of a closed scene): centred on the baseline `y` of one line. */
export function namesStrip(
  g: Ctx,
  names: readonly string[],
  pen: Pen,
  strip: Readonly<{ x: number; y: number; size: number; maxWidth: number; maxHeight: number }>,
): void {
  const fitted = fitNames(
    names,
    { size: strip.size, frame: Infinity, maxWidth: strip.maxWidth, maxHeight: strip.maxHeight, mustFit: true },
    pen.measure(g, "italic"),
  );
  const first = strip.y - ((fitted.lines.length - 1) * fitted.lineHeight) / 2 - (strip.size - fitted.size) * 0.3;
  fitted.lines.forEach((row, i) =>
    pen.line(g, row, strip.x, first + i * fitted.lineHeight, fitted.size, "italic", strip.maxWidth),
  );
}

/**
 * Waits for the faces of this invitation, asked WITH ITS TEXTS so that the files with the extended letters
 * ("Łukasz") come too. A face that does not arrive is not an error: the browser uses the next family.
 */
export async function loadInviteFonts(fonts: FontFamilies, lines: InviteLines): Promise<void> {
  const couple = [lines.a, lines.b ?? ""].join("");
  const wanted: [FontKey, string][] = [
    ["italic", `${lines.names.join(", ")} e ${lines.place}${lines.mark}&`],
    ["caps", [...lines.lead, lines.day, lines.time ?? ""].join(" ")],
    [lines.event === "wedding" ? "light" : coupleFont(lines), couple],
    // "&" and the initials on the back of the card
    ["lightItalic", `& ${lines.mark}`],
  ];
  await Promise.all(
    wanted.map(async ([key, text]) => {
      const { style, family } = FONTS[key];
      // Only the real family: the metric fallback of next/font is a local() face that may not exist.
      const real = fonts[family].split(",")[0]!;
      try {
        await document.fonts.load(`${style} 40px ${real}`, text || "A");
      } catch {
        // offline or blocked: the text is drawn with the next family
      }
    }),
  );
}
