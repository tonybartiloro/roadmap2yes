import { describe, expect, it } from "vitest";
import { cateringSheet, sheetHead, type CateringAnswer } from "@/domain/catering";
import type { GuestView } from "@/features/guests/data";
import { buildRsvpModel } from "@/features/guests/rsvp-model";
import { buildRsvpIndex, presenceCounts } from "@/features/rsvp/summary";
import type { RsvpSnapshot } from "@/features/rsvp/view";
import { formatUpdated } from "./data";
import { BOTTOM, layoutSheet, wrap, type Measure } from "./pdf-layout";

const NOW = new Date("2026-12-27T13:32:00Z");

/** 300 people: children, infants, party only, the couple, one "no" in seven and one without answer in five. */
function many(count: number) {
  const guests = Array.from({ length: count }, (_, i): GuestView => {
    const spouse = i === 0 ? "A" : i === 1 ? "B" : null;
    const party = !spouse && i % 11 === 0;
    return {
      id: `g${i}`,
      firstName: `Nome${i}`,
      lastName: "Esempio",
      category: i % 25 === 24 ? "infant" : i % 10 === 9 ? "child" : "adult",
      side: null,
      phone: null,
      email: null,
      notes: "NOTA-PRIVATA",
      groupId: null,
      tableId: party || i % 13 === 0 ? null : `t${Math.floor(i / 10)}`,
      seat: (i % 10) + 1,
      spouse,
      partyOnly: party,
      deletedAt: null,
      version: 1,
    };
  });
  const snapshot = {
    links: [],
    splits: [],
    resendGuestIds: [],
    responses: guests.flatMap((g, i) =>
      g.spouse || i % 5 === 0
        ? []
        : [
            {
              guestId: g.id,
              status: i % 7 === 0 ? ("no" as const) : ("yes" as const),
              diet: i % 4 === 0 ? ["vegetarian"] : i % 9 === 0 ? ["vegan", "gluten_free"] : [],
              dietNote: i % 17 === 0 ? "frutta a guscio, crostacei e tutto ciò che è fritto" : null,
              answeredAt: NOW.toISOString(),
              source: "guest" as const,
              updatedAt: NOW.toISOString(),
            },
          ],
    ),
  } as unknown as RsvpSnapshot;
  const { recipients } = buildRsvpModel(guests, [], snapshot, NOW);
  const index = buildRsvpIndex(snapshot, { recipients }, NOW, guests);
  const tables = Array.from({ length: Math.ceil(count / 10) }, (_, i) => ({
    id: `t${i}`,
    name: `Tavolo ${i + 1}`,
    capacity: 10,
    deletedAt: null,
  }));
  return { guests, tables, index };
}

describe("numbers of the sheet and of Presenze", () => {
  const { guests, tables, index } = many(300);
  const presence = presenceCounts(guests, index);
  const answers: ReadonlyMap<string, CateringAnswer> = index;

  it("are the same on the same index", () => {
    const sheet = cateringSheet(guests, tables, answers, { includePending: false, names: false });
    expect(sheet.confirmed).toBe(presence.yes);
    expect(sheet.pending).toBe(presence.pending);
    expect(sheet.total.people).toBe(presence.seats);
    expect(sheet.party?.people ?? 0).toBe(presence.yesParty);
    const party = sheet.party!;
    expect(sheet.total.adults + party.adults).toBe(presence.yesAdults);
    expect(sheet.total.children + party.children).toBe(presence.yesChildren);
    expect(sheet.total.infants + party.infants).toBe(presence.yesInfants);
    const rows = [...sheet.tables, ...(sheet.unseated ? [sheet.unseated] : [])];
    expect(rows.reduce((n, b) => n + b.people, 0)).toBe(sheet.total.people);
  });

  it("add the ones who have not answered when asked", () => {
    const sheet = cateringSheet(guests, tables, answers, { includePending: true, names: false });
    expect(sheet.total.people + sheet.party!.people).toBe(presence.yes + presence.pending);
    expect(sheet.total.waiting + sheet.party!.waiting).toBe(presence.pending);
  });

  it("never carry the private note of a guest", () => {
    const sheet = cateringSheet(guests, tables, answers, { includePending: true, names: true });
    expect(JSON.stringify(sheet)).not.toContain("NOTA-PRIVATA");
  });
});

/** Every letter as wide as half its size. */
const measure: Measure = (text, font) => text.length * font.size * 0.18;

describe("layoutSheet", () => {
  const { guests, tables, index } = many(300);
  const sheet = cateringSheet(guests, tables, index, { includePending: true, names: true });
  const head = sheetHead({
    couple: "Jolanda & Tito",
    date: null,
    place: null,
    updated: formatUpdated(NOW),
    pending: sheet.pending,
    includePending: true,
  });
  const pages = layoutSheet(head, sheet, measure);

  it("keeps every line inside the page", () => {
    expect(pages.length).toBeGreaterThan(2);
    pages.forEach((page, i) => {
      const body = page.texts.slice(0, -2);
      expect(body.every((t) => t.y < BOTTOM && t.y > 12)).toBe(true);
      expect(page.texts.at(-1)!.text).toBe(`Pagina ${i + 1} di ${pages.length}`);
    });
  });

  it("does not split a table and repeats the column heads", () => {
    for (const block of sheet.tables) {
      const on = pages.filter((p) => p.texts.some((t) => t.text === block.title));
      expect(on).toHaveLength(1);
    }
    for (const page of pages.slice(1)) expect(page.texts[0]!.text).not.toMatch(/^Tavolo \d/);
    expect(pages[1]!.texts[0]!.text).toBe("Tavolo per tavolo");
  });

  it("splits a block longer than a page without losing a line", () => {
    const crowd = cateringSheet(guests, [], index, { includePending: true, names: true });
    const out = layoutSheet(head, crowd, measure);
    const words = out.flatMap((p) => p.texts.map((t) => t.text)).join(" ");
    for (const note of crowd.unseated!.notes) {
      expect(words.replace(/\s+/g, " ")).toContain(note.split(" (")[1]!.split(" ")[0]!);
    }
  });

  it("says again whose lines they are on the page a long block continues on", () => {
    const big = many(900);
    const crowd = cateringSheet(big.guests, [], big.index, { includePending: true, names: true });
    const out = layoutSheet(head, crowd, measure);
    const starts = out.map((p) => p.texts.slice(0, 6).map((t) => t.text));
    const continued = starts.filter((texts) => texts[5] === "Senza tavolo (segue)");
    expect(continued.length).toBeGreaterThan(0);
    // every page that opens on the lines of the block says so first, under the column heads
    for (const texts of starts.slice(1)) {
      if (texts[0] === "Tavolo per tavolo") expect(texts[5]).toBe("Senza tavolo (segue)");
    }
  });

  it("writes the time of Rome and cuts a word longer than its column", () => {
    expect(formatUpdated(NOW)).toBe("27 dicembre 2026, 14.32");
    const lines = wrap("a".repeat(100), 20, { size: 10 }, measure);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe("a".repeat(100));
    expect(lines.every((l) => measure(l, { size: 10 }) <= 20)).toBe(true);
  });
});
