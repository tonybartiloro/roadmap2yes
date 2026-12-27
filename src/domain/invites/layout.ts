/**
 * Scale of the names (design 2.5): the same rule in the page (320 px), the video (1080 px) and the GIF
 * (600 px). Sizes are fractions of the card width W; the caller gives the measure of its own font.
 */

/** Fraction of W by number of names. */
export function baseSizeFraction(count: number): number {
  if (count <= 2) return 0.09;
  if (count <= 4) return 0.075;
  if (count <= 6) return 0.065;
  if (count <= 9) return 0.058;
  return 0.052;
}

/** Minimum readable size for up to 12 names; below it the names are `small`. */
export const MIN_READABLE = 0.052;
/** Floor for more than 12 names, and for any long name that does not fit. */
export const FLOOR = 0.04;
export const MAX_NAMES_WIDTH = 0.84;
export const MAX_NAMES_HEIGHT = 0.32;
export const NAMES_LINE_HEIGHT = 1.25;
/** More names than this are all shown, smaller, and the app proposes to split the group (BR1). */
export const READABLE_NAMES = 12;

/** Width of `text` at `fontSize`, in the same unit as the card width. */
export type Measure = (text: string, fontSize: number) => number;

export type NamesLayout = Readonly<{
  /** Font size, in the unit of `cardWidth`. */
  size: number;
  lineHeight: number;
  lines: string[];
  /** True with more than 12 names, or when the size fell below the minimum readable one (very long names). */
  small: boolean;
}>;

/**
 * Tokens that never split: every name with its comma; "e" goes with the NEXT name so a line never ends
 * with a dangling "e" ("Marta, Luca, Sofia, Leo" / "e Nina").
 */
function tokens(names: readonly string[]): string[] {
  if (names.length <= 1) return [...names];
  const last = names.length - 1;
  return names.map((name, i) => (i === last ? `e ${name}` : i === last - 1 ? name : `${name},`));
}

/** Greedy wrap; a token wider than the line is broken by characters, only as a last resort. */
function wrap(parts: readonly string[], size: number, maxWidth: number, measure: Measure, breakLong: boolean): string[] {
  const lines: string[] = [];
  let line = "";
  const push = () => {
    if (line !== "") lines.push(line);
    line = "";
  };
  for (const part of parts) {
    const joined = line === "" ? part : `${line} ${part}`;
    if (measure(joined, size) <= maxWidth) {
      line = joined;
      continue;
    }
    push();
    if (breakLong && measure(part, size) > maxWidth) {
      let piece = "";
      for (const char of part) {
        if (piece !== "" && measure(piece + char, size) > maxWidth) {
          lines.push(piece);
          piece = "";
        }
        piece += char;
      }
      line = piece;
    } else {
      line = part;
    }
  }
  push();
  return lines;
}

/**
 * Largest size from the table that keeps every line within 84 % of W and the block within 32 % of H,
 * going down in 2 % steps to the floor. Names are never cut: at the floor a name wider than the line is
 * broken by characters.
 */
export function layoutNames(
  names: readonly string[],
  cardWidth: number,
  cardHeight: number,
  measure: Measure,
): NamesLayout {
  const list = names.filter((n) => n !== "");
  const parts = tokens(list);
  const maxWidth = cardWidth * MAX_NAMES_WIDTH;
  const maxHeight = cardHeight * MAX_NAMES_HEIGHT;
  const start = Math.max(baseSizeFraction(list.length), FLOOR) * cardWidth;
  const floor = FLOOR * cardWidth;
  const minReadable = MIN_READABLE * cardWidth;

  let size = start;
  for (;;) {
    const lines = wrap(parts, size, maxWidth, measure, false);
    const widest = Math.max(0, ...lines.map((l) => measure(l, size)));
    if (widest <= maxWidth && lines.length * size * NAMES_LINE_HEIGHT <= maxHeight) {
      return { size, lineHeight: size * NAMES_LINE_HEIGHT, lines, small: list.length > READABLE_NAMES || size < minReadable - 1e-9 };
    }
    if (size <= floor + 1e-9) break;
    size = Math.max(floor, size * 0.98);
  }
  const lines = wrap(parts, floor, maxWidth, measure, true);
  return { size: floor, lineHeight: floor * NAMES_LINE_HEIGHT, lines, small: true };
}

/** Above this many words the best split is not searched: the lines are filled one after the other. */
export const BALANCED_WORDS = 40;

/**
 * `count` lines of similar length, broken between words; fewer when there are fewer words. The search costs the
 * square of the words, so a phrase full of names is split in one pass instead (SEC2-6).
 */
export function balanceLines(text: string, count: number): string[] {
  const words = text.split(/\s+/).filter((word) => word !== "");
  const lines = Math.min(count, words.length);
  if (lines <= 1) return [words.join(" ")];
  return words.length > BALANCED_WORDS ? fillLines(words, lines) : bestSplit(words, lines);
}

function bestSplit(words: readonly string[], lines: number): string[] {
  if (lines <= 1) return [words.join(" ")];
  let best: string[] = [];
  let longest = Infinity;
  for (let i = 1; i <= words.length - lines + 1; i++) {
    const split = [words.slice(0, i).join(" "), ...bestSplit(words.slice(i), lines - 1)];
    const lengths = split.map((line) => line.length);
    // same longest line: the more even split wins
    const cost = Math.max(...lengths) - Math.min(...lengths) / 1000;
    if (cost < longest) [best, longest] = [split, cost];
  }
  return best;
}

/** Each word goes to the line where its middle falls. */
function fillLines(words: readonly string[], lines: number): string[] {
  const total = words.reduce((sum, word) => sum + word.length + 1, 0);
  const out: string[][] = Array.from({ length: lines }, () => []);
  let at = 0;
  for (const word of words) {
    out[Math.min(lines - 1, Math.floor(((at + word.length / 2) / total) * lines))]!.push(word);
    at += word.length + 1;
  }
  return out.filter((line) => line.length > 0).map((line) => line.join(" "));
}
