import { afterEach, describe, expect, it, vi } from "vitest";
import { STYLES, contrastRatio, sampleContent, type InviteInput } from "@/domain/invites";
import {
  cardFlow,
  PRINT_INK,
  createPen,
  fitNames,
  inviteLines,
  italianaCovers,
  loadInviteFonts,
  partyWords,
  weddingWords,
  type Ctx,
} from "./text";

const FONTS = { garamond: '"Garamond", "Garamond Fallback"', italiana: '"Italiana", "Italiana Fallback"' };
const adults = (...names: string[]) => names.map((firstName) => ({ firstName, category: "adult" as const }));
const TWELVE = ["Anna", "Luca", "Marta", "Paolo", "Sofia", "Leo", "Nina", "Anna", "Luca", "Marta", "Paolo", "Sofia"];
const measure = (text: string, size: number) => text.length * size * 0.42;

/** A canvas that writes down the texts: each letter is 0.42 em wide. */
function paper({ letterSpacing = true } = {}) {
  const texts: { text: string; x: number; y: number; size: number; font: string }[] = [];
  const strokes: { text: string; width: number }[] = [];
  const size = () => Number(/([\d.]+)px/.exec(state.font)![1]);
  const state = {
    font: "",
    textAlign: "center",
    ...(letterSpacing ? { letterSpacing: "0px" } : {}),
    measureText: (text: string) => ({ width: [...text].length * (size() * 0.42 + parseFloat(state.letterSpacing ?? "0")) }),
    strokeText: (text: string) => strokes.push({ text, width: state.lineWidth! }),
    fillText: (text: string, x: number, y: number) => texts.push({ text, x, y, size: size(), font: state.font }),
  } as { font: string; textAlign: string; letterSpacing?: string; lineWidth?: number };
  const g = new Proxy(state, { get: (t, k) => (k in t ? t[k as keyof typeof t] : () => undefined) });
  return { g: g as unknown as Ctx, texts, strokes };
}
const lines = (event: "wedding" | "party", over: Partial<InviteInput> = {}) => inviteLines(sampleContent(event, over));

describe("inviteLines", () => {
  it("takes every word from the content", () => {
    expect(lines("wedding", { people: adults("Anna", "Luca") })).toEqual({
      event: "wedding",
      names: ["Anna", "Luca"],
      lead: ["CON GIOIA VI INVITIAMO", "AL NOSTRO MATRIMONIO"],
      a: "Jolanda",
      b: "Tito",
      mark: "J&T",
      day: "SABATO 12 GIUGNO 2027",
      time: "ORE 16.30",
      place: "Villa dei Cipressi, Fiesole",
    });
  });
  it("copes with one partner and with nothing decided yet", () => {
    const got = lines("party", { partner1: null, date: null, time: null, place: null });
    expect(got).toMatchObject({ a: "Tito", b: null, mark: "T", day: "DATA DA CONFERMARE", time: null, place: "Luogo da confermare" });
  });
  it("splits a long phrase in three", () => {
    const phrase = "Con immensa gioia {vi} invitiamo al nostro matrimonio, insieme alle nostre famiglie";
    expect(lines("wedding", { texts: { phrase } }).lead).toHaveLength(3);
  });
  it("splits a phrase full of names without searching every way to do it (SEC2-6)", () => {
    const people = adults(...Array.from({ length: 20 }, (_, i) => TWELVE[i % 12]!));
    const content = sampleContent("wedding", { people, texts: { phrase: "{nomi} ".repeat(15).trim() } });
    // thousands of words: the full search would not end within the test
    const { lead } = inviteLines({ ...content, phrase: Array(20).fill(content.phrase).join(" ") });
    expect(lead).toHaveLength(3);
    expect(lead.join(" ")).toHaveLength(content.phrase.length * 20 + 19);
  });
});

describe("fitNames", () => {
  const W = 1248;
  const box = { size: 104.4, frame: W / 0.7, maxWidth: W * 0.76, maxHeight: 1800 * 0.32 };
  it("keeps the prototype's size for two names", () => {
    const got = fitNames(["Anna", "Luca"], box, measure);
    expect(got.size).toBeCloseTo(104.4);
    expect(got.lines).toEqual(["Anna e Luca"]);
  });
  it("never cuts a name, up to 20, and 12 names stay readable: 16 px on a 320 px phone", () => {
    for (let n = 1; n <= 20; n++) {
      const names = Array.from({ length: n }, (_, i) => TWELVE[i % 12]!);
      const got = fitNames(names, box, measure);
      expect(got.lines.join(" ").replaceAll(",", "").replace(" e ", " ").split(" ")).toEqual(names);
      expect(got.lines.length * got.lineHeight).toBeLessThanOrEqual(box.maxHeight + 1e-6);
      for (const line of got.lines) expect(measure(line, got.size)).toBeLessThanOrEqual(box.maxWidth + 1e-6);
      if (n <= 12) expect((got.size / box.frame) * 320).toBeGreaterThanOrEqual(16);
    }
  });
  it("leaves no name alone on the last line when it can", () => {
    const got = fitNames(["Marta", "Luca", "Sofia", "Leo", "Nina"], box, measure);
    expect(got.lines).toEqual(["Marta, Luca,", "Sofia, Leo e Nina"]);
  });
  it("stays inside a low strip when it must", () => {
    const strip = { size: 104, frame: Infinity, maxWidth: 1363, maxHeight: 285, mustFit: true };
    const got = fitNames([...TWELVE, ...TWELVE], strip, measure);
    expect(got.lines.length * got.lineHeight).toBeLessThanOrEqual(285);
  });
});

describe("cardFlow", () => {
  const one = { nameLines: 1, nameStep: 7, leadLines: 2, time: true, couple: 2 } as const;
  it("is the prototype with one line of names", () => {
    expect(cardFlow("wedding", one)).toMatchObject({ names: 17, lead: 25, a: 45, amp: 53.5, b: 66, day: 77, time: 81.6, place: 87.2, scale: 1, small: 1 });
    expect(cardFlow("party", one)).toMatchObject({ names: 18, lead: 25.5, a: 46, b: 66, day: 75.5, place: 85.4, scale: 1 });
  });
  it("keeps the order and stays on the card with many names and a long phrase", () => {
    for (const event of ["wedding", "party"] as const) {
      const at = cardFlow(event, { ...one, nameLines: 5, nameStep: 6.4, leadLines: 3 });
      const order = [at.names + 4 * 6.4, at.lead, at.lead + 2 * at.leadStep, at.a, at.amp, at.b, at.day, at.time, at.place];
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      expect(at.place).toBeLessThan(91);
    }
  });
});

describe("words on the card", () => {
  it("prints all the texts, foil and ink apart", () => {
    const { g, texts } = paper();
    const content = lines("wedding", { people: adults("D'Amico", "Zoë") });
    weddingWords(g, 1248, 1800, content, createPen(FONTS), { part: "ink" });
    expect(texts.map((t) => t.text)).toEqual(["D'Amico e Zoë", ...content.lead, content.day, content.time, content.place]);
    texts.length = 0;
    weddingWords(g, 1248, 1800, content, createPen(FONTS), { part: "foil" });
    expect(texts.map((t) => t.text)).toEqual(["Jolanda", "&", "Tito"]);
  });
  it("thickens the small printed lines only, on the light cards only", () => {
    const { g, strokes } = paper();
    const content = lines("wedding");
    weddingWords(g, 1248, 1800, content, createPen(FONTS));
    expect(strokes.map((s) => s.text)).toEqual([...content.lead, content.day, content.time, content.place]);
    expect(strokes.every((s) => s.width > 0)).toBe(true);
    strokes.length = 0;
    partyWords(g, 1248, 1800, lines("party"), createPen(FONTS));
    expect(strokes).toEqual([]);
  });
  it("prints with inks that contrast with every card", () => {
    for (const style of ["ceralacca", "fioritura", "fedi"] as const)
      STYLES[style].palettes.forEach((palette, i) =>
        expect(contrastRatio(PRINT_INK[style][i]!, palette.colors.bg), `${style} ${i + 1}`).toBeGreaterThanOrEqual(7),
      );
  });
  it("writes both partners in Cormorant when one has a letter Italiana lacks", () => {
    const couple = (partner1: string) => {
      const { g, texts } = paper();
      partyWords(g, 1248, 1800, lines("party", { partner1, partner2: "Zoë" }), createPen(FONTS));
      return texts.filter((t) => t.text === partner1 || t.text === "Zoë").map((t) => /"(\w+)"/.exec(t.font)![1]);
    };
    expect(couple("Jolanda")).toEqual(["Italiana", "Italiana"]);
    expect(couple("Łucja")).toEqual(["Garamond", "Garamond"]);
    expect(italianaCovers("Niccolò & D’Amico")).toBe(true);
  });
  it("spaces the letters by hand where the canvas cannot", () => {
    const width = (letterSpacing: boolean) => {
      const { g, texts } = paper({ letterSpacing });
      createPen(FONTS).line(g, "ORE 16.30", 500, 0, 40, "caps", 900, 0.16);
      return texts;
    };
    expect(width(true)).toHaveLength(1);
    const byHand = width(false);
    expect(byHand.map((t) => t.text).join("")).toBe("ORE 16.30");
    const step = 40 * 0.42 + 40 * 0.16;
    byHand.slice(1).forEach((t, i) => expect(t.x - byHand[i]!.x).toBeCloseTo(step));
    // the visible word is centred: the last gap is not counted
    expect((byHand[0]!.x + byHand.at(-1)!.x + 40 * 0.42) / 2).toBeCloseTo(500);
  });
});

describe("loadInviteFonts", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("asks for the real family with the real texts, and a missing file is not an error", async () => {
    const load = vi.fn((font: string, text: string) => {
      void text;
      return font.includes("600") ? Promise.reject(new Error("offline")) : Promise.resolve([]);
    });
    vi.stubGlobal("document", { fonts: { load } });
    await loadInviteFonts(FONTS, lines("party", { people: adults("Łukasz", "Zoë") }));
    const calls = load.mock.calls;
    expect(calls.every(([font]) => !font.includes("Fallback"))).toBe(true);
    expect(calls.find(([font]) => font.startsWith("italic 500"))![1]).toContain("Łukasz, Zoë");
    expect(calls.some(([font]) => font.includes("Italiana"))).toBe(true);
  });
});
