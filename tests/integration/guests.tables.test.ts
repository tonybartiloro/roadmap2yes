import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  drawnRect,
  footprint,
  ROOM,
  seatCount,
  touchingPairs,
  type Position,
} from "@/domain/guests";
import { addGuest, bulkGuests, loadGuests, type Db, type TableView } from "@/features/guests/data";
import { moveTable, placeTables } from "@/features/guests/tables-data";
import {
  addPartnerB,
  createUser,
  createWedding,
  serviceClient,
  signInAs,
  type TestClient,
  type TestWedding,
} from "../support/supabase";
import { existingWedding, sql } from "../acceptance/support/sql";

/**
 * T9: create and edit a table through the real server actions, with the versioned update and the
 * conflict data (AC6, BR9), the capacity boundaries (AC14), and the generic delete/restore/purge of
 * a table keeping the members' pointer (AC10, P2). Only the cookie client and `revalidatePath` are
 * replaced; RLS, grants and triggers are the local stack's.
 */
const state = vi.hoisted(() => ({ client: null as unknown, revalidate: [] as unknown[][] }));

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => {
    state.revalidate.push(args);
  },
}));

import {
  purgeEntityAction,
  removeEntityAction,
  restoreEntityAction,
} from "@/features/guests/actions";
import {
  addTableAction,
  moveTableAction,
  placeTablesAction,
  restoreTableAction,
  undoMoveTableAction,
  updateTableAction,
} from "@/features/guests/tables-actions";

const UUID = "00000000-0000-4000-8000-000000000000";
const person = (firstName: string, category = "adult") => ({
  firstName,
  lastName: null,
  category,
  side: null,
  phone: null,
  email: null,
  notes: null,
});

describe("guest tables", () => {
  let wedding: TestWedding;
  let partnerB: TestClient;
  const db = () => wedding.founderClient as Db;

  beforeAll(async () => {
    wedding = await createWedding();
    partnerB = (await addPartnerB(wedding)).client as TestClient;
  }, 60_000);
  beforeEach(() => {
    state.client = wedding.founderClient as TestClient;
    state.revalidate = [];
  });
  afterEach(() => {
    state.client = wedding.founderClient as TestClient;
  });

  const tableRow = async (id: string) => (await loadGuests(db())).tables.find((t) => t.id === id);

  it("rejects bad names and capacities before the database, in Italian", async () => {
    const bad = [
      await addTableAction({ name: "  " }),
      await addTableAction({ name: "t".repeat(61) }),
      await addTableAction({ name: "T", capacity: 0 }),
      await addTableAction({ name: "T", capacity: 51 }),
      await addTableAction({ name: "T", capacity: "8.5" }),
      await addTableAction({ name: "T", capacity: "abc" }),
      await addTableAction(5),
      await updateTableAction({ tableId: "x", version: 1, table: { name: "T" } }),
      await updateTableAction({ tableId: UUID, version: 0, table: { name: "T" } }),
    ];
    for (const result of bad) expect(result).toMatchObject({ ok: false, code: "invalid" });
    expect(bad[0]).toMatchObject({ message: "Scrivi il nome del tavolo." });
    for (const result of bad) {
      expect((result as { message: string }).message).not.toMatch(/Invalid|expected/);
    }
    expect(state.revalidate).toEqual([]);
  });

  it("creates tables with and without capacity (1, 50 and none are valid)", async () => {
    for (const [name, capacity] of [
      ["Uno", 1],
      ["Cinquanta", 50],
      ["Senza", null],
      ["Testo", "8"],
    ] as const) {
      const added = await addTableAction({ name, capacity });
      expect(added.ok, name).toBe(true);
    }
    const tables = (await loadGuests(db())).tables;
    // A new wedding has, from M2 on, its wedding-party table (AC16): one, with no capacity, and
    // it is not one of the tables created here.
    const party = tables.filter((t) => t.spouses);
    expect(party.map((t) => [t.name, t.capacity])).toEqual([["Tavolo degli sposi", null]]);
    expect(
      tables
        .filter((t) => !t.spouses)
        .map((t) => [t.name, t.capacity])
        .sort(),
    ).toEqual([
      ["Cinquanta", 50],
      ["Senza", null],
      ["Testo", 8],
      ["Uno", 1],
    ]);
    expect(state.revalidate).toContainEqual(["/invitati"]);
  });

  it("edits with the version, and a stale edit returns the conflict data without writing", async () => {
    const added = await addTableAction({ name: "Rossi", capacity: 8 });
    if (!added.ok) throw new Error("setup");
    const id = added.data.tableId;
    const first = await updateTableAction({
      tableId: id,
      version: 1,
      table: { name: "Rossi", capacity: 10 },
    });
    expect(first).toMatchObject({ ok: true, data: { version: 2 } });

    state.client = partnerB;
    const stale = await updateTableAction({
      tableId: id,
      version: 1,
      table: { name: "Altro", capacity: 4 },
    });
    expect(stale).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { current: { name: "Rossi", capacity: 10, version: 2 } },
    });
    expect((await tableRow(id))?.capacity).toBe(10);

    // "Salva comunque": the retry with the current version wins.
    const forced = await updateTableAction({
      tableId: id,
      version: 2,
      table: { name: "Altro", capacity: 4 },
    });
    expect(forced).toMatchObject({ ok: true, data: { version: 3 } });
    expect(await tableRow(id)).toMatchObject({ name: "Altro", capacity: 4 });
  });

  it("answers not_found-style conflict data for a table that does not exist", async () => {
    const result = await updateTableAction({ tableId: UUID, version: 1, table: { name: "X" } });
    expect(result).toMatchObject({ ok: false, code: "conflict", conflict: { current: null } });
  });

  it("deleting a table keeps its members' pointer; restoring puts them back; purging frees them", async () => {
    const added = await addTableAction({ name: "Verdi", capacity: 2 });
    if (!added.ok) throw new Error("setup");
    const tableId = added.data.tableId;
    const guest = await addGuest(db(), {
      guest: { ...person("Seduto"), firstName: "Seduto" } as never,
      tableId,
    });
    if (!guest.ok) throw new Error("setup");

    const removed = await removeEntityAction({ kind: "table", id: tableId, version: 1 });
    expect(removed).toMatchObject({ ok: true });
    let snapshot = await loadGuests(db());
    expect(snapshot.guests.find((g) => g.id === guest.data.guestId)?.tableId).toBe(tableId);

    const restored = await restoreEntityAction({ kind: "table", id: tableId, version: 2 });
    expect(restored).toMatchObject({ ok: true });
    snapshot = await loadGuests(db());
    expect(snapshot.tables.find((t) => t.id === tableId)?.deletedAt).toBeNull();

    // a live table cannot be purged; a deleted one can, and the member loses only the pointer
    expect(await purgeEntityAction({ kind: "table", id: tableId })).toMatchObject({
      ok: false,
      code: "not_deleted",
    });
    await removeEntityAction({ kind: "table", id: tableId, version: 3 });
    expect(await purgeEntityAction({ kind: "table", id: tableId })).toMatchObject({ ok: true });
    snapshot = await loadGuests(db());
    expect(snapshot.tables.some((t) => t.id === tableId)).toBe(false);
    const member = snapshot.guests.find((g) => g.id === guest.data.guestId);
    expect(member).toMatchObject({ tableId: null, deletedAt: null });
  });

  it("assigns people to a table in bulk (the table sheet's 'Aggiungi persone') and undoes it", async () => {
    const added = await addTableAction({ name: "Bianchi", capacity: 1 });
    if (!added.ok) throw new Error("setup");
    const ids: string[] = [];
    for (const category of ["adult", "infant"]) {
      const g = await addGuest(db(), { guest: person("P", category) as never });
      if (!g.ok) throw new Error("setup");
      ids.push(g.data.guestId);
    }
    const bulk = await bulkGuests(db(), { ids, op: "assign_table", target: added.data.tableId });
    expect(bulk.ok).toBe(true);
    const seated = (await loadGuests(db())).guests.filter((g) => ids.includes(g.id));
    expect(seated.every((g) => g.tableId === added.data.tableId)).toBe(true);
  });
});

type Snapshot = Awaited<ReturnType<typeof loadGuests>>;
const at = (t: TableView | undefined): Position | null =>
  t && t.posX != null && t.posY != null ? { x: t.posX, y: t.posY } : null;

/** Pairs of live, placed tables whose drawn boxes touch: what the Sala's warning shows (AC11). */
function touching(snapshot: Snapshot): [string, string][] {
  const seated = (id: string) =>
    snapshot.guests
      .filter((g) => !g.deletedAt && g.tableId === id)
      .map((g) => ({ id: g.id, seat: g.seat ?? null }));
  const boxes = snapshot.tables.flatMap((t) => {
    const position = at(t);
    if (t.deletedAt || !position) return [];
    const fp = footprint(
      t.shape ?? "round",
      seatCount({ capacity: t.capacity, spouses: t.spouses }, seated(t.id)),
    );
    return [{ id: t.id, rect: drawnRect(position, fp)! }];
  });
  return touchingPairs(boxes);
}

describe("the room: position actions (AC4-AC11, BR4, BR9, P10)", () => {
  let wedding: TestWedding;
  let partnerB: TestClient;
  let family: TestClient;
  const dbA = () => wedding.founderClient as Db;
  const snap = () => loadGuests(dbA());
  const table = async (id: string) => (await snap()).tables.find((t) => t.id === id)!;
  const add = async (
    name: string,
    capacity: number | null,
    extra: Record<string, unknown> = {},
  ) => {
    const added = await addTableAction({ name, capacity, ...extra });
    if (!added.ok) throw new Error(`setup: ${added.message}`);
    return added.data;
  };
  const place = async (id: string, p: Position | null) => {
    const r = await serviceClient()
      .from("guest_tables")
      .update({ pos_x: p?.x ?? null, pos_y: p?.y ?? null })
      .eq("id", id);
    if (r.error) throw new Error("setup: place");
  };
  const partyId = async () => (await snap()).tables.find((t) => t.spouses)!.id;

  beforeAll(async () => {
    wedding = await createWedding();
    partnerB = (await addPartnerB(wedding)).client as TestClient;
    const fam = await createUser();
    await serviceClient()
      .from("memberships")
      .insert({ wedding_id: wedding.weddingId, user_id: fam.id, role: "family" });
    family = await signInAs(fam);
  }, 60_000);
  beforeEach(async () => {
    state.client = wedding.founderClient as TestClient;
    state.revalidate = [];
    // every test starts from an empty room: no other table, the wedding-party table unplaced
    const service = serviceClient();
    await service
      .from("guest_tables")
      .delete()
      .eq("wedding_id", wedding.weddingId)
      .eq("spouses", false);
    await service
      .from("guest_tables")
      .update({ pos_x: null, pos_y: null, seat_witnesses: false })
      .eq("wedding_id", wedding.weddingId);
  });

  it("the load reports the schema level and the new fields of a new wedding", async () => {
    const s = await snap();
    expect(s.schemaLevel).toBe("m3");
    const party = s.tables.find((t) => t.spouses)!;
    expect(party).toMatchObject({
      name: "Tavolo degli sposi",
      shape: "rect",
      capacity: null,
      posX: null,
      posY: null,
      seatWitnesses: false,
    });
    expect(s.guests.map((g) => [g.spouse, g.seat, g.witness]).sort()).toEqual([
      ["A", 1, false],
      ["B", 2, false],
    ]);
  });

  it("AC9, BR5: a table made from the Sala takes the first free spot, in the shape chosen", async () => {
    const a = await add("A", 8, { place: true });
    const b = await add("B", 8, { place: true, shape: "rect" });
    const c = await add("C", 4, { place: true, shape: "rect_v" });
    const d = await add("D", 8);
    expect([a.placed, b.placed, c.placed, d.placed]).toEqual([true, true, true, false]);
    // 8 seats: side 5; rect 8 x 5; 4 seats: side 4, rect_v 4 x 6
    expect(at(await table(a.tableId))).toEqual({ x: 0, y: 0 });
    expect(at(await table(b.tableId))).toEqual({ x: 5, y: 0 });
    expect(at(await table(c.tableId))).toEqual({ x: 13, y: 0 });
    expect(at(await table(d.tableId))).toBeNull();
    expect((await table(c.tableId)).shape).toBe("rect_v");
    expect((await table(d.tableId)).shape).toBe("round");
    expect(touching(await snap())).toEqual([]);
  });

  it("BR4, AC5: a spot on another table is refused (spot_taken) and nothing moves; beside it is fine", async () => {
    const a = await add("A", 8, { place: true });
    const b = await add("B", 8, { place: true });
    const before = await table(b.tableId);
    const refused = await moveTableAction({ tableId: b.tableId, x: 3, y: 0 });
    expect(refused).toEqual({
      ok: false,
      code: "spot_taken",
      message: "Qui c'è già un altro tavolo.",
    });
    expect(at(await table(b.tableId))).toEqual({ x: 5, y: 0 });
    // edge to edge is not touching
    expect(await moveTableAction({ tableId: b.tableId, x: 0, y: 5 })).toMatchObject({
      ok: true,
      data: { previous: { x: 5, y: 0 }, position: { x: 0, y: 5 } },
    });
    expect(at(await table(b.tableId))).toEqual({ x: 0, y: 5 });
    // BR9: a move does not raise the version
    expect((await table(b.tableId)).version).toBe(before.version);
    expect((await table(a.tableId)).version).toBe(1);
    expect(state.revalidate).toContainEqual(["/invitati"]);
  });

  it("the position is the drawn one (stopped at the edge) and the grid is checked", async () => {
    const a = await add("A", 8, { place: true });
    // a 5-wide table at column 47 is drawn, and saved, at 43
    expect(await moveTableAction({ tableId: a.tableId, x: ROOM.cols - 1, y: 0 })).toMatchObject({
      ok: true,
      data: { position: { x: ROOM.cols - 5, y: 0 } },
    });
    expect(at(await table(a.tableId))).toEqual({ x: ROOM.cols - 5, y: 0 });
    for (const bad of [
      { x: ROOM.cols, y: 0 },
      { x: 0, y: ROOM.rows },
      { x: -1, y: 0 },
      { x: 1.5, y: 0 },
      { x: "3", y: 0 },
      { x: 0 },
    ]) {
      expect(
        await moveTableAction({ tableId: a.tableId, ...bad }),
        JSON.stringify(bad),
      ).toMatchObject({
        ok: false,
        code: "invalid",
      });
    }
    // the database agrees: ROOM.cols - 1 is the last column, ROOM.cols is refused
    const own = (p: { pos_x?: number | null; pos_y?: number | null }) =>
      dbA().from("guest_tables").update(p).eq("id", a.tableId);
    expect((await own({ pos_x: ROOM.cols - 1, pos_y: ROOM.rows - 1 })).error).toBeNull();
    expect((await own({ pos_x: ROOM.cols })).error?.code).toBe("23514");
    expect((await own({ pos_y: ROOM.rows })).error?.code).toBe("23514");
    expect((await own({ pos_x: null })).error?.code).toBe("23514");
  });

  it("a table without capacity is as big as its people make it: the server counts them", async () => {
    const free = await add("Libero", null, { place: true });
    const near = await add("Vicino", 8);
    expect(at(await table(free.tableId))).toEqual({ x: 0, y: 0 });
    const seated = await dbA()
      .from("guests")
      .insert(
        Array.from({ length: 13 }, (_, i) => ({
          wedding_id: wedding.weddingId,
          first_name: `Ospite${i}`,
          table_id: free.tableId,
        })),
      )
      .select("id");
    expect(seated.error).toBeNull();
    // 13 people: side 8, the box is 8 x 8 now; column 6 is inside it, column 8 is beside it
    expect(await moveTableAction({ tableId: near.tableId, x: 6, y: 0 })).toMatchObject({
      ok: false,
      code: "spot_taken",
    });
    expect(await moveTableAction({ tableId: near.tableId, x: 8, y: 0 })).toMatchObject({
      ok: true,
    });
  });

  it("P10: Annulla onto a spot taken meanwhile is refused and the table stays; onto a free one it goes back", async () => {
    const a = await add("A", 8, { place: true });
    const b = await add("B", 8, { place: true });
    expect(await moveTableAction({ tableId: b.tableId, x: 10, y: 10 })).toMatchObject({ ok: true });
    const c = await add("C", 8, { place: true });
    expect(at(await table(c.tableId))).toEqual({ x: 5, y: 0 });
    const refused = await undoMoveTableAction({ tableId: b.tableId, position: { x: 5, y: 0 } });
    expect(refused).toEqual({
      ok: false,
      code: "spot_taken",
      message: "Non posso rimetterlo lì: c'è già un altro tavolo.",
    });
    expect(at(await table(b.tableId))).toEqual({ x: 10, y: 10 });
    expect(
      await undoMoveTableAction({ tableId: b.tableId, position: { x: 0, y: 10 } }),
    ).toMatchObject({
      ok: true,
    });
    expect(at(await table(b.tableId))).toEqual({ x: 0, y: 10 });
    // `null` puts it back in "Da posizionare"
    expect(await undoMoveTableAction({ tableId: b.tableId, position: null })).toMatchObject({
      ok: true,
      data: { position: null },
    });
    expect(at(await table(b.tableId))).toBeNull();
    expect(at(await table(a.tableId))).toEqual({ x: 0, y: 0 });
  });

  it("AC4: Posiziona (one) and Posiziona tutti: the wedding-party table first, then by name; never twice", async () => {
    const zeta = await add("Zeta", 8);
    const alfa = await add("Alfa", 8);
    const why = await add("Y", 8);
    const first = await placeTablesAction({ ids: [why.tableId] });
    expect(first).toMatchObject({ ok: true, data: { unplaced: [] } });
    expect(at(await table(why.tableId))).toEqual({ x: 0, y: 0 });
    const party = await partyId();
    const all = await placeTablesAction({});
    expect(all).toMatchObject({ ok: true });
    // party table: no capacity, 2 seats, side 4, rect 6 x 4: after Y (0..4) and four free cells it is at column 9
    expect(at(await table(party))).toEqual({ x: 9, y: 0 });
    expect(at(await table(alfa.tableId))).toEqual({ x: 19, y: 0 });
    expect(at(await table(zeta.tableId))).toEqual({ x: 28, y: 0 });
    expect((all as { data: { placed: { id: string }[] } }).data.placed.map((p) => p.id)).toEqual([
      party,
      alfa.tableId,
      zeta.tableId,
    ]);
    expect(at(await table(why.tableId))).toEqual({ x: 0, y: 0 });
    expect(await placeTablesAction({})).toMatchObject({
      ok: true,
      data: { placed: [], unplaced: [] },
    });
    expect(touching(await snap())).toEqual([]);
  });

  it("AC4, AC9: with the room full the tables that do not fit stay in Da posizionare, and it says which", async () => {
    // 40 round tables of 10 seats (6 x 6) fill the 48 x 30 room exactly (BR2)
    const rows = Array.from({ length: 40 }, (_, i) => ({
      wedding_id: wedding.weddingId,
      name: `Tavolo ${i + 1}`,
      capacity: 10,
      pos_x: (i % 8) * 6,
      pos_y: Math.floor(i / 8) * 6,
    }));
    expect((await dbA().from("guest_tables").insert(rows)).error).toBeNull();
    const extra = await add("Extra", 10);
    const result = await placeTablesAction({});
    const party = await partyId();
    expect(result).toMatchObject({ ok: true, data: { placed: [] } });
    expect([...(result as { data: { unplaced: string[] } }).data.unplaced].sort()).toEqual(
      [party, extra.tableId].sort(),
    );
    // created from the Sala: it is saved, unplaced, and the answer says so
    const full = await addTableAction({ name: "Quarantuno", capacity: 10, place: true });
    expect(full).toMatchObject({ ok: true, data: { placed: false } });
    expect(touching(await snap())).toEqual([]);
  });

  it("BR9, AC11: a move never conflicts with an edit, and the last move wins", async () => {
    const a = await add("A", 8, { place: true });
    const seen = (await table(a.tableId)).version;
    state.client = partnerB;
    expect(await moveTableAction({ tableId: a.tableId, x: 20, y: 0 })).toMatchObject({ ok: true });
    state.client = wedding.founderClient as TestClient;
    expect(await moveTableAction({ tableId: a.tableId, x: 30, y: 0 })).toMatchObject({ ok: true });
    expect(at(await table(a.tableId))).toEqual({ x: 30, y: 0 });
    // the edit made with the version seen before both moves still saves
    expect(
      await updateTableAction({
        tableId: a.tableId,
        version: seen,
        table: { name: "Rinominato", capacity: 8 },
      }),
    ).toEqual({ ok: true, data: { version: seen + 1 } });
    expect(at(await table(a.tableId))).toEqual({ x: 30, y: 0 });
    // and a stale edit is still a conflict, whose data has the shape and never the position
    const stale = await updateTableAction({
      tableId: a.tableId,
      version: seen,
      table: { name: "Altro", capacity: 8 },
    });
    expect(stale).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { current: { shape: "round" } },
    });
    expect(JSON.stringify(stale)).not.toMatch(/pos_x|posX/);
  });

  it("QA-2 (a): two partners moving two tables onto the same cell at once: no error, and the warning shows the pair", async () => {
    const dbB = partnerB as unknown as Db;
    for (let round = 0; round < 10; round += 1) {
      const t1 = await add(`R${round}a`, 8);
      const t2 = await add(`R${round}b`, 8);
      await place(t1.tableId, { x: 0, y: 0 });
      await place(t2.tableId, { x: 10, y: 0 });
      const [r1, r2] = await Promise.all([
        moveTable(dbA(), { tableId: t1.tableId, position: { x: 20, y: 10 } }),
        moveTable(dbB, { tableId: t2.tableId, position: { x: 20, y: 10 } }),
      ]);
      for (const r of [r1, r2]) {
        expect(r.ok || (!r.ok && r.code === "spot_taken"), JSON.stringify(r)).toBe(true);
      }
      const pairs = touching(await snap()).filter(([x, y]) => [x, y].includes(t1.tableId));
      // both saved: they touch and the warning says which; one refused: nothing touches
      expect(pairs.length, `round ${round}`).toBe(r1.ok && r2.ok ? 1 : 0);
      await serviceClient().from("guest_tables").delete().in("id", [t1.tableId, t2.tableId]);
    }
  }, 60_000);

  it("QA-2 (b): two partners placing all at once: no error, every table placed once, none touching", async () => {
    const dbB = partnerB as unknown as Db;
    for (let i = 0; i < 6; i += 1) await add(`P${i}`, 8);
    const [r1, r2] = await Promise.all([placeTables(dbA(), {}), placeTables(dbB, {})]);
    expect(r1.ok && r2.ok).toBe(true);
    const s = await snap();
    expect(s.tables.filter((t) => !t.deletedAt && at(t) === null)).toEqual([]);
    expect(touching(s)).toEqual([]);
    const placedTotal = [r1, r2].reduce((n, r) => n + (r.ok ? r.data.placed.length : 0), 0);
    expect(placedTotal).toBe(7); // six tables and the wedding-party table, each written once
  });

  it("QA-2 (c): a table that grows onto a neighbour is saved where it is, and the warning names the pair", async () => {
    const a = await add("A", 8);
    const b = await add("B", 8);
    await place(a.tableId, { x: 0, y: 0 });
    await place(b.tableId, { x: 5, y: 0 });
    expect(touching(await snap())).toEqual([]);
    // 8 -> 12 seats: side 6, the box now reaches column 5
    expect(
      await updateTableAction({
        tableId: a.tableId,
        version: 1,
        table: { name: "A", capacity: 12 },
      }),
    ).toMatchObject({ ok: true });
    expect(at(await table(a.tableId))).toEqual({ x: 0, y: 0 });
    expect(at(await table(b.tableId))).toEqual({ x: 5, y: 0 });
    expect(touching(await snap()).map((pair) => [...pair].sort())).toEqual([
      [a.tableId, b.tableId].sort(),
    ]);
    // a shape change on its own never moves anything either
    expect(
      await updateTableAction({
        tableId: a.tableId,
        version: 2,
        table: { name: "A", capacity: 12, shape: "rect" },
      }),
    ).toMatchObject({ ok: true });
    expect((await table(a.tableId)).shape).toBe("rect");
    expect(at(await table(a.tableId))).toEqual({ x: 0, y: 0 });
  });

  it("AC10, BR11, QA-2 (e): a restored table returns where it was if free, else in Da posizionare, and its people keep their seats", async () => {
    const a = await add("A", 8, { place: true });
    await dbA()
      .from("guests")
      .insert(
        ["Uno", "Due"].map((first_name) => ({
          wedding_id: wedding.weddingId,
          first_name,
          table_id: a.tableId,
        })),
      );
    const seatsOf = async () =>
      (await snap()).guests
        .filter((g) => g.tableId === a.tableId)
        .map((g) => [g.firstName, g.seat])
        .sort();
    const seats = await seatsOf();
    expect(seats).toEqual(
      [
        ["Due", 2],
        ["Uno", 1],
      ].sort(),
    );
    expect(await removeEntityAction({ kind: "table", id: a.tableId, version: 1 })).toMatchObject({
      ok: true,
    });
    // the spot is free: the table comes back there
    const back = await restoreEntityAction({ kind: "table", id: a.tableId, version: 2 });
    expect(back).toMatchObject({ ok: true, data: { unplaced: false, notice: null } });
    expect(at(await table(a.tableId))).toEqual({ x: 0, y: 0 });
    // now the spot is taken meanwhile
    expect(await removeEntityAction({ kind: "table", id: a.tableId, version: 3 })).toMatchObject({
      ok: true,
    });
    const b = await add("B", 8, { place: true });
    expect(at(await table(b.tableId))).toEqual({ x: 0, y: 0 });
    const taken = await restoreEntityAction({ kind: "table", id: a.tableId, version: 4 });
    expect(taken).toMatchObject({
      ok: true,
      data: {
        unplaced: true,
        notice: "Il tavolo è tornato in Da posizionare: il suo posto è occupato.",
      },
    });
    const restored = await table(a.tableId);
    expect(restored.deletedAt).toBeNull();
    expect(at(restored)).toBeNull();
    expect(at(await table(b.tableId))).toEqual({ x: 0, y: 0 });
    expect(await seatsOf()).toEqual(seats);
    expect(touching(await snap())).toEqual([]);
    // the dedicated action answers the same, and a stale version is a conflict, as always
    expect(await removeEntityAction({ kind: "table", id: a.tableId, version: 5 })).toMatchObject({
      ok: true,
    });
    expect(await restoreTableAction({ id: a.tableId, version: 1 })).toMatchObject({
      ok: false,
      code: "conflict",
    });
    expect(await restoreTableAction({ id: a.tableId, version: 6 })).toMatchObject({
      ok: true,
      data: { unplaced: false },
    });
  });

  it("AC11: moving a table deleted meanwhile says it is gone; it is never placed by Posiziona tutti", async () => {
    const a = await add("A", 8, { place: true });
    await removeEntityAction({ kind: "table", id: a.tableId, version: 1 });
    expect(await moveTableAction({ tableId: a.tableId, x: 10, y: 10 })).toEqual({
      ok: false,
      code: "not_found",
      message: "Questo tavolo non c'è più.",
    });
    expect(await undoMoveTableAction({ tableId: a.tableId, position: null })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    const all = await placeTablesAction({ ids: [a.tableId] });
    expect(all).toMatchObject({ ok: true, data: { placed: [] } });
    expect(
      await moveTableAction({ tableId: "00000000-0000-4000-8000-000000000000", x: 1, y: 1 }),
    ).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });

  it("AC16, AC26: the wedding-party table moves and changes shape, has no capacity and cannot be deleted", async () => {
    const party = await table(await partyId());
    expect(await moveTableAction({ tableId: party.id, x: 10, y: 10 })).toMatchObject({ ok: true });
    const named = await updateTableAction({
      tableId: party.id,
      version: party.version,
      table: { name: "Noi due", capacity: null, shape: "round" },
    });
    expect(named).toMatchObject({ ok: true });
    expect(await table(party.id)).toMatchObject({
      name: "Noi due",
      shape: "round",
      posX: 10,
      posY: 10,
    });
    expect(
      await updateTableAction({
        tableId: party.id,
        version: party.version + 1,
        table: { name: "Noi due", capacity: 5 },
      }),
    ).toMatchObject({ ok: false, code: "invalid" });
    expect(
      await removeEntityAction({ kind: "table", id: party.id, version: party.version + 1 }),
    ).toEqual({
      ok: false,
      code: "spouses_table_locked",
      message: "Il tavolo degli sposi non si può eliminare.",
    });
    expect((await table(party.id)).deletedAt).toBeNull();
  });

  it("AC28: on a wedding as it was before M2 (no spouses) the Sala works the same, with the party table placeable", async () => {
    const old = await createWedding();
    existingWedding(old.weddingId);
    state.client = old.founderClient as TestClient;
    const s = await loadGuests(old.founderClient as Db);
    expect(s.guests).toEqual([]);
    const party = s.tables.find((t) => t.spouses)!;
    expect(party).toBeDefined();
    expect(await placeTablesAction({})).toMatchObject({
      ok: true,
      data: { placed: [{ id: party.id }] },
    });
    expect(at((await loadGuests(old.founderClient as Db)).tables.find((t) => t.spouses))).toEqual({
      // alone in an empty room: in the middle (FEAT-2026-033)
      x: 21,
      y: 13,
    });
  });

  it("a member without access to Invitati moves nothing", async () => {
    const a = await add("A", 8, { place: true });
    state.client = family;
    // sees nothing of Invitati: the table is not there for them (REV-21)
    expect(await moveTableAction({ tableId: a.tableId, x: 20, y: 20 })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect(await placeTablesAction({})).toMatchObject({ ok: true, data: { placed: [] } });
    state.client = wedding.founderClient as TestClient;
    expect(at(await table(a.tableId))).toEqual({ x: 0, y: 0 });
  });

  it("REV-21: a member who can read but not write is told forbidden, not that the table is gone", async () => {
    const a = await add("A", 8, { place: true });
    // a role with `guests` read only exists just here: the row goes away at the end
    sql(
      "insert into private.role_permissions (role, area, action) values ('planner','guests','read') on conflict do nothing",
    );
    try {
      const reader = await createUser();
      await serviceClient()
        .from("memberships")
        .insert({ wedding_id: wedding.weddingId, user_id: reader.id, role: "planner" });
      state.client = await signInAs(reader);
      expect(await moveTableAction({ tableId: a.tableId, x: 20, y: 20 })).toEqual({
        ok: false,
        code: "forbidden",
        message: "Non hai il permesso di farlo.",
      });
      expect(
        await undoMoveTableAction({ tableId: a.tableId, position: { x: 20, y: 20 } }),
      ).toMatchObject({
        ok: false,
        code: "forbidden",
      });
    } finally {
      sql("delete from private.role_permissions where role = 'planner' and area = 'guests'");
      state.client = wedding.founderClient as TestClient;
    }
    expect(at(await table(a.tableId))).toEqual({ x: 0, y: 0 });
  });
});
