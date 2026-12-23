import { describe, expect, it } from "vitest";
import { buildInviteContent, placeLabel } from "./content";
import { SAMPLE_FAMILY, sampleContent, sampleInput } from "./samples";
import { STYLES } from "./styles";

describe("InviteContent", () => {
  it("builds the wedding sample: names, couple, texts, date, time, place", () => {
    const c = sampleContent("wedding");
    expect(c).toMatchObject({
      style: "ceralacca",
      palette: 1,
      paletteName: "Salvia e rosso",
      namesText: "Marta, Luca, Sofia, Leo e Nina",
      coupleText: "Jolanda e Tito",
      phrase: "Con gioia vi invitiamo al nostro matrimonio",
      dateText: "12 giugno 2027",
      dayText: "sabato 12 giugno 2027",
      dateKnown: true,
      timeText: "ore 16.30",
      placeText: "Villa dei Cipressi, Fiesole",
    });
    expect(c.colors).toBe(STYLES.ceralacca.palettes[0].colors);
  });

  it("party, one guest: 'ti' and the capital at the start", () => {
    const c = sampleContent("party", { people: [SAMPLE_FAMILY[0]!], first: 2 });
    expect(c.phrase).toBe("Ti aspettiamo per brindare e ballare fino a tardi");
    expect(c.coupleText).toBe("Tito e Jolanda");
    expect(c.timeText).toBe("dalle 21.30");
    expect(c.style).toBe("nero-oro");
  });

  it("one partner without a name: one name, the invitation exists", () => {
    const c = buildInviteContent(sampleInput("wedding", { partner2: null }))!;
    expect(c.couple).toEqual(["Jolanda"]);
  });

  it("no partner name: no invitation (BR4)", () => {
    expect(buildInviteContent(sampleInput("wedding", { partner1: null, partner2: " " }))).toBeNull();
  });

  it("missing date, place and time (BR4): the page says so, the time line is absent", () => {
    const c = sampleContent("wedding", { date: null, place: null, time: null });
    expect(c).toMatchObject({ dateText: "Data da confermare", dayText: "Data da confermare", dateKnown: false, placeText: "Luogo da confermare", placeKnown: false, timeText: null });
  });

  it("a custom phrase that needs a value that is missing falls back to the default (P4)", () => {
    const c = sampleContent("wedding", { date: null, texts: { phrase: "Ci sposiamo il {data}" } });
    expect(c.phrase).toBe("Con gioia vi invitiamo al nostro matrimonio");
    expect(sampleContent("wedding", { texts: { phrase: "Ci sposiamo il {data}" } }).phrase).toBe("Ci sposiamo il 12 giugno 2027");
  });

  it("chosen style and palette are kept, a wrong one falls back", () => {
    expect(sampleContent("party", { style: "luci", palette: 3 })).toMatchObject({ style: "luci", paletteName: "Crepuscolo" });
    expect(sampleContent("wedding", { style: "luci", palette: 3 }).style).toBe("ceralacca");
  });

  it("never carries the group name: only names of the people", () => {
    expect(JSON.stringify(sampleContent("wedding"))).not.toMatch(/famiglia|gruppo/i);
  });

  it("joins name and town for the place (BR3)", () => {
    expect(placeLabel("Villa dei Cipressi", "Fiesole")).toBe("Villa dei Cipressi, Fiesole");
    expect(placeLabel("Villa dei Cipressi", null)).toBe("Villa dei Cipressi");
    expect(placeLabel(" ", undefined)).toBeNull();
  });
});
