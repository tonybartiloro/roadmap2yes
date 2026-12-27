import { describe, expect, it } from "vitest";
import {
  copyIsOver,
  theDay,
  contacts,
  frameAt,
  frames,
  romeInstant,
  seating,
  stampText,
  timedMoments,
  type DayMoment,
  type DayPerson,
} from ".";

const iso = (ms: number) => new Date(ms).toISOString();
const moment = (starts: string, title: string, extra: Partial<DayMoment> = {}): DayMoment => ({
  starts,
  title,
  audience: "all",
  place: null,
  note: null,
  ...extra,
});
const MOMENTS = [
  moment("01:00", "Spaghettata"),
  moment("16:00", "Cerimonia", { place: "Pieve" }),
  moment("18:30", "Aperitivo"),
  moment("20:00", "Cena", { place: "Sala grande" }),
  moment("23:00", "Torta"),
  moment("23:00", "Party", { audience: "party" }),
];
const DATE = "2027-09-03";

const shown = (at: string, state: "chosen" | "provisional" = "chosen", loaded = at) => {
  const all = frames(state, DATE, MOMENTS, new Date(loaded));
  return all[frameAt(all, new Date(at).getTime())]!;
};

describe("romeInstant", () => {
  it("follows summer and winter time, on both sides of the changes", () => {
    expect(iso(romeInstant("2027-09-03", "18:30"))).toBe("2027-09-03T16:30:00.000Z");
    expect(iso(romeInstant("2027-01-15", "18:30"))).toBe("2027-01-15T17:30:00.000Z");
    expect(iso(romeInstant("2027-03-28", "01:00"))).toBe("2027-03-28T00:00:00.000Z");
    expect(iso(romeInstant("2027-03-28", "03:30"))).toBe("2027-03-28T01:30:00.000Z");
    expect(iso(romeInstant("2027-10-31", "01:00"))).toBe("2027-10-30T23:00:00.000Z");
    expect(iso(romeInstant("2027-10-31", "04:00"))).toBe("2027-10-31T03:00:00.000Z");
  });
});

describe("frames", () => {
  it("counts the days before, also when the page was written days ago", () => {
    expect(shown("2027-08-22T10:00:00+02:00").title).toBe("Mancano 12 giorni");
    expect(shown("2027-09-02T23:59:00+02:00", "chosen", "2027-08-22T10:00:00+02:00").title).toBe(
      "Manca un giorno",
    );
  });

  it("says where the day starts, then now and next, until six of the morning after", () => {
    const before = shown("2027-09-03T09:00:00+02:00");
    expect([before.kicker, before.title, before.detail]).toEqual([
      "Si comincia alle 16.00",
      "Cerimonia",
      "Pieve",
    ]);
    expect(before.countdownTo).toBe(romeInstant(DATE, "16:00"));
    const aperitivo = shown("2027-09-03T19:35:00+02:00");
    expect([aperitivo.kicker, aperitivo.title, aperitivo.detail]).toEqual([
      "Adesso",
      "Aperitivo",
      "dalle 18.30",
    ]);
    expect(aperitivo.next).toEqual({
      at: romeInstant(DATE, "20:00"),
      text: "Cena, 20.00, Sala grande",
    });
    expect(shown("2027-09-04T00:30:00+02:00").title).toBe("Torta · Party");
    const last = shown("2027-09-04T05:59:00+02:00");
    expect([last.title, last.next]).toEqual(["Spaghettata", null]);
    expect(shown("2027-09-04T06:00:00+02:00").title).toBe("Il giorno è passato");
    expect(shown("2027-09-09T12:00:00+02:00").title).toBe("Il giorno è passato");
  });

  it("has no wedding day for a provisional date and nothing without a date", () => {
    expect(shown("2027-09-03T19:00:00+02:00", "provisional").title).toBe(
      "La data provvisoria è oggi",
    );
    expect(frames("none", null, MOMENTS, new Date())).toEqual([]);
  });

  it("says Oggi sposi without any moment", () => {
    const all = frames("chosen", DATE, [], new Date("2027-09-03T10:00:00+02:00"));
    expect(all[0]!.title).toBe("Oggi sposi");
  });
});

describe("timedMoments", () => {
  it("keeps the small hours last and dims a moment when the next one starts", () => {
    const list = timedMoments("chosen", DATE, MOMENTS);
    expect(list.map((m) => m.title)).toEqual([
      "Cerimonia",
      "Aperitivo",
      "Cena",
      "Torta",
      "Party",
      "Spaghettata",
    ]);
    expect(list[0]!.pastFrom).toBe(romeInstant(DATE, "18:30"));
    expect(list[3]!.pastFrom).toBe(romeInstant("2027-09-04", "01:00"));
    expect(list[5]!.pastFrom).toBe(romeInstant("2027-09-04", "06:00"));
    expect(timedMoments("provisional", DATE, MOMENTS)[0]!.pastFrom).toBeNull();
  });
});

describe("contacts", () => {
  it("builds safe links and keeps apart who cannot be called", () => {
    const { call, missing } = contacts([
      { id: "2", category: "", name: "Zeta", contactName: null, phone: "02 1234567" },
      { id: "1", category: "Fiori", name: "Petali", contactName: "Ada", phone: "333 1234567" },
      { id: "3", category: "Foto", name: "Scatti", contactName: null, phone: "javascript:1" },
    ]);
    expect(call.map((c) => [c.name, c.tel, c.chat])).toEqual([
      ["Petali", "tel:3331234567", "393331234567"],
      ["Zeta", "tel:021234567", null],
    ]);
    expect(missing.map((c) => c.name)).toEqual(["Scatti"]);
  });
});

describe("seating", () => {
  const person = (name: string, extra: Partial<DayPerson> = {}): DayPerson => ({
    name,
    tableId: "t10",
    seat: null,
    spouse: false,
    partyOnly: false,
    answer: "yes",
    ...extra,
  });

  it("puts the couple first, numbers in order and leaves out who said no", () => {
    const result = seating(
      [
        { id: "t10", name: "Tavolo 10", spouses: false },
        { id: "t2", name: "Tavolo 2", spouses: false },
        { id: "s", name: "Sposi", spouses: true },
        { id: "e", name: "Vuoto", spouses: false },
      ],
      [
        person("Bea", { seat: 2 }),
        person("Ada", { seat: 1, answer: "pending" }),
        person("No", { answer: "no" }),
        person("Cleo", { tableId: "t2" }),
        person("Jolanda", { tableId: "s", spouse: true, answer: "pending" }),
        person("Dino", { tableId: null }),
        person("Elio", { tableId: "gone" }),
        person("Fede", { tableId: null, partyOnly: true }),
      ],
    );
    expect(result.tables.map((t) => t.name)).toEqual(["Sposi", "Tavolo 2", "Tavolo 10"]);
    expect(result.tables[0]!.people[0]!.pending).toBe(false);
    expect(result.tables[2]!.people.map((p) => [p.name, p.pending])).toEqual([
      ["Ada", true],
      ["Bea", false],
    ]);
    expect(result.unplaced.map((p) => p.name)).toEqual(["Dino", "Elio"]);
    expect(result.party.map((p) => p.name)).toEqual(["Fede"]);
  });
});

describe("stampText", () => {
  it("is in Rome time", () => {
    expect(stampText(new Date("2027-09-02T22:05:00Z"))).toEqual({
      time: "00.05",
      day: "3 settembre",
    });
  });
});

describe("far from the day, and after it", () => {
  it("counts the real days left, also months ahead", () => {
    const now = new Date("2027-02-15T10:00:00+01:00"); // 200 days before
    const all = frames("chosen", DATE, MOMENTS, now);
    expect(all[frameAt(all, now.getTime())]!.title).toBe("Mancano 200 giorni");
    // a copy opened days later still says the right number
    expect(all[frameAt(all, now.getTime() + 13 * 86_400_000)]!.title).toBe("Mancano 187 giorni");
  });

  it("has one definition of the day: midnight to six of the morning after, Rome", () => {
    const { from, until } = theDay(DATE);
    expect([iso(from), iso(until)]).toEqual([
      "2027-09-02T22:00:00.000Z",
      "2027-09-04T04:00:00.000Z",
    ]);
  });

  it("keeps no copy from the fourth day after", () => {
    expect(copyIsOver(DATE, new Date("2027-09-06T23:00:00+02:00"))).toBe(false);
    expect(copyIsOver(DATE, new Date("2027-09-07T00:30:00+02:00"))).toBe(true);
    expect(copyIsOver(null, new Date("2027-09-07T00:30:00+02:00"))).toBe(false);
  });
});
