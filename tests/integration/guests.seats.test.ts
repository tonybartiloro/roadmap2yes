import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  detectSchemaLevel,
  loadGuests,
  updateGuest,
  type Db,
  type GuestView,
} from "@/features/guests/data";
import { setSeat, setSeatWitnesses } from "@/features/guests/seats-data";
import {
  addPartnerB,
  createWedding,
  serviceClient,
  type TestClient,
  type TestWedding,
} from "../support/supabase";

/**
 * T7: seats and witnesses through the real server actions and data layer (AC17-AC26, BR9, BR11):
 * seats given in order, a free seat or a swap with `expected`, the Annulla, the first one wins
 * (AC26), a seat change that never conflicts with an edit (BR9), the wedding-party table's seats
 * (BR16, REV-13) and the witnesses switch (QA-13). Only the cookie client and `revalidatePath` are
 * replaced; RLS, grants, triggers and RPCs are the local stack's.
 */
const state = vi.hoisted(() => ({ client: null as unknown, revalidate: [] as unknown[][] }));

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => {
    state.revalidate.push(args);
  },
}));

import {
  assignGuestAction,
  bulkGuestsAction,
  removeEntityAction,
  restoreEntityAction,
  undoBulkAction,
  updateGuestAction,
} from "@/features/guests/actions";
import {
  restoreSeatsAction,
  setSeatAction,
  setSeatWitnessesAction,
  undoSeatWitnessesAction,
} from "@/features/guests/seats-actions";
import { addTableAction, updateTableAction } from "@/features/guests/tables-actions";

const UUID = "00000000-0000-4000-8000-000000000000";

describe("seats and witnesses", () => {
  let wedding: TestWedding;
  let partnerB: TestClient;
  const dbA = () => wedding.founderClient as Db;
  const asA = () => {
    state.client = wedding.founderClient as TestClient;
  };
  const asB = () => {
    state.client = partnerB;
  };
  const service = serviceClient();

  const snap = () => loadGuests(dbA());
  const person = async (id: string): Promise<GuestView> =>
    (await snap()).guests.find((g) => g.id === id)!;
  /** Seat of each person at a table, by first name. */
  const seatsAt = async (tableId: string) =>
    Object.fromEntries(
      (await snap()).guests
        .filter((g) => !g.deletedAt && g.tableId === tableId)
        .map((g) => [g.firstName, g.seat ?? null]),
    );
  const newTable = async (name: string, capacity: number | null) => {
    const added = await addTableAction({ name, capacity });
    if (!added.ok) throw new Error("setup: table");
    return added.data.tableId;
  };
  /** People inserted in this order; the database seats those with a table, in order. */
  const people = async (names: string[], tableId: string | null = null, category = "adult") => {
    const inserted = await dbA()
      .from("guests")
      .insert(
        names.map((first_name) => ({
          wedding_id: wedding.weddingId,
          first_name,
          category,
          table_id: tableId,
        })),
      )
      .select("id, first_name");
    if (inserted.error) throw new Error("setup: people");
    const byName = new Map(inserted.data.map((r) => [r.first_name, r.id]));
    return names.map((n) => byName.get(n)!);
  };
  const party = async () => (await snap()).tables.find((t) => t.spouses)!;
  const spouse = async (slot: "A" | "B") => (await snap()).guests.find((g) => g.spouse === slot)!;

  beforeAll(async () => {
    wedding = await createWedding();
    partnerB = (await addPartnerB(wedding)).client as TestClient;
  }, 60_000);
  beforeEach(async () => {
    asA();
    state.revalidate = [];
    // every test starts with only the spouses and the wedding-party table
    await service.from("guests").delete().eq("wedding_id", wedding.weddingId).is("spouse", null);
    await service
      .from("guest_tables")
      .delete()
      .eq("wedding_id", wedding.weddingId)
      .eq("spouses", false);
    await service
      .from("guest_tables")
      .update({ seat_witnesses: false })
      .eq("wedding_id", wedding.weddingId);
    // ... and the spouses on the seats they start with (a test may have swapped them)
    const spouses = (await snap()).guests.filter((g) => g.spouse);
    await service
      .from("guests")
      .update({ seat: null })
      .in(
        "id",
        spouses.map((g) => g.id),
      );
    for (const g of spouses) {
      await service
        .from("guests")
        .update({ seat: g.spouse === "A" ? 1 : 2 })
        .eq("id", g.id);
    }
  });

  it("AC21, AC24, BR10: people take the lowest free seat in order, an infant too; leaving frees the seat and nobody moves", async () => {
    const t = await newTable("T", 4);
    const [, p2] = await people(["P1", "P2"], t);
    await people(["P3"], t, "infant");
    expect(await seatsAt(t)).toEqual({ P1: 1, P2: 2, P3: 3 });
    // P2 leaves: its seat is free, the others stay
    expect(await assignGuestAction({ guestId: p2!, tableId: null })).toMatchObject({ ok: true });
    expect(await seatsAt(t)).toEqual({ P1: 1, P3: 3 });
    expect((await person(p2!)).seat).toBeNull();
    await people(["P4"], t);
    expect(await seatsAt(t)).toEqual({ P1: 1, P3: 3, P4: 2 });
    await people(["P5", "P6"], t);
    // capacity 4: the fifth person sits at the table with no seat ("Senza posto", BR7)
    expect(await seatsAt(t)).toEqual({ P1: 1, P3: 3, P4: 2, P5: 4, P6: null });
  });

  it("AC22, AC23, BR9: a free seat, a swap, and Annulla for each; a seat change leaves the version alone", async () => {
    const t = await newTable("T", 6);
    const [a, b, c] = await people(["A", "B", "C"], t);
    const before = await person(a!);
    const moved = await setSeatAction({ guestId: a, tableId: t, seat: 5 });
    expect(moved).toMatchObject({
      ok: true,
      data: { swapped: false, previous: [{ id: a, table_id: t, seat: 1 }] },
    });
    expect(await seatsAt(t)).toEqual({ A: 5, B: 2, C: 3 });
    expect((await person(a!)).version).toBe(before.version);
    expect(state.revalidate).toContainEqual(["/invitati"]);

    const swapped = await setSeatAction({ guestId: b, tableId: t, seat: 3, expected: c });
    expect(swapped).toMatchObject({ ok: true, data: { swapped: true } });
    expect(await seatsAt(t)).toEqual({ A: 5, B: 3, C: 2 });
    const previous = (swapped as { data: { previous: unknown[] } }).data.previous;
    expect(previous).toHaveLength(2);
    expect(await restoreSeatsAction({ previous })).toMatchObject({
      ok: true,
      data: { restored: 2 },
    });
    expect(await seatsAt(t)).toEqual({ A: 5, B: 2, C: 3 });
    // Annulla of the first move: the seat 1 is free, A goes back
    expect(
      await restoreSeatsAction({
        previous: (moved as { data: { previous: unknown[] } }).data.previous,
      }),
    ).toMatchObject({ ok: true });
    expect(await seatsAt(t)).toEqual({ A: 1, B: 2, C: 3 });
  });

  it("BR11: an Annulla onto a seat taken meanwhile gives the first free one, never an error or two on a seat", async () => {
    const t = await newTable("T", 6);
    const [a] = await people(["A", "B", "C"], t);
    const moved = await setSeatAction({ guestId: a, tableId: t, seat: 5 });
    await people(["D"], t); // takes the lowest free seat: the 1 A left
    expect((await seatsAt(t))["D"]).toBe(1);
    const undone = await restoreSeatsAction({
      previous: (moved as { data: { previous: unknown[] } }).data.previous,
    });
    expect(undone).toMatchObject({ ok: true });
    const seats = await seatsAt(t);
    expect(seats["D"]).toBe(1);
    expect(seats["A"]).toBe(4); // 1, 2, 3 are taken, 4 is the first free
    expect(new Set(Object.values(seats)).size).toBe(4);
  });

  it("AC26: two partners on the same seat, from what each saw: the first wins, the other reads which seat was taken", async () => {
    const t = await newTable("T", 6);
    const [x, y] = await people(["X", "Y"]);
    asB();
    expect(await setSeatAction({ guestId: x, tableId: t, seat: 4, expected: null })).toMatchObject({
      ok: true,
    });
    asA();
    const late = await setSeatAction({ guestId: y, tableId: t, seat: 4, expected: null });
    expect(late).toEqual({
      ok: false,
      code: "seat_taken",
      message: "Il posto 4 è appena stato occupato.",
    });
    expect(await seatsAt(t)).toEqual({ X: 4 });
    // a swap offered on who sat there before: the occupant is another now, so it is refused
    const [z] = await people(["Z"], t);
    expect(await setSeatAction({ guestId: y, tableId: t, seat: 4, expected: z })).toMatchObject({
      ok: false,
      code: "seat_taken",
    });
    expect((await person(y!)).tableId).toBeNull();
  });

  it("AC26: at the same instant, exactly one of two partners gets the seat, the other seat_taken, never a generic error", async () => {
    const t = await newTable("T", 8);
    const dbB = partnerB as unknown as Db;
    for (let round = 0; round < 12; round += 1) {
      const [x, y] = await people([`X${round}`, `Y${round}`]);
      const [r1, r2] = await Promise.all([
        setSeat(dbA(), { guestId: x!, tableId: t, seat: 6, expected: null }),
        setSeat(dbB, { guestId: y!, tableId: t, seat: 6, expected: null }),
      ]);
      const codes = [r1, r2].map((r) => (r.ok ? "ok" : r.code)).sort();
      expect(codes, `round ${round}`).toEqual(["ok", "seat_taken"]);
      const at6 = (await snap()).guests.filter((g) => g.tableId === t && g.seat === 6);
      expect(at6).toHaveLength(1);
      await service.from("guests").delete().in("id", [x!, y!]);
    }
  }, 60_000);

  it("seat errors have their own messages: capacity, deleted table, unknown person, bad number", async () => {
    const t = await newTable("T", 4);
    const [a] = await people(["A"], t);
    expect(await setSeatAction({ guestId: a, tableId: t, seat: 5 })).toEqual({
      ok: false,
      code: "seat_out_of_range",
      message: "Quel posto non c'è più: la capienza è cambiata.",
    });
    for (const seat of [0, 1000, 1.5, "2", null]) {
      expect(await setSeatAction({ guestId: a, tableId: t, seat }), String(seat)).toMatchObject({
        ok: false,
        code: "invalid",
      });
    }
    expect(await setSeatAction({ guestId: UUID, tableId: t, seat: 2 })).toMatchObject({
      ok: false,
      code: "invalid_target",
    });
    const gone = await newTable("Gone", 4);
    await removeEntityAction({ kind: "table", id: gone, version: 1 });
    expect(await setSeatAction({ guestId: a, tableId: gone, seat: 1 })).toEqual({
      ok: false,
      code: "table_deleted",
      message: "Questo tavolo è stato eliminato: scegline un altro.",
    });
    expect(
      await restoreSeatsAction({ previous: [{ id: a, table_id: t, seat: 1000 }] }),
    ).toMatchObject({
      ok: false,
      code: "invalid",
    });
    // the capacity changed under the screen: a seat that was valid is now out of range (AC25)
    const [b] = await people(["B"], t);
    expect(
      await updateTableAction({ tableId: t, version: 1, table: { name: "T", capacity: 2 } }),
    ).toMatchObject({
      ok: true,
    });
    expect(await setSeatAction({ guestId: b, tableId: t, seat: 4 })).toMatchObject({
      ok: false,
      code: "seat_out_of_range",
    });
  });

  it("AC25: lowering the capacity leaves the people at the table without a seat, nobody moves and no version changes", async () => {
    const t = await newTable("T", 5);
    const ids = await people(["P1", "P2", "P3", "P4", "P5"], t);
    const versions = await Promise.all(ids.map(async (id) => (await person(id!)).version));
    expect(
      await updateTableAction({ tableId: t, version: 1, table: { name: "T", capacity: 3 } }),
    ).toMatchObject({
      ok: true,
    });
    expect(await seatsAt(t)).toEqual({ P1: 1, P2: 2, P3: 3, P4: null, P5: null });
    expect(await Promise.all(ids.map(async (id) => (await person(id!)).version))).toEqual(versions);
    // raising it: new seats are free, nobody is moved
    expect(
      await updateTableAction({ tableId: t, version: 2, table: { name: "T", capacity: 6 } }),
    ).toMatchObject({
      ok: true,
    });
    expect(await seatsAt(t)).toEqual({ P1: 1, P2: 2, P3: 3, P4: null, P5: null });
    await people(["P6"], t);
    expect((await seatsAt(t))["P6"]).toBe(4);
  });

  it("BR9, AC26: a seat change does not open the conflict of someone editing that person, a real edit does", async () => {
    const t = await newTable("T", 6);
    const [a] = await people(["Anna"], t);
    const seen = await person(a!); // the screen of the partner who edits
    asB();
    expect(await setSeatAction({ guestId: a, tableId: t, seat: 4 })).toMatchObject({ ok: true });
    asA();
    expect(
      await updateGuestAction({
        guestId: a,
        version: seen.version,
        guest: { firstName: "Anna Maria" },
      }),
    ).toEqual({ ok: true, data: { version: seen.version + 1 } });
    const after = await person(a!);
    expect(after).toMatchObject({ firstName: "Anna Maria", seat: 4 });
    // now the same stale version is a conflict, and its data never carries the seat
    asB();
    const stale = await updateGuestAction({
      guestId: a,
      version: seen.version,
      guest: { firstName: "Altro" },
    });
    expect(stale).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { current: { firstName: "Anna Maria" } },
    });
    expect(JSON.stringify(stale)).not.toMatch(/seat/);
  });

  it("AC21, BR11: a bulk assign seats in the order of the selection; the undo and a delete/undo give seats back as they were or the first free", async () => {
    const t = await newTable("T", null);
    const [p1, p2, p3, p4] = await people(["P1", "P2", "P3", "P4"]);
    const done = await bulkGuestsAction({ ids: [p3, p1, p4, p2], op: "assign_table", target: t });
    expect(done).toMatchObject({ ok: true, data: { changed: 4, skipped: 0 } });
    expect(await seatsAt(t)).toEqual({ P3: 1, P1: 2, P4: 3, P2: 4 });
    const previous = (done as { data: { previous: { seat?: number | null }[] } }).data.previous;
    expect(previous.every((e) => e.seat === null || e.seat === undefined)).toBe(true);
    expect(await undoBulkAction({ previous })).toMatchObject({ ok: true, data: { restored: 4 } });
    expect(await seatsAt(t)).toEqual({});

    // seated people deleted in bulk: the previous carries the seat, and the Annulla gives it back
    await bulkGuestsAction({ ids: [p1, p2, p3, p4], op: "assign_table", target: t });
    const removed = await bulkGuestsAction({ ids: [p1], op: "delete" });
    expect(removed).toMatchObject({ ok: true, data: { changed: 1 } });
    expect((removed as { data: { previous: { seat: number }[] } }).data.previous[0]!.seat).toBe(1);
    await people(["Q"], t); // the lowest free seat is the 1 now
    expect((await seatsAt(t))["Q"]).toBe(1);
    const restored = await bulkGuestsAction({ ids: [p1], op: "restore" });
    expect(restored).toMatchObject({ ok: true, data: { changed: 1 } });
    // a person restored one by one: the seat 1 is taken, the first free is 5
    const seats = await seatsAt(t);
    expect(seats["P1"]).toBe(5);
    expect(new Set(Object.values(seats)).size).toBe(5);
    // and the single restore keeps the seat when it is free
    expect(
      await removeEntityAction({ kind: "guest", id: p4!, version: (await person(p4!)).version }),
    ).toMatchObject({ ok: true });
    expect(
      await restoreEntityAction({ kind: "guest", id: p4!, version: (await person(p4!)).version }),
    ).toMatchObject({ ok: true });
    expect((await seatsAt(t))["P4"]).toBe(4);
  });

  it("REV-13, BR16: the wedding-party table's seats: a spouse's seat is not a swap from outside, a free one is open to anyone", async () => {
    const t = await newTable("T", 6);
    const p = await party();
    const [outsider] = await people(["Fuori"], t);
    const [loose] = await people(["Sciolto"]);
    const a = await spouse("A");
    const b = await spouse("B");
    expect([a.seat, b.seat, a.tableId, b.tableId]).toEqual([1, 2, p.id, p.id]);
    // from another table: asking for the spouse's seat is refused with its own code and the text
    expect(
      await setSeatAction({ guestId: outsider, tableId: p.id, seat: 1, expected: a.id }),
    ).toEqual({
      ok: false,
      code: "seat_spouse",
      message: "Gli sposi siedono sempre al loro tavolo.",
    });
    // from no table: nothing to swap with; without saying who sits there: taken
    expect(
      await setSeatAction({ guestId: loose, tableId: p.id, seat: 2, expected: b.id }),
    ).toMatchObject({
      ok: false,
      code: "seat_taken",
    });
    expect(await setSeatAction({ guestId: loose, tableId: p.id, seat: 1 })).toMatchObject({
      ok: false,
      code: "seat_taken",
    });
    // nothing moved
    expect(await person(a.id)).toMatchObject({ tableId: p.id, seat: 1 });
    expect(await person(outsider!)).toMatchObject({ tableId: t });
    // a free seat is anyone's: by hand, and automatically the 3 is the first for a non-spouse
    expect(await setSeatAction({ guestId: loose, tableId: p.id, seat: 7 })).toMatchObject({
      ok: true,
    });
    const [auto] = await people(["Auto"], p.id);
    expect((await person(auto!)).seat).toBe(3);
    // a spouse changes seat at their own table (a free one, then a swap between the two) ...
    expect(await setSeatAction({ guestId: a.id, tableId: p.id, seat: 5 })).toMatchObject({
      ok: true,
    });
    expect(
      await setSeatAction({ guestId: b.id, tableId: p.id, seat: 5, expected: a.id }),
    ).toMatchObject({
      ok: true,
      data: { swapped: true },
    });
    expect([(await person(a.id)).seat, (await person(b.id)).seat]).toEqual([2, 5]);
    // ... but never to another table, and a person at the party table can swap with a spouse there
    expect(await setSeatAction({ guestId: a.id, tableId: t, seat: 4 })).toMatchObject({
      ok: false,
      code: "spouse_locked",
      message: "Gli sposi non si possono eliminare, spostare o cambiare di tavolo.",
    });
    expect(
      await setSeatAction({ guestId: auto, tableId: p.id, seat: 2, expected: a.id }),
    ).toMatchObject({
      ok: true,
      data: { swapped: true },
    });
  });

  it("AC17, AC26: a spouse cannot be deleted, moved to another table or made a witness, and says why", async () => {
    const t = await newTable("T", 6);
    const a = await spouse("A");
    expect(await removeEntityAction({ kind: "guest", id: a.id, version: a.version })).toEqual({
      ok: false,
      code: "spouse_locked",
      message: "Gli sposi non si possono eliminare, spostare o cambiare di tavolo.",
    });
    expect(await assignGuestAction({ guestId: a.id, tableId: t })).toMatchObject({
      ok: false,
      code: "spouse_locked",
    });
    expect(
      await updateGuestAction({
        guestId: a.id,
        version: a.version,
        guest: { firstName: a.firstName },
        witness: true,
      }),
    ).toMatchObject({ ok: false, code: "spouse_locked" }); // the guard says it before the check does
    expect(await person(a.id)).toMatchObject({
      witness: false,
      tableId: (await party()).id,
      deletedAt: null,
    });
    expect(
      await updateTableAction({
        tableId: (await party()).id,
        version: (await party()).version,
        table: { name: "Noi", capacity: null },
      }),
    ).toMatchObject({ ok: true });
  });

  it("AC18, AC19, QA-13: witnesses: marked with the switch off, moved or left when it goes on, seated when marked later, back with Annulla", async () => {
    const t = await newTable("T", 6);
    const p = await party();
    const [w1, w2, w3, w4] = await people(["W1", "W2", "W3", "W4"]);
    await dbA().from("guests").update({ table_id: t }).eq("id", w3!);
    const mark = async (id: string, witness: boolean) => {
      const g = await person(id);
      return updateGuestAction({
        guestId: id,
        version: g.version,
        guest: { firstName: g.firstName },
        witness,
      });
    };
    // switch off: the mark is only a mark, nobody sits anywhere (AC18)
    for (const id of [w1!, w2!, w3!]) expect(await mark(id, true)).toMatchObject({ ok: true });
    expect(await person(w3!)).toMatchObject({ witness: true, tableId: t });
    expect(await person(w1!)).toMatchObject({ witness: true, tableId: null });

    // switch on, "Sposta" W1 and W2, "Lascia" W3 (AC19)
    const on = await setSeatWitnessesAction({ tableId: p.id, on: true, move: [w1, w2] });
    expect(on).toMatchObject({ ok: true, data: { changed: 2, previousOn: false } });
    expect(await seatsAt(p.id)).toMatchObject({ "Partner 1": 1, "Partner 2": 2 });
    const atParty = await seatsAt(p.id);
    expect([atParty["W1"], atParty["W2"]].sort()).toEqual([3, 4]); // the automatic seats start from 3
    expect(await person(w3!)).toMatchObject({ tableId: t });
    expect((await party()).seatWitnesses).toBe(true);
    // a person marked witness later sits there, in the same versioned write
    const w4v = await person(w4!);
    expect(await mark(w4!, true)).toEqual({ ok: true, data: { version: w4v.version + 1 } });
    expect(await person(w4!)).toMatchObject({ witness: true, tableId: p.id, seat: 5 });
    // no longer a witness: stays where they are
    expect(await mark(w4!, false)).toMatchObject({ ok: true });
    expect(await person(w4!)).toMatchObject({ witness: false, tableId: p.id, seat: 5 });

    // switch off: the witnesses seated there are left without a table; W4 is no witness, stays
    const beforeOff = await seatsAt(p.id);
    const off = await setSeatWitnessesAction({ tableId: p.id, on: false });
    expect(off).toMatchObject({ ok: true, data: { changed: 2, previousOn: true } });
    expect(await person(w1!)).toMatchObject({ tableId: null, seat: null });
    expect(await person(w4!)).toMatchObject({ tableId: p.id, seat: 5 });
    expect((await party()).seatWitnesses).toBe(false);
    // Annulla: the switch and both witnesses back at their seats
    const data = (off as { data: { previous: unknown[]; previousOn: boolean } }).data;
    expect(
      await undoSeatWitnessesAction({
        tableId: p.id,
        previousOn: data.previousOn,
        previous: data.previous,
      }),
    ).toMatchObject({ ok: true, data: { restored: 2 } });
    expect((await party()).seatWitnesses).toBe(true);
    expect(await seatsAt(p.id)).toEqual(beforeOff);

    // Annulla after another change: someone took a seat meanwhile; nobody ends on a seat twice
    const off2 = await setSeatWitnessesAction({ tableId: p.id, on: false });
    const [z] = await people(["Z"], p.id);
    const data2 = (off2 as { data: { previous: unknown[]; previousOn: boolean } }).data;
    expect(
      await undoSeatWitnessesAction({
        tableId: p.id,
        previousOn: data2.previousOn,
        previous: data2.previous,
      }),
    ).toMatchObject({ ok: true });
    const seats = Object.values(await seatsAt(p.id)) as number[];
    expect(new Set(seats).size).toBe(seats.length);
    expect((await person(z!)).tableId).toBe(p.id);
    expect((await person(w1!)).tableId).toBe(p.id);
    expect((await person(w2!)).tableId).toBe(p.id);
  });

  it("QA-13: a deleted witness is not moved; the switch only exists on the wedding-party table; zero witnesses is fine", async () => {
    const t = await newTable("T", 6);
    const p = await party();
    expect(await setSeatWitnessesAction({ tableId: p.id, on: true })).toMatchObject({
      ok: true,
      data: { changed: 0, previous: [] },
    });
    const [w] = await people(["W"]);
    const g = await person(w!);
    await updateGuestAction({
      guestId: w,
      version: g.version,
      guest: { firstName: "W" },
      witness: true,
    });
    // seated at the party table by the switch being on, then deleted: off does not touch a deleted person
    expect((await person(w!)).tableId).toBe(p.id);
    expect(
      await removeEntityAction({ kind: "guest", id: w!, version: (await person(w!)).version }),
    ).toMatchObject({ ok: true });
    expect(await setSeatWitnessesAction({ tableId: p.id, on: false })).toMatchObject({
      ok: true,
      data: { changed: 0 },
    });
    expect((await person(w!)).tableId).toBe(p.id); // the deleted keep their pointer (P2)
    expect(await setSeatWitnessesAction({ tableId: t, on: true })).toEqual({
      ok: false,
      code: "not_spouses_table",
      message: "I testimoni si fanno sedere solo al tavolo degli sposi.",
    });
    expect(await setSeatWitnessesAction({ tableId: UUID, on: true })).toMatchObject({
      ok: false,
      code: "invalid_target",
    });
    expect(await setSeatWitnessesAction({ tableId: p.id, on: "yes" })).toMatchObject({
      ok: false,
      code: "invalid",
    });
    // the conflict dialog knows the field
    const conflict = await updateGuestAction({ guestId: w, version: 1, guest: { firstName: "W" } });
    expect(conflict).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { current: { witness: true } },
    });
  });

  it("REV-20: someone who is already a witness, left at another table, is not moved by an edit that sends witness: true", async () => {
    const t = await newTable("T", 6);
    const p = await party();
    const [w] = await people(["W"], t);
    const mark = async (witness: boolean) => {
      const g = await person(w!);
      return updateGuestAction({
        guestId: w,
        version: g.version,
        guest: { firstName: "W", notes: `n${g.version}` },
        witness,
      });
    };
    expect(await mark(true)).toMatchObject({ ok: true }); // switch off: only a mark
    expect(await setSeatWitnessesAction({ tableId: p.id, on: true, move: [] })).toMatchObject({
      ok: true,
    });
    // "Lascia dove sono": W stays at T; editing the notes with the box still ticked changes nothing else
    expect(await mark(true)).toMatchObject({ ok: true });
    expect(await person(w!)).toMatchObject({ witness: true, tableId: t });
    // un-ticked and ticked again is a real false -> true change: now it sits at the party table
    expect(await mark(false)).toMatchObject({ ok: true });
    expect(await mark(true)).toMatchObject({ ok: true });
    expect(await person(w!)).toMatchObject({ tableId: p.id });
  });

  it("P7, QA-3: the same data read as an older database: m1 has seats and positions, r03 nothing new, and the witness is refused", async () => {
    const t = await newTable("T", 6);
    await people(["A", "B"], t);
    const p = await party();
    /** The real client, but a select naming one of `missing` fails with 42703 as PostgREST does. */
    const behind = (missing: string[]): Db =>
      new Proxy(dbA(), {
        get(target, prop, receiver) {
          if (prop !== "from") return Reflect.get(target, prop, receiver);
          return (table: string) => {
            const query = target.from(table as "guests");
            return new Proxy(query, {
              get(q, name, r) {
                if (name !== "select") return Reflect.get(q, name, r);
                return (columns: string, ...rest: unknown[]) =>
                  columns.split(",").some((c) => missing.includes(c.trim()))
                    ? failing()
                    : (q.select as (...a: unknown[]) => unknown)(columns, ...rest);
              },
            });
          };
        },
      }) as Db;
    const failing = (): unknown => {
      const proxy: unknown = new Proxy(function () {}, {
        get: (_t, name) =>
          name === "then"
            ? (resolve: (v: unknown) => unknown) =>
                resolve({ data: null, error: { code: "42703", message: "column does not exist" } })
            : () => proxy,
      });
      return proxy;
    };
    const m1 = behind(["witness", "spouse", "spouses", "seat_witnesses"]);
    const r03 = behind([
      "witness",
      "spouse",
      "spouses",
      "seat_witnesses",
      "seat",
      "shape",
      "pos_x",
      "pos_y",
    ]);

    const atM1 = await loadGuests(m1);
    expect(atM1.schemaLevel).toBe("m1");
    expect(atM1.guests.find((g) => g.firstName === "A")).toMatchObject({ seat: 1, tableId: t });
    expect(atM1.guests.every((g) => !("spouse" in g) && !("witness" in g))).toBe(true);
    expect(atM1.tables.find((x) => x.id === t)).toMatchObject({ shape: "round", posX: null });
    expect(atM1.tables.every((x) => !("spouses" in x))).toBe(true);
    expect(atM1.guests).toHaveLength((await snap()).guests.length);

    const atR03 = await loadGuests(r03);
    expect(atR03.schemaLevel).toBe("r03");
    expect(atR03.guests.every((g) => !("seat" in g) && !("spouse" in g))).toBe(true);
    expect(atR03.tables.every((x) => !("shape" in x) && !("posX" in x))).toBe(true);
    expect(atR03.tables.map((x) => x.id).sort()).toEqual(
      (await snap()).tables.map((x) => x.id).sort(),
    );

    expect(await detectSchemaLevel(dbA())).toBe("m3");
    expect(await detectSchemaLevel(m1)).toBe("m1");
    expect(await detectSchemaLevel(r03)).toBe("r03");

    // on an older database a witness is refused before anything is sent (the write would fail)
    const g = (await snap()).guests.find((x) => x.firstName === "A")!;
    for (const [level, db] of [
      ["m1", m1],
      ["r03", r03],
    ] as const) {
      const refused = await updateGuest(db, "u", {
        guestId: g.id,
        version: g.version,
        guest: {
          firstName: "A",
          lastName: null,
          category: "adult",
          side: null,
          phone: null,
          email: null,
          notes: null,
        },
        witness: true,
        schemaLevel: level,
      });
      expect(refused, level).toMatchObject({ ok: false, code: "not_ready" });
    }
    expect((await person(g.id)).witness).toBe(false);
    expect((await party()).id).toBe(p.id);
  });

  it("QA-13: the switch turned off while a second partner seats a new witness: invariants hold, nothing generic", async () => {
    const p = await party();
    const dbB = partnerB as unknown as Db;
    for (let round = 0; round < 8; round += 1) {
      await setSeatWitnesses(dbA(), { tableId: p.id, on: true });
      const [w] = await people([`Wit${round}`]);
      const g = await person(w!);
      const [r1, r2] = await Promise.all([
        setSeatWitnesses(dbA(), { tableId: p.id, on: false }),
        updateGuest(dbB, "u", {
          guestId: w!,
          version: g.version,
          guest: {
            firstName: g.firstName,
            lastName: null,
            category: "adult",
            side: null,
            phone: null,
            email: null,
            notes: null,
          },
          witness: true,
          schemaLevel: "m2",
        }),
      ]);
      // invariants, not winners: both succeed (a person marked is a witness whichever came first)
      expect(r1.ok, `round ${round}: ${JSON.stringify(r1)}`).toBe(true);
      expect(r2.ok, `round ${round}: ${JSON.stringify(r2)}`).toBe(true);
      const seated = (await snap()).guests.filter((x) => !x.deletedAt && x.tableId === p.id);
      const seats = seated.map((x) => x.seat).filter((s) => s !== null);
      expect(new Set(seats).size, `round ${round}`).toBe(seats.length);
      expect((await person(w!)).witness).toBe(true);
    }
  }, 60_000);
});
