/**
 * The sheet put on A4 pages (FEAT-2026-039): where every word and line goes, in millimetres. Pure: the measure of a
 * word comes from the caller. Same columns and same order as the sheet on screen. A table is not split if it fits in
 * a page, and the column heads come back at the top of every page.
 */
import {
  COLUMN_HEADS,
  countsOf,
  dietText,
  notesText,
  PARTY_NOTE,
  waitingText,
  type CateringSheet,
  type SheetBlock,
  type SheetHead,
} from "@/domain/catering";

export const PAGE = { width: 210, height: 297, margin: 12 } as const;
const LEFT = PAGE.margin;
const RIGHT = PAGE.width - PAGE.margin;
/** The footer lives under this line. */
export const BOTTOM = PAGE.height - PAGE.margin - 7;
const NUMBER = 20;
const NAME = RIGHT - LEFT - NUMBER * 4;
const PT_MM = 25.4 / 72;

export interface Font {
  /** Points. */
  size: number;
  bold?: boolean;
  /** The face of the title. */
  title?: boolean;
}
export type Measure = (text: string, font: Font) => number;

export interface TextMark extends Font {
  text: string;
  x: number;
  /** Baseline. */
  y: number;
  align: "left" | "right";
}
export interface RuleMark {
  y: number;
  height: number;
  color: string;
}
export interface SheetPage {
  texts: TextMark[];
  rules: RuleMark[];
}

/** A piece of one height that is never cut: a line of text with what stands beside it, or a rule. */
type Line =
  | { height: number; texts: Omit<TextMark, "y">[] }
  | { height: number; rule: Omit<RuleMark, "y"> & { at: number } };
interface Group {
  lines: Line[];
  /** The column heads this group stands under. */
  heads?: Line[];
  /** Its title again, for the page a group taller than a page goes on. */
  again?: Line[];
}

/** Words on as many lines as they need; a word longer than the line is cut. */
export function wrap(text: string, width: number, font: Font, measure: Measure): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next, font) <= width) {
      line = next;
      continue;
    }
    if (line) out.push(line);
    line = "";
    for (const char of word) {
      if (line && measure(line + char, font) > width) {
        out.push(line);
        line = "";
      }
      line += char;
    }
  }
  if (line) out.push(line);
  return out.length ? out : [""];
}

const heightOf = (font: Font) => font.size * PT_MM * 1.4;
const total = (lines: readonly Line[]) => lines.reduce((sum, l) => sum + l.height, 0);

interface Cell {
  text: string;
  x: number;
  width: number;
  font: Font;
  align?: "right";
}

/** Cells side by side, each wrapped in its own width: one `Line` per line of text. */
function row(cells: readonly Cell[], measure: Measure): Line[] {
  const wrapped = cells.map((c) => wrap(c.text, c.width, c.font, measure));
  const count = Math.max(...wrapped.map((w) => w.length));
  const height = Math.max(...cells.map((c) => heightOf(c.font)));
  return Array.from({ length: count }, (_, i) => ({
    height,
    texts: cells.flatMap((c, at) => {
      const text = wrapped[at]![i];
      return text ? [{ ...c.font, text, x: c.x, align: c.align ?? ("left" as const) }] : [];
    }),
  }));
}

const space = (height: number): Line => ({ height, texts: [] });
const rule = (color: string, thickness = 0.25): Line => ({
  height: 1.6,
  rule: { color, height: thickness, at: 0.6 },
});

const numberCells = (values: readonly string[], font: Font): Cell[] =>
  values.map((text, i) => ({
    text,
    x: LEFT + NAME + NUMBER * (i + 1),
    width: NUMBER,
    font,
    align: "right" as const,
  }));

function heads(first: string, measure: Measure): Line[] {
  const font: Font = { size: 9, bold: true };
  return [
    ...row(
      [{ text: first, x: LEFT, width: NAME - 2, font }, ...numberCells(COLUMN_HEADS, font)],
      measure,
    ),
    rule("#000000", 0.35),
  ];
}

const titleFont = (strong: boolean): Font => ({ size: strong ? 13 : 11.5, bold: true });

const goesOn = (block: SheetBlock, measure: Measure, strong = false): Line[] =>
  row(
    [{ text: `${block.title} (segue)`, x: LEFT, width: NAME - 3, font: titleFont(strong) }],
    measure,
  );

function blockLines(block: SheetBlock, measure: Measure, strong: boolean): Line[] {
  const title = titleFont(strong);
  const body: Font = { size: 10.5 };
  const indent = LEFT + 4;
  return [
    space(1),
    ...row(
      [
        { text: block.title, x: LEFT, width: NAME - 3, font: title },
        ...numberCells(countsOf(block).map(String), title),
      ],
      measure,
    ),
    ...block.diets.flatMap((diet) =>
      row(
        [
          { text: dietText(diet), x: indent, width: NAME + NUMBER * 3 - 8, font: body },
          {
            text: String(diet.count),
            x: RIGHT,
            width: NUMBER,
            font: body,
            align: "right",
          },
        ],
        measure,
      ),
    ),
    ...[notesText(block), waitingText(block)].flatMap((text) =>
      text ? row([{ text, x: indent, width: RIGHT - indent, font: body }], measure) : [],
    ),
    rule(strong ? "#000000" : "#999999"),
  ];
}

function groupsOf(head: SheetHead, sheet: CateringSheet, measure: Measure): Group[] {
  const wide = RIGHT - LEFT;
  const full = (text: string, font: Font) => row([{ text, x: LEFT, width: wide, font }], measure);
  const intro: Line[] = [
    ...full(head.title, { size: 24, title: true }),
    ...head.lines.flatMap((line) => full(line, { size: 12 })),
    space(1),
    ...full(head.updated, { size: 10 }),
    ...(head.missing ? full(head.missing, { size: 10, bold: true }) : []),
    space(1),
    rule("#000000", 0.6),
    space(3),
  ];
  const groups: Group[] = [{ lines: intro }];
  const totalHeads = heads("A tavola", measure);
  groups.push({
    heads: totalHeads,
    lines: blockLines(sheet.total, measure, true),
    again: goesOn(sheet.total, measure, true),
  });
  const tableHeads = heads("Tavolo per tavolo", measure);
  for (const block of [...sheet.tables, ...(sheet.unseated ? [sheet.unseated] : [])]) {
    groups.push({
      heads: tableHeads,
      lines: blockLines(block, measure, false),
      again: goesOn(block, measure),
    });
  }
  if (sheet.party) {
    groups.push({
      heads: [...full(PARTY_NOTE, { size: 11, bold: true }), ...heads("Al party", measure)],
      lines: blockLines(sheet.party, measure, false),
      again: goesOn(sheet.party, measure),
    });
  }
  return groups;
}

export function layoutSheet(head: SheetHead, sheet: CateringSheet, measure: Measure): SheetPage[] {
  const pages: SheetPage[] = [];
  let page: SheetPage = { texts: [], rules: [] };
  let y: number = PAGE.margin;
  let under: Line[] | undefined;
  const newPage = () => {
    pages.push(page);
    page = { texts: [], rules: [] };
    y = PAGE.margin;
    under = undefined;
  };
  const put = (line: Line) => {
    if ("rule" in line) {
      page.rules.push({ y: y + line.rule.at, height: line.rule.height, color: line.rule.color });
    } else {
      // the baseline: about three quarters down the line
      for (const t of line.texts) page.texts.push({ ...t, y: y + line.height * 0.76 });
    }
    y += line.height;
  };

  for (const group of groupsOf(head, sheet, measure)) {
    const opening = group.heads && group.heads !== under ? group.heads : [];
    const gap = opening.length && under !== group.heads && y > PAGE.margin ? 4 : 0;
    const whole = total(group.lines);
    const room = BOTTOM - PAGE.margin - total(group.heads ?? []);
    const needed = gap + total(opening) + (whole <= room ? whole : total(group.lines.slice(0, 3)));
    if (y + needed > BOTTOM && y > PAGE.margin) newPage();
    if (group.heads && group.heads !== under) {
      if (y > PAGE.margin) y += gap;
      group.heads.forEach(put);
      under = group.heads;
    }
    for (const line of group.lines) {
      // only a group taller than a page gets here
      if (y + line.height > BOTTOM) {
        newPage();
        group.heads?.forEach(put);
        under = group.heads;
        group.again?.forEach(put);
      }
      put(line);
    }
  }
  pages.push(page);

  // the footer, once the number of pages is known
  const font: Font = { size: 8.5 };
  pages.forEach((p, i) => {
    const base = { ...font, y: PAGE.height - PAGE.margin };
    p.texts.push(
      { ...base, text: `${head.title} · ${head.updated}`, x: LEFT, align: "left" },
      { ...base, text: `Pagina ${i + 1} di ${pages.length}`, x: RIGHT, align: "right" },
    );
  });
  return pages;
}
