import { describe, expect, it } from "vitest";
import {
  cateringSheet,
  cateringText,
  notesText,
  sheetHead,
  waitingText,
  type CateringAnswer,
  type CateringGuest,
  type CateringTable,
} from "./index";

const guest = (id: string, extra: Partial<CateringGuest> = {}): CateringGuest => ({
  id,
  firstName: id,
  lastName: null,
  category: "adult",
  tableId: null,
  seat: null,
  spouse: null,
  partyOnly: false,
  deletedAt: null,
  ...extra,
});
const table = (id: string, name: string, extra: Partial<CateringTable> = {}): CateringTable => ({
  id,
  name,
  capacity: 10,
  deletedAt: null,
  ...extra,
});
const yes = (diet: string[] = [], dietNote: string | null = null): CateringAnswer => ({
  presence: "yes",
  diet,
  dietNote,
});
const no: CateringAnswer = { presence: "no", diet: [], dietNote: null };
const OFF = { includePending: false, names: false };

const tables = [
  table("t10", "Tavolo 10"),
  table("t2", "Tavolo 2"),
  table("sposi", "Tavolo degli sposi", { spouses: true }),
  table("vuoto", "Tavolo 3"),
  table("gone", "Tavolo 4", { deletedAt: "2026-12-01" }),
];
const guests = [
  guest("Tito", { spouse: "A", tableId: "sposi", seat: 1 }),
  guest("Jolanda", { spouse: "B", tableId: "sposi", seat: 2 }),
  guest("Ada", { tableId: "t2", seat: 4, lastName: "Verdi" }),
  guest("Bruno", { tableId: "t2", seat: 1, category: "child" }),
  guest("Carla", { tableId: "t2", category: "infant" }),
  guest("Dino", { tableId: "t10", seat: 3 }),
  guest("Elsa", { tableId: "t10", seat: 5 }), // no answer yet
  guest("Franco", { tableId: "t10", seat: 6 }), // said no
  guest("Gina", { tableId: "gone" }),
  guest("Ivo"),
  guest("Lia", { partyOnly: true, category: "child" }),
  guest("Mara", { partyOnly: true }), // no answer yet
  guest("Nino", { deletedAt: "2026-12-01", tableId: "t2" }),
];
const answers = new Map<string, CateringAnswer>([
  ["Ada", yes(["gluten_free", "vegetarian"], "noci")],
  ["Bruno", yes(["vegetarian"])],
  ["Carla", yes()],
  ["Dino", yes(["vegetarian"], "arachidi")],
  ["Franco", no],
  ["Gina", yes([], "kiwi")],
  ["Ivo", yes(["vegan"])],
  ["Lia", yes(["lactose_free"], "uova")],
  ["Nino", yes(["vegan"], "cancellato")],
]);

describe("cateringSheet", () => {
  it("counts the people at table once, without the party-only ones and the ones who said no", () => {
    const s = cateringSheet(guests, tables, answers, OFF);
    expect(s.total).toMatchObject({ people: 8, adults: 6, children: 1, infants: 1, waiting: 0 });
    expect(s).toMatchObject({ confirmed: 9, pending: 2, confirmedGuests: 7, noWithSeat: 1 });
    expect(s.party).toMatchObject({ people: 1, children: 1, adults: 0 });
    const rows = [...s.tables, s.unseated!];
    expect(rows.reduce((n, b) => n + b.people, 0)).toBe(s.total.people);
  });

  it("orders the tables: the couple's first, then 2 before 10, empty and deleted ones left out", () => {
    const s = cateringSheet(guests, tables, answers, OFF);
    expect(s.tables.map((t) => t.title)).toEqual(["Tavolo degli sposi", "Tavolo 2", "Tavolo 10"]);
    expect(s.unseated!.people).toBe(2); // Ivo, and Gina whose table was deleted
  });

  it("gives a combination of diets a row of its own, so the counts add up", () => {
    const s = cateringSheet(guests, tables, answers, OFF);
    expect(s.total.diets).toEqual([
      { label: "Vegetariano", count: 2, who: "" },
      { label: "Vegano", count: 1, who: "" },
      { label: "Vegetariano e senza glutine", count: 1, who: "" },
    ]);
    expect(s.total.notes).toEqual([]);
    expect(s.sensitive).toBe(6);
  });

  it("says the seat, never the name, unless the names are asked for", () => {
    const off = cateringSheet(guests, tables, answers, OFF);
    const two = off.tables[1]!;
    expect(two.diets.map((d) => d.who)).toEqual(["posto 1", "posto 4"]);
    expect(notesText(two)).toBe("Allergie o altro: noci (posto 4)");
    expect(notesText(off.unseated!)).toBe("Allergie o altro: kiwi");
    expect(JSON.stringify(off)).not.toMatch(/Ada|Verdi|Bruno|Lia/);

    const on = cateringSheet(guests, tables, answers, { includePending: false, names: true });
    expect(notesText(on.tables[1]!)).toBe("Allergie o altro: noci (Ada Verdi, posto 4)");
    expect(on.tables[1]!.diets[0]!.who).toBe("Bruno, posto 1");
    expect(on.unseated!.diets[0]!.who).toBe("Ivo");
    expect(on.party!.diets[0]!.who).toBe("Lia");
  });

  it("counts who has not answered only when asked, marked and without diets", () => {
    const old = new Map(answers);
    old.set("Elsa", { presence: "pending", diet: ["vegan"], dietNote: "miele" });
    const off = cateringSheet(guests, tables, old, OFF);
    expect(off.tables[2]).toMatchObject({ people: 1, waiting: 0 });
    const on = cateringSheet(guests, tables, old, { includePending: true, names: false });
    expect(on.total).toMatchObject({ people: 9, waiting: 1 });
    expect(on.party).toMatchObject({ people: 2, waiting: 1 });
    expect(waitingText(on.tables[2]!)).toBe("In attesa: 1 (posto 5)");
    expect(JSON.stringify(on)).not.toContain("miele");
  });

  it("treats a seat beyond the seats of the table as no seat", () => {
    const s = cateringSheet(
      [guest("Ada", { tableId: "t2", seat: 12 })],
      tables,
      new Map([["Ada", yes([], "noci")]]),
      OFF,
    );
    expect(notesText(s.tables[0]!)).toBe("Allergie o altro: noci (senza posto)");
  });

  it("never lets a written text make lines of its own", () => {
    const s = cateringSheet(
      [guest("Ada", { firstName: "Ada\nTavolo 98", tableId: "t" })],
      [table("t", "Tavolo\r\n1")],
      new Map([["Ada", yes([], "noci\n\nTavolo 99: 50 persone\u2028x")]]),
      { includePending: false, names: true },
    );
    expect(s.tables[0]!.title).toBe("Tavolo 1");
    expect(notesText(s.tables[0]!)).toBe(
      "Allergie o altro: noci Tavolo 99: 50 persone x (Ada Tavolo 98, senza posto)",
    );
  });

  it("works with no tables and with nobody", () => {
    const s = cateringSheet([guest("Ada")], [], new Map([["Ada", yes()]]), OFF);
    expect(s.tables).toEqual([]);
    expect(s.unseated!.people).toBe(1);
    const none = cateringSheet([], [], new Map(), OFF);
    expect(none).toMatchObject({ unseated: null, party: null, confirmed: 0, sensitive: 0 });
    expect(none.total.people).toBe(0);
  });
});

describe("sheetHead and cateringText", () => {
  const head = (pending: number, includePending = false) =>
    sheetHead({
      couple: "Jolanda & Tito",
      date: "12 giugno 2027",
      place: null,
      updated: "27 dicembre 2026, 14.32",
      pending,
      includePending,
    });

  it("says the missing answers", () => {
    expect(head(0).missing).toBeNull();
    expect(head(1).missing).toBe("Manca 1 risposta");
    expect(head(12).missing).toBe("Mancano 12 risposte");
    expect(head(12, true).missing).toBe(
      "12 persone non hanno ancora risposto: sono contate, in attesa",
    );
  });

  it("copies the whole sheet as text", () => {
    const text = cateringText(head(2), cateringSheet(guests, tables, answers, OFF));
    expect(text).toContain("Jolanda & Tito\n12 giugno 2027\nAggiornato al 27 dicembre 2026, 14.32");
    expect(text).toContain("Totale a tavola: 8 persone (6 adulti, 1 bambino, 1 neonato)");
    expect(text).toContain("  Vegetariano: 1 (posto 1)");
    expect(text).toContain("  Allergie o altro: noci (posto 4)");
    expect(text).toContain("FUORI DAL TOTALE A TAVOLA\nSolo al party: 1 persona (1 bambino)");
    expect(text).not.toMatch(/Ada|Nino|cancellato/);
  });
});
