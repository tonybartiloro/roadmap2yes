import { describe, expect, it } from "vitest";
import {
  heldBack,
  proposalItems,
  proposeSeats,
  seatsMissing,
  type ProposalPresence,
  type SeatProposal,
} from "./proposal";
import { liveTableOf, occupancy } from "./seating";
import type { Guest, GuestGroup, GuestTable } from "./types";

// Invented names only: the repository is public.
const person = (id: string, patch: Partial<Guest> = {}): Guest => ({
  id,
  firstName: id,
  lastName: null,
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId: null,
  tableId: null,
  deletedAt: null,
  ...patch,
});
const table = (
  id: string,
  capacity: number | null,
  patch: Partial<GuestTable> = {},
): GuestTable => ({ id, name: id, capacity, deletedAt: null, ...patch });
const group = (id: string): GuestGroup => ({ id, name: id, deletedAt: null });
const many = (prefix: string, n: number, patch: Partial<Guest> = {}): Guest[] =>
  Array.from({ length: n }, (_, i) => person(`${prefix}${String(i).padStart(2, "0")}`, patch));

function propose(
  guests: Guest[],
  tables: GuestTable[],
  answers: Record<string, ProposalPresence> = {},
): SeatProposal {
  const groups = [...new Set(guests.map((g) => g.groupId).filter((g) => g !== null))].map(group);
  return proposeSeats({ guests, groups, tables, presenceOf: (id) => answers[id] ?? "pending" });
}
const at = (p: SeatProposal, tableId: string) =>
  p.tables.find((t) => t.tableId === tableId)?.people ?? [];
const sizes = (p: SeatProposal) => p.tables.map((t) => t.people.length).sort((a, b) => b - a);

describe("proposeSeats", () => {
  it("seats the rest of a group with its mates when they all fit, else together elsewhere", () => {
    const seated = person("marta", { groupId: "g", tableId: "T1" });
    const rest = many("p", 3, { groupId: "g" });

    const withRoom = propose([seated, ...rest], [table("T1", 4), table("T2", 8)]);
    expect(at(withRoom, "T1")).toEqual(["p00", "p01", "p02"]);
    expect(withRoom.apart).toEqual([]);

    const without = propose([seated, ...rest], [table("T1", 3), table("T2", 8)]);
    expect(at(without, "T2")).toEqual(["p00", "p01", "p02"]);
    expect(without.apart).toEqual([{ groupId: "g", tableIds: ["T1"] }]);
  });

  it("never divides a group that can fit at one table: left out when none has room", () => {
    const busy = [...many("a", 5, { tableId: "T1" }), ...many("b", 5, { tableId: "T2" })];
    const p = propose(
      [...busy, ...many("f", 4, { groupId: "g" })],
      [table("T1", 8), table("T2", 8)],
    );
    expect(p.tables).toEqual([]);
    expect(p.leftOut).toEqual([
      { ids: ["f00", "f01", "f02", "f03"], groupId: "g", reason: "no_room" },
    ]);
    expect(seatsMissing(p)).toBe(4);
  });

  it("divides a group larger than the largest table into even parts", () => {
    const p = propose(many("p", 12, { groupId: "g" }), [table("T1", 8), table("T2", 8)]);
    expect(sizes(p)).toEqual([6, 6]);
    expect(p.divided).toEqual([{ groupId: "g", tableIds: ["T1", "T2"] }]);
  });

  it("makes 5 + 4 of nine, not 8 + 1, even when eight share the last name", () => {
    const guests = [
      ...many("p", 8, { groupId: "g", lastName: "Prova" }),
      person("solo", { groupId: "g", lastName: "Esempio" }),
    ];
    const p = propose(guests, [table("T1", 8), table("T2", 8)]);
    expect(sizes(p)).toEqual([5, 4]);
  });

  it("keeps a last name together and children with an adult when it divides", () => {
    const guests = [
      ...many("r", 4, { groupId: "g", lastName: "Rossini" }),
      ...many("v", 4, { groupId: "g", lastName: "Verdelli" }),
      person("kid", { groupId: "g", lastName: "Altro", category: "child" }),
    ];
    const p = propose(guests, [table("T1", 6), table("T2", 6)]);
    for (const t of p.tables) {
      const names = new Set(t.people.filter((id) => id !== "kid").map((id) => id[0]));
      expect(names.size).toBe(1);
    }
    expect(sizes(p)).toEqual([5, 4]);
  });

  it("leaves a whole group out as too big when it does not fit even divided", () => {
    const p = propose(many("p", 12, { groupId: "g" }), [table("T1", 8), table("T2", 3)]);
    expect(p.tables).toEqual([]);
    expect(p.leftOut[0]!.reason).toBe("too_big");
  });

  it("does not divide a group that only a full table could hold", () => {
    const guests = [...many("x", 12, { tableId: "BIG" }), ...many("p", 10, { groupId: "g" })];
    const p = propose(guests, [table("BIG", 12), table("T1", 8), table("T2", 8)]);
    expect(p.tables).toEqual([]);
    expect(p.leftOut[0]!.reason).toBe("no_room");
    expect(p.unused.full).toEqual(["BIG"]);
  });

  it("says 'no room', not 'too big', when there is no table with a capacity", () => {
    const p = propose(many("p", 5, { groupId: "g" }), [table("T1", null)]);
    expect(p.leftOut.map((l) => l.reason)).toEqual(["no_room"]);
  });

  it("proposes only who has no table, said yes or has not answered, and can sit", () => {
    const guests = [
      person("yes"),
      person("waiting"),
      person("no"),
      person("party", { partyOnly: true }),
      person("spouse", { spouse: "A" }),
      person("gone", { deletedAt: "2026-01-01" }),
      person("seated", { tableId: "T1" }),
      person("orphan", { tableId: "DEL" }),
    ];
    const p = propose(guests, [table("T1", 8), table("DEL", 8, { deletedAt: "2026-01-01" })], {
      yes: "yes",
      no: "no",
    });
    expect(at(p, "T1")).toEqual(["orphan", "waiting", "yes"]);
    expect(p.leftOut).toEqual([]);
  });

  it("leaves out children without an adult of their group, and lets them join one at a table", () => {
    const parent = person("mamma", { groupId: "g" });
    const kid = person("figlio", { groupId: "g", category: "child" });
    const lone = person("solo", { category: "infant" });
    const declined = propose([parent, kid, lone], [table("T1", 8)], { mamma: "no" });
    expect(declined.tables).toEqual([]);
    expect(declined.leftOut.map((l) => [l.ids, l.reason])).toEqual([
      [["figlio"], "no_adult"],
      [["solo"], "no_adult"],
    ]);

    const seated = propose([{ ...parent, tableId: "T2" }, kid], [table("T1", 8), table("T2", 8)]);
    expect(at(seated, "T2")).toEqual(["figlio"]);
  });

  it("says the seat is missing, not the adult, when the parents' table takes nobody", () => {
    const kid = person("figlio", { groupId: "g", category: "child" });
    const parent = person("mamma", { groupId: "g" });
    const atFull = propose([{ ...parent, tableId: "F" }, kid], [table("F", 1), table("T1", 8)]);
    expect(atFull.leftOut.map((l) => l.reason)).toEqual(["no_room"]);
    const atSpouses = propose(
      [{ ...parent, tableId: "S", witness: true }, kid],
      [table("S", 6, { spouses: true }), table("T1", 8)],
    );
    expect(atSpouses.leftOut.map((l) => l.reason)).toEqual(["no_room"]);
  });

  it("does not leave a child with an adult who holds a seat but said no", () => {
    const parent = person("mamma", { groupId: "g", tableId: "T1" });
    const kid = person("figlio", { groupId: "g", category: "child" });
    const p = propose([parent, kid], [table("T1", 8)], { mamma: "no" });
    expect(p.tables).toEqual([]);
    expect(p.leftOut.map((l) => l.reason)).toEqual(["no_adult"]);
  });

  it("says when the adults are too few to divide a large group, and asks for no table", () => {
    const guests = [
      person("mamma", { groupId: "g" }),
      ...many("k", 9, { groupId: "g", category: "child" }),
    ];
    const p = propose(guests, [table("T1", 8), table("T2", 8)]);
    expect(p.leftOut.map((l) => l.reason)).toEqual(["few_adults"]);
    expect(seatsMissing(p)).toBe(0);
  });

  it("holds back the children whose adults are all unticked", () => {
    const guests = [
      person("mamma", { groupId: "g" }),
      person("papa", { groupId: "g" }),
      person("figlio", { groupId: "g", category: "child" }),
    ];
    const p = propose(guests, [table("T1", 8)]);
    const held = (off: string[]) => [...heldBack(p, new Set(off), guests, () => "pending")];
    expect(held(["mamma"])).toEqual([]);
    expect(held(["mamma", "papa"])).toEqual(["figlio"]);
  });

  it("leaves witnesses to the spouses' table only while the switch is on", () => {
    const witness = person("teste", { witness: true });
    const spouses = table("SPOSI", 4, { spouses: true });
    const on = propose([witness], [{ ...spouses, seatWitnesses: true }, table("T1", 8)]);
    expect(on.leftOut).toEqual([{ ids: ["teste"], groupId: null, reason: "witness" }]);
    expect(seatsMissing(on)).toBe(0);
    const off = propose([witness], [spouses, table("T1", 8)]);
    expect(at(off, "T1")).toEqual(["teste"]);
    expect(off.tables).toHaveLength(1);
  });

  it("never uses full, over capacity, unsized, deleted or the spouses' tables", () => {
    const guests = [
      ...many("f", 2, { tableId: "FULL" }),
      ...many("o", 3, { tableId: "OVER" }),
      person("nuovo"),
    ];
    const p = propose(guests, [
      table("FULL", 2),
      table("OVER", 2),
      table("NOCAP", null),
      table("SPOSI", 10, { spouses: true }),
      table("DEL", 8, { deletedAt: "2026-01-01" }),
    ]);
    expect(p.tables).toEqual([]);
    expect(p.unused).toEqual({ full: ["FULL", "OVER"], noCapacity: ["NOCAP"] });
    expect(p.leftOut).toEqual([{ ids: ["nuovo"], groupId: null, reason: "no_room" }]);
  });

  it("puts people on their own where their side sits, and at an empty table last", () => {
    const guests = [
      person("a-there", { side: "A", tableId: "T2" }),
      person("b-there", { side: "B", tableId: "T3" }),
      person("a-new", { side: "A" }),
      person("b-new", { side: "B" }),
      person("none"),
    ];
    const p = propose(guests, [table("T1", 8), table("T2", 8), table("T3", 3)]);
    expect(at(p, "T2")).toContain("a-new");
    expect(at(p, "T3")).toContain("b-new");
    expect(at(p, "T1")).toEqual([]);
  });

  it("orders the tables by name, numbers included", () => {
    const p = propose(many("p", 3, { groupId: "g" }), [
      table("x", 3, { name: "Tavolo 10" }),
      table("y", 3, { name: "Tavolo 2" }),
    ]);
    expect(p.tables[0]!.tableId).toBe("y");
  });

  it("writes only the ticked people, in seating order", () => {
    const p = propose(many("p", 3, { groupId: "g" }), [table("T1", 8)]);
    expect(proposalItems(p, new Set(["p01"]))).toEqual([
      { id: "p00", table_id: "T1" },
      { id: "p02", table_id: "T1" },
    ]);
  });
});

/** Small seeded generator (mulberry32): the same weddings at every run, no dependency. */
function random(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (max: number) => Math.floor(next() * max),
    one: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!,
    shuffle: <T>(list: readonly T[]): T[] =>
      list
        .map((v) => [next(), v] as const)
        .sort((x, y) => x[0] - y[0])
        .map(([, v]) => v),
  };
}

function wedding(seed: number, people?: number, tableCount?: number) {
  const r = random(seed);
  const tables: GuestTable[] = Array.from({ length: tableCount ?? r.int(10) }, (_, i) =>
    table(`t${i}`, r.int(8) === 0 ? null : 2 + r.int(11), {
      name: `Tavolo ${i + 1}`,
      deletedAt: r.int(12) === 0 ? "2026-01-01" : null,
    }),
  );
  if (r.int(2) === 0)
    tables.push(table("sposi", 6, { spouses: true, seatWitnesses: r.int(2) === 0 }));
  const groups = Array.from({ length: 1 + r.int(12) }, (_, i) => group(`g${i}`));
  const answers = new Map<string, ProposalPresence>();
  const guests = Array.from({ length: people ?? r.int(60) }, (_, i) => {
    const id = `p${String(i).padStart(3, "0")}`;
    answers.set(id, r.one(["yes", "yes", "pending", "no"] as const));
    return person(id, {
      lastName: r.one(["Prova", "Esempio", "Finti", null]),
      category: r.one(["adult", "adult", "adult", "child", "infant"] as const),
      side: r.one(["A", "B", "both", null] as const),
      groupId: r.int(3) === 0 ? null : r.one(groups).id,
      tableId: tables.length > 0 && r.int(4) === 0 ? r.one(tables).id : null,
      witness: r.int(15) === 0,
      partyOnly: r.int(15) === 0,
      deletedAt: r.int(20) === 0 ? "2026-01-01" : null,
    });
  });
  return { r, guests, groups, tables, presenceOf: (id: string) => answers.get(id) ?? "pending" };
}

describe("proposeSeats, on 500 generated weddings", () => {
  it("keeps every rule of AC2-AC4 and AC9", () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const w = wedding(seed);
      const p = proposeSeats(w);
      const context = `seed ${seed}`;
      const byId = new Map(w.guests.map((g) => [g.id, g]));
      const proposed = p.tables.flatMap((t) => t.people);
      const left = p.leftOut.flatMap((l) => l.ids);

      const expected = w.guests
        .filter(
          (g) =>
            !g.deletedAt &&
            !g.partyOnly &&
            !liveTableOf(g, w.tables) &&
            w.presenceOf(g.id) !== "no",
        )
        .map((g) => g.id);
      expect([...proposed, ...left].sort(), context).toEqual(expected.sort());

      const after = w.guests.map((g) => ({
        ...g,
        tableId: p.tables.find((t) => t.people.includes(g.id))?.tableId ?? g.tableId,
      }));
      for (const t of p.tables) {
        const at = w.tables.find((x) => x.id === t.tableId)!;
        expect(at.spouses ?? false, context).toBe(false);
        expect(at.deletedAt, context).toBeNull();
        expect(occupancy(at, after).seated, context).toBeLessThanOrEqual(at.capacity!);
        for (const id of t.people) {
          const g = byId.get(id)!;
          if (g.category === "adult") continue;
          expect(
            after.some(
              (a) =>
                !a.deletedAt &&
                w.presenceOf(a.id) !== "no" &&
                a.category === "adult" &&
                a.groupId === g.groupId &&
                g.groupId !== null &&
                a.tableId === t.tableId,
            ),
            context,
          ).toBe(true);
        }
      }

      const largest = Math.max(
        0,
        ...w.tables.filter((t) => !t.deletedAt && !t.spouses).map((t) => t.capacity ?? 0),
      );
      for (const { groupId, tableIds } of p.divided) {
        const members = expected.filter((id) => byId.get(id)!.groupId === groupId);
        const atSpouses = p.leftOut.filter((l) => l.reason === "witness").flatMap((l) => l.ids);
        expect(members.filter((id) => !atSpouses.includes(id)).length, context).toBeGreaterThan(
          largest,
        );
        expect(tableIds.length, context).toBeGreaterThan(1);
      }

      for (const l of p.leftOut.filter((x) => x.reason === "no_room")) {
        if (l.ids.some((id) => byId.get(id)!.category === "adult")) {
          for (const at of w.tables.filter((t) => !t.deletedAt && !t.spouses && t.capacity)) {
            expect(at.capacity! - occupancy(at, after).seated, context).toBeLessThan(l.ids.length);
          }
        }
      }

      const shuffled = proposeSeats({
        ...w,
        guests: w.r.shuffle(w.guests),
        groups: w.r.shuffle(w.groups),
        tables: w.r.shuffle(w.tables),
      });
      expect(shuffled, context).toEqual(p);
    }
  });

  it("answers 300 people and 40 tables under 100 ms", () => {
    const w = wedding(7, 300, 40);
    proposeSeats(w);
    const start = performance.now();
    proposeSeats(w);
    expect(performance.now() - start).toBeLessThan(100);
  });
});
