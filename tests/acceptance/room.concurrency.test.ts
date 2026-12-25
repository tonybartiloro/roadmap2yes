import { beforeAll, describe, expect, it } from "vitest";
import { moveTable, placeTables, restoreTable, updateTable } from "@/features/guests/tables-data";
import { asDb, invariants, makeTable, touching, world, type World } from "./support/seating";

/**
 * QA T12 (FEAT-2026-010, QA-2, BR4, BR9, P10): the position of the tables under real parallel calls of
 * two signed-in partners through the same data functions the server actions use, 50 rounds each.
 * There is no guard in the database, so what is proven is: no error but the app's own `spot_taken`,
 * the writes land in the grid, positions never raise `version` (BR9), and whenever two tables end up
 * touching it is because BOTH saved (the AC11 warning then names the pair): never a silent overlap
 * produced by one writer alone.
 */

const ROUNDS = 50;
let w: World;
beforeAll(async () => {
  w = await world();
  // the wedding-party table is not part of these races: out of the way, unplaced
}, 60_000);

const place = (id: string, x: number | null, y: number | null) =>
  w.db.from("guest_tables").update({ pos_x: x, pos_y: y }).eq("id", id);
const remove = (...ids: string[]) => w.db.from("guest_tables").delete().in("id", ids);
const okOrTaken = (r: { ok: boolean; code?: string }) => r.ok || r.code === "spot_taken";

describe("the room under parallel position writes (QA-2, BR4, BR9)", () => {
  it("QA-2 (a): two partners moving two tables onto the same cell at once: no error; they touch only if both saved", async () => {
    for (let i = 0; i < ROUNDS; i += 1) {
      const t1 = await makeTable(w, `A${i}a`, 8);
      const t2 = await makeTable(w, `A${i}b`, 8);
      await place(t1, 0, 0);
      await place(t2, 10, 0);
      const [r1, r2] = await Promise.all([
        moveTable(asDb(w.a), { tableId: t1, position: { x: 20, y: 10 } }),
        moveTable(asDb(w.b), { tableId: t2, position: { x: 20, y: 10 } }),
      ]);
      expect(okOrTaken(r1) && okOrTaken(r2), JSON.stringify([r1, r2])).toBe(true);
      const mine = (await touching(w)).filter((p) => p.includes(t1) && p.includes(t2));
      expect(mine.length, `round ${i}`).toBe(r1.ok && r2.ok ? 1 : 0);
      await invariants(w, `move, round ${i}`);
      await remove(t1, t2);
    }
  }, 180_000);

  it("BR9: a position write never raises the version, so a rename with the old version still passes", async () => {
    for (let i = 0; i < ROUNDS; i += 1) {
      const t = await makeTable(w, `V${i}`, 8);
      const seen = (await w.db.from("guest_tables").select("version").eq("id", t).single()).data!
        .version;
      const [moved, renamed] = await Promise.all([
        moveTable(asDb(w.a), { tableId: t, position: { x: 3 + (i % 10), y: 4 } }),
        updateTable(asDb(w.b), w.wedding.founder.id, {
          tableId: t,
          version: seen,
          table: { name: `V${i} bis`, capacity: 8 },
        }),
      ]);
      expect(moved.ok, JSON.stringify(moved)).toBe(true);
      expect(renamed.ok, JSON.stringify(renamed)).toBe(true);
      const after = (await w.db.from("guest_tables").select("version,pos_x").eq("id", t).single())
        .data!;
      expect(after.version).toBe(seen + 1); // the rename only
      expect(after.pos_x).not.toBeNull();
      await remove(t);
    }
  }, 180_000);

  it("QA-2 (b): two partners placing everything at once: no error, each table written once, none touching", async () => {
    for (let i = 0; i < ROUNDS; i += 1) {
      const ids: string[] = [];
      for (let n = 0; n < 5; n += 1) ids.push(await makeTable(w, `P${i}-${n}`, 6 + n));
      await w.db
        .from("guest_tables")
        .update({ pos_x: null, pos_y: null })
        .eq("wedding_id", w.wedding.weddingId);
      const [r1, r2] = await Promise.all([placeTables(asDb(w.a), {}), placeTables(asDb(w.b), {})]);
      expect(r1.ok && r2.ok, JSON.stringify([r1, r2])).toBe(true);
      // "written only while still unplaced": the two never both write the same table
      const written = [r1, r2].flatMap((r) => (r.ok ? r.data.placed.map((p) => p.id) : []));
      expect(new Set(written).size, `round ${i}`).toBe(written.length);
      const s = await w.db
        .from("guest_tables")
        .select("id,pos_x")
        .eq("wedding_id", w.wedding.weddingId)
        .is("deleted_at", null);
      expect(s.data!.filter((t) => t.pos_x === null)).toEqual([]);
      await invariants(w, `place all, round ${i}`);
      expect(await touching(w), `place all, round ${i}`).toEqual([]);
      await remove(...ids);
    }
  }, 240_000);

  it("QA-2 (c): a table that grows while its neighbour is moved next to it: saved as asked, the warning names the pair", async () => {
    for (let i = 0; i < ROUNDS; i += 1) {
      const a = await makeTable(w, `G${i}a`, 8);
      const b = await makeTable(w, `G${i}b`, 8);
      await place(a, 0, 0);
      await place(b, 10, 0);
      const version = (await w.db.from("guest_tables").select("version").eq("id", a).single()).data!
        .version;
      const [grew, moved] = await Promise.all([
        updateTable(asDb(w.a), w.wedding.founder.id, {
          tableId: a,
          version,
          table: { name: `G${i}a`, capacity: 20 },
        }),
        moveTable(asDb(w.b), { tableId: b, position: { x: 6, y: 0 } }),
      ]);
      expect(grew.ok, JSON.stringify(grew)).toBe(true);
      expect(okOrTaken(moved), JSON.stringify(moved)).toBe(true);
      // 20 seats = side 8: the box reaches column 7, so b (side 5) touches it iff it sits at column < 8.
      // Who wins is not asserted, only the rule: the pair is reported exactly when the boxes touch
      // only the pair under test: the wedding-party table, placed by an earlier test, may sit anywhere
      const pairs = (await touching(w)).filter((p) => p.includes(a) && p.includes(b));
      const bx = (await w.db.from("guest_tables").select("pos_x").eq("id", b).single()).data!.pos_x!;
      expect(pairs.length, `round ${i}, b at ${bx} ${JSON.stringify([grew, moved, pairs, a, b])}`).toBe(bx < 8 ? 1 : 0);
      await remove(a, b);
    }
  }, 180_000);

  it("QA-2 (d): an Annulla toward a cell another table took meanwhile is `spot_taken` or both saved and reported: never silent", async () => {
    for (let i = 0; i < ROUNDS; i += 1) {
      const a = await makeTable(w, `U${i}a`, 8);
      const b = await makeTable(w, `U${i}b`, 8);
      await place(a, 5, 5);
      await place(b, 20, 20);
      const first = await moveTable(asDb(w.a), { tableId: a, position: { x: 30, y: 5 } });
      expect(first.ok).toBe(true);
      // partner B drops b on a's old cell while partner A presses Annulla
      const [taken, undo] = await Promise.all([
        moveTable(asDb(w.b), { tableId: b, position: { x: 5, y: 5 } }),
        moveTable(asDb(w.a), { tableId: a, position: { x: 5, y: 5 }, undo: true }),
      ]);
      expect(okOrTaken(taken) && okOrTaken(undo), JSON.stringify([taken, undo])).toBe(true);
      const pair = (await touching(w)).filter((p) => p.includes(a) && p.includes(b));
      expect(pair.length, `round ${i}`).toBe(taken.ok && undo.ok ? 1 : 0);
      await remove(a, b);
    }
  }, 180_000);

  it("QA-2 (e), BR11: a restored table races a move onto its old spot: it is placed or in Da posizionare, no error", async () => {
    for (let i = 0; i < ROUNDS; i += 1) {
      const a = await makeTable(w, `E${i}a`, 8);
      const b = await makeTable(w, `E${i}b`, 8);
      await place(a, 12, 12);
      await place(b, 30, 20);
      await w.db.from("guest_tables").update({ deleted_at: new Date().toISOString() }).eq("id", a);
      const version = (await w.db.from("guest_tables").select("version").eq("id", a).single()).data!
        .version;
      const [restored, moved] = await Promise.all([
        restoreTable(asDb(w.a), w.wedding.founder.id, { id: a, version }),
        moveTable(asDb(w.b), { tableId: b, position: { x: 12, y: 12 } }),
      ]);
      expect(restored.ok, JSON.stringify(restored)).toBe(true);
      expect(okOrTaken(moved), JSON.stringify(moved)).toBe(true);
      const row = (await w.db.from("guest_tables").select("pos_x,deleted_at").eq("id", a).single())
        .data!;
      expect(row.deleted_at).toBeNull();
      const pair = (await touching(w)).filter((p) => p.includes(a) && p.includes(b));
      // touching needs a placed table; never an error, never more than the one pair
      expect(pair.length).toBeLessThanOrEqual(1);
      if (row.pos_x === null) expect(pair).toEqual([]);
      await invariants(w, `restore, round ${i}`);
      await remove(a, b);
    }
  }, 180_000);
});
