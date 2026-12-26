/** AC15: the card on the sheet, its QR as shapes, long texts, colours, the file and what the browser remembers. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { allCombinations, contrastRatio, MIN_TEXT_CONTRAST } from "@/domain/invites";
import { cardTones } from "@/features/invites/public/tones";
import { createPen, type Ctx } from "@/features/invites/scene/text";
import { writePdf } from "@/lib/pdf";
import { readPdf } from "@/lib/pdf/reader";
import { encodeQr, QR_MARGIN } from "@/lib/qr";
import { FIRST_CHOICES, readChoices, saveChoices } from "./choices";
import { drawCard } from "./draw";
import {
  BASELINE,
  cardLayout,
  cardStyle,
  DEFAULT_TITLE,
  defaultLine,
  fitText,
  LINE_MAX,
  qrShapes,
  sheetLayout,
  TITLE_MAX,
  type Block,
  type Measure,
  type Words,
} from "./layout";
import { PDF_TITLE, sheetShapes } from "./sheet";

const URL_ = `https://matrimonio.example/foto/${"Ab3_".repeat(10)}xyz`;
const letters = new Intl.Segmenter("it");
/** Half an em for each letter: a little wider than the real faces. */
const measure: Measure = (_font, text) => [...letters.segment(text)].length * 0.5;

const WORDS: Words = {
  names: ["Jolanda", "Tito"],
  title: DEFAULT_TITLE.wedding,
  line: defaultLine(true),
};
const HARD: readonly [string, Words][] = [
  [
    "texts of the largest size",
    {
      ...WORDS,
      title: "Parole ".repeat(20).slice(0, TITLE_MAX),
      line: "Ancora foto ".repeat(20).slice(0, LINE_MAX),
    },
  ],
  [
    "one word with no space",
    { ...WORDS, title: "M".repeat(TITLE_MAX), line: "m".repeat(LINE_MAX) },
  ],
  [
    "long names",
    {
      ...WORDS,
      names: ["Jolanda Maria Addolorata Beatrice", "Tito Francesco Massimiliano Ottaviano"],
    },
  ],
  [
    "emoji",
    {
      ...WORDS,
      names: ["Jolanda 💐", "Tito 🥂"],
      title: "📸".repeat(30),
      line: "Foto 👨‍👩‍👧 ".repeat(9),
    },
  ],
  ["no names", { ...WORDS, names: [] }],
];

const size = (format: "four" | "one") => {
  const sheet = sheetLayout(format);
  return { ...sheet.cards[0]!, qrSide: sheet.qrSide };
};

describe("sheetLayout", () => {
  it("puts four cards with 7 mm of white in the quarters of the A4, or one sign", () => {
    expect(sheetLayout("four").cards).toEqual([
      { x: 7, y: 7, width: 91, height: 134.5 },
      { x: 112, y: 7, width: 91, height: 134.5 },
      { x: 7, y: 155.5, width: 91, height: 134.5 },
      { x: 112, y: 155.5, width: 91, height: 134.5 },
    ]);
    expect(sheetLayout("one").cards).toEqual([{ x: 7, y: 7, width: 196, height: 283 }]);
    expect(sheetLayout("four").qrSide).toBe(55);
    expect(sheetLayout("one").qrSide).toBe(110);
  });

  it("draws thin cutting marks on the sheet, none over a card", () => {
    const { cards, marks } = sheetLayout("four");
    expect(marks).toHaveLength(32);
    for (const mark of marks) {
      expect(Math.min(mark.width, mark.height)).toBeLessThan(0.2);
      expect(mark.x).toBeGreaterThan(0);
      expect(mark.x + mark.width).toBeLessThan(210);
      for (const card of cards) {
        const apart =
          mark.x + mark.width <= card.x ||
          mark.x >= card.x + card.width ||
          mark.y + mark.height <= card.y ||
          mark.y >= card.y + card.height;
        expect(apart).toBe(true);
      }
    }
    expect(sheetLayout("one").marks).toEqual([]);
  });
});

describe("the QR of the card", () => {
  it.each(["four", "one"] as const)("is in the PDF exactly as encoded, %s", (format) => {
    const sheet = sheetLayout(format);
    const layout = cardLayout(size(format), "wedding", WORDS, measure);
    const pdf = readPdf(
      writePdf({
        title: PDF_TITLE,
        image: { jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), width: 1, height: 1 },
        places: sheet.cards,
        rects: sheetShapes(URL_, format, layout.qr),
      }),
    );
    const { size: side, modules } = encodeQr(URL_);
    expect(pdf.places).toHaveLength(sheet.cards.length);
    expect(pdf.title).not.toMatch(/Jolanda|Tito/);
    for (const card of sheet.cards) {
      const x = card.x + layout.qr.x;
      const y = card.y + layout.qr.y;
      const unit = sheet.qrSide / (side + 2 * QR_MARGIN);
      const inside = pdf.rects.filter(
        (r) =>
          r.x >= x - 0.01 && r.y >= y - 0.01 && r.x < x + sheet.qrSide && r.y < y + sheet.qrSide,
      );
      // first the white square, margin included, above the picture
      expect(inside[0]).toMatchObject({ color: "#ffffff" });
      expect(inside[0]!.width).toBeCloseTo(sheet.qrSide, 2);
      expect(inside[0]!.height).toBeCloseTo(sheet.qrSide, 2);
      const drawn = Array.from({ length: side + 2 * QR_MARGIN }, (_, row) =>
        Array.from({ length: side + 2 * QR_MARGIN }, (_, column) => {
          const [px, py] = [x + (column + 0.5) * unit, y + (row + 0.5) * unit];
          return inside
            .slice(1)
            .some((r) => px > r.x && px < r.x + r.width && py > r.y && py < r.y + r.height);
        }),
      );
      const expected = drawn.map((row, j) =>
        row.map((_, i) => modules[j - QR_MARGIN]?.[i - QR_MARGIN] === true),
      );
      expect(drawn).toEqual(expected);
    }
    expect(pdf.content.lastIndexOf(" Do")).toBeLessThan(pdf.content.indexOf(" re"));
  });

  it("has modules of about a millimetre on the small card", () => {
    const unit = qrShapes(URL_, { x: 0, y: 0, side: 55 })[1]!.height;
    expect(unit).toBeGreaterThan(0.9);
  });
});

const bottomOf = (block: Block) => block.top + block.lines.length * block.lineHeight;
const same = (lines: readonly string[]) => lines.join("").replace(/\s/g, "");

describe.each(["four", "one"] as const)("cardLayout, %s", (format) => {
  const card = size(format);

  it.each([["the proposed texts", WORDS] as const, ...HARD])(
    "keeps every letter and nothing on top of anything: %s",
    (_name, words) => {
      const layout = cardLayout(card, "wedding", words, measure);
      const blocks = [layout.names, layout.title, layout.line].filter((b) => b !== null);
      for (const block of blocks) {
        for (const line of block.lines) {
          expect(measure(block.font, line) * block.size).toBeLessThanOrEqual(card.width * 0.8);
        }
        // still readable on paper
        expect(block.size).toBeGreaterThan(card.width * 0.025);
      }
      expect(same(layout.title.lines)).toBe(words.title.replace(/\s/g, ""));
      expect(same(layout.line.lines)).toBe(words.line.replace(/\s/g, ""));
      for (const name of words.names) {
        expect(same(layout.names!.lines)).toContain(name.replace(/\s/g, ""));
      }
      const sealBottom = layout.seal ? layout.seal.y + layout.seal.r : 0;
      if (layout.names) {
        expect(layout.names.top).toBeGreaterThanOrEqual(sealBottom);
        expect(layout.title.top).toBeGreaterThanOrEqual(bottomOf(layout.names));
      }
      expect(layout.qr.y - layout.frame).toBeGreaterThanOrEqual(bottomOf(layout.title));
      expect(layout.line.top).toBeGreaterThanOrEqual(layout.qr.y + layout.qr.side + layout.frame);
      expect(bottomOf(layout.line)).toBeLessThanOrEqual(card.height - 6 * layout.unit);
      expect(layout.qr.x + layout.qr.side / 2).toBeCloseTo(card.width / 2);
    },
  );
});

describe("fitText", () => {
  it("goes on a second line before getting smaller", () => {
    const box = { width: 20, size: 2, maxLines: 2, font: "italic" } as const;
    const block = fitText("Jolanda e Tito insieme", box, measure);
    expect(block.size).toBe(2);
    expect(block.lines).toHaveLength(2);
    expect(block.lines.join(" ")).toBe("Jolanda e Tito insieme");
  });
});

describe("cardStyle", () => {
  it("reads well in all 24 sets, on the colour and on white", () => {
    for (const { style, palette } of allCombinations()) {
      for (const light of [false, true]) {
        const { colors } = cardStyle(style.event, style.id, palette, light);
        const { lift } = cardTones(style.id, colors);
        for (const ground of light ? ["#ffffff"] : [colors.bg, lift]) {
          for (const ink of [colors.ink, colors.accent]) {
            expect(
              contrastRatio(ink, ground),
              `${style.id} ${palette} ${light}`,
            ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          }
        }
        if (light) expect(colors.bg).toBe("#ffffff");
      }
    }
  });
});

/** A canvas that only remembers the words written on it. */
function fakeCanvas() {
  const written: { text: string; y: number }[] = [];
  const gradient = { addColorStop: () => undefined };
  const target: Record<string, unknown> = {
    fillText: (text: string, _x: number, y: number) => written.push({ text, y }),
    measureText: (text: string) => ({ width: text.length }),
    createRadialGradient: () => gradient,
  };
  const g = new Proxy(target, {
    get: (object, name: string) => (name in object ? object[name] : () => undefined),
  });
  return { g: g as unknown as Ctx, written };
}

describe("drawCard", () => {
  const fonts = { garamond: "garamond", italiana: "italiana" };

  it("writes seal, names, title and line, never the address, in every set and both ways", () => {
    for (const { style, palette } of allCombinations()) {
      for (const light of [false, true]) {
        const { g, written } = fakeCanvas();
        const layout = cardLayout(size("four"), style.event, WORDS, measure);
        drawCard(g, layout, cardStyle(style.event, style.id, palette, light), createPen(fonts), 10);
        expect(written.map((w) => w.text)).toEqual([
          "J&T",
          ...layout.names!.lines,
          ...layout.title.lines,
          ...layout.line.lines,
        ]);
        const first = layout.title.top + layout.title.size * BASELINE;
        expect(written.find((w) => w.text === layout.title.lines[0])!.y).toBeCloseTo(first * 10);
      }
    }
  });
});

describe("the choices of the card", () => {
  const store = new Map<string, string>();
  afterEach(() => {
    store.clear();
    vi.unstubAllGlobals();
  });
  const stub = () =>
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });

  it("are remembered by the browser, for each wedding", () => {
    stub();
    const chosen = {
      ...FIRST_CHOICES,
      format: "one" as const,
      light: true,
      title: { wedding: "Il giorno di Jolanda e Tito", party: "" },
    };
    saveChoices("w1", chosen);
    expect(readChoices("w1")).toEqual(chosen);
    expect(readChoices("w2")).toEqual(FIRST_CHOICES);
  });

  it("start again when what is stored cannot be read, and never pass the limits", () => {
    stub();
    store.set("r2y-cartoncino:w1", "{not json");
    expect(readChoices("w1")).toEqual(FIRST_CHOICES);
    store.set(
      "r2y-cartoncino:w1",
      JSON.stringify({ format: 3, title: { wedding: "a".repeat(200) } }),
    );
    expect(readChoices("w1").title.wedding).toHaveLength(TITLE_MAX);
    expect(readChoices("w1").format).toBe("four");
  });
});
