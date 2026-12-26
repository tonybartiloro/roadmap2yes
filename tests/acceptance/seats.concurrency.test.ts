import { beforeAll, describe, expect, it } from "vitest";
import {
  attempt,
  invariants,
  makePeople,
  makeTable,
  noBad,
  sit,
  tally,
  type Reply,
  world,
  type World,
} from "./support/seating";

/**
 * QA T12 (FEAT-2026-010, QA-5, plan row "Acceptance (HTTP)"): the seats under real parallel HTTP calls
 * of two signed-in partners, 50 rounds per scenario. Only INVARIANTS are asserted, never who wins:
 *  - no two live people on one (table, seat); no seat above a capacity; no seat without a table;
 *  - a `40P01` may be met only as the retried success the server actions give it (one new try);
 *    after that, success or a clean error. A `23505` may reach the user only for a seat the person
 *    CHOSE (the app shows it as `seat_taken`), never for an automatic one.
 * AC map: AC21 (seat taken, swap), AC22 (automatic seat), AC25 (capacity), AC26 (spouse rules in
 * the writes), AC18/AC19 (witnesses), BR9, BR11 (restore), NFR.
 */

const ROUNDS = 50;
let w: World;
beforeAll(async () => {
  w = await world();
}, 60_000);

const rpc = (client: World["a"], name: string, args: Record<string, unknown>) =>
  client.rpc(name as never, args as never) as unknown as PromiseLike<Reply>;

describe("seats under parallel calls (QA-5, AC21, AC22, AC25, BR11)", () => {
  it("AC21: two partners ask for the same seat for two people: exactly one gets it, the other `seat_taken`", async () => {
    const t = tally();
    for (let i = 0; i < ROUNDS; i += 1) {
      const table = await makeTable(w, `S1-${i}`, 20);
      const [p, q] = await makePeople(w, 2, `A${i}x`);
      await Promise.all([
        attempt(t, () => rpc(w.a, "guests_set_seat", { p_guest: p, p_table: table, p_seat: 3 }), {
          explicitSeat: true,
        }),
        attempt(t, () => rpc(w.b, "guests_set_seat", { p_guest: q, p_table: table, p_seat: 3 }), {
          explicitSeat: true,
        }),
      ]);
      await invariants(w, `same seat, round ${i}`);
    }
    noBad(t, "same seat");
    expect(t.ok).toBe(ROUNDS);
    expect(t.clean).toBe(ROUNDS);
    expect(t.deadlock).toBe(0);
  }, 180_000);

  it("AC22: 20 parallel inserts on one table get 20 distinct seats, with no error", async () => {
    const t = tally();
    for (let i = 0; i < ROUNDS; i += 1) {
      const table = await makeTable(w, `S2-${i}`, 30);
      await Promise.all(
        Array.from({ length: 20 }, (_, n) =>
          attempt(t, () =>
            (n % 2 ? w.a : w.b)
              .from("guests")
              .insert({
                wedding_id: w.wedding.weddingId,
                first_name: `I${i}n${n}`,
                category: "adult",
                table_id: table,
              })
              .select("id"),
          ),
        ),
      );
      const rows = await w.db.from("guests").select("seat").eq("table_id", table);
      expect(rows.data!.map((r) => r.seat).sort((x, y) => x! - y!)).toEqual(
        Array.from({ length: 20 }, (_, n) => n + 1),
      );
      await invariants(w, `inserts, round ${i}`);
    }
    noBad(t, "inserts");
    expect(t.ok).toBe(ROUNDS * 20);
    expect(t.deadlock).toBe(0);
  }, 240_000);

  it("AC21: opposite swaps across two tables at the same time never deadlock and keep the invariants", async () => {
    const t = tally();
    for (let i = 0; i < ROUNDS; i += 1) {
      const [t1, t2] = [await makeTable(w, `S3a-${i}`, 10), await makeTable(w, `S3b-${i}`, 10)];
      const [p, q] = (await makePeople(w, 2, `W${i}x`)) as [string, string];
      await sit(w, p, t1, 1);
      await sit(w, q, t2, 1);
      await Promise.all([
        attempt(
          t,
          () =>
            rpc(w.a, "guests_set_seat", {
              p_guest: p,
              p_table: t2,
              p_seat: 1,
              p_expected: q,
            }),
          { explicitSeat: true },
        ),
        attempt(
          t,
          () =>
            rpc(w.b, "guests_set_seat", {
              p_guest: q,
              p_table: t1,
              p_seat: 1,
              p_expected: p,
            }),
          { explicitSeat: true },
        ),
      ]);
      await invariants(w, `swap, round ${i}`);
    }
    noBad(t, "swaps");
    expect(t.ok).toBeGreaterThanOrEqual(ROUNDS);
    expect(t.deadlock, "the RPCs lock people then tables in id order").toBe(0);
  }, 180_000);

  it("AC21, AC22: a bulk move of 10 people against single seat changes on the same table", async () => {
    const t = tally();
    for (let i = 0; i < ROUNDS; i += 1) {
      const table = await makeTable(w, `S4-${i}`, 40);
      const bulk = await makePeople(w, 10, `B${i}x`);
      const singles = await makePeople(w, 5, `C${i}x`);
      await Promise.all([
        attempt(t, () => rpc(w.a, "guests_bulk", { p_ids: bulk, p_op: "assign_table", p_target: table })),
        ...singles.map((id, n) =>
          attempt(
            t,
            () => rpc(w.b, "guests_set_seat", { p_guest: id, p_table: table, p_seat: 1 + n }),
            { explicitSeat: true },
          ),
        ),
      ]);
      await invariants(w, `bulk vs single, round ${i}`);
    }
    noBad(t, "bulk vs single");
    expect(t.deadlock).toBe(0);
  }, 180_000);

  it("AC21, AC25: the RPC against plain UPDATEs and a capacity cut on the same tables (cross-order: one retry only)", async () => {
    const t = tally();
    for (let i = 0; i < ROUNDS; i += 1) {
      const [t1, t2] = [await makeTable(w, `S5a-${i}`, 10), await makeTable(w, `S5b-${i}`, 10)];
      const ids = await makePeople(w, 6, `R${i}x`);
      for (const [n, id] of ids.slice(0, 4).entries()) await sit(w, id, t1, n + 1);
      await Promise.all([
        attempt(t, () => rpc(w.a, "guests_set_seat", { p_guest: ids[0]!, p_table: t2, p_seat: 2 }), {
          explicitSeat: true,
        }),
        attempt(t, () => w.b.from("guests").update({ table_id: t2 }).eq("id", ids[1]!)),
        attempt(
          t,
          () => w.b.from("guests").update({ table_id: t1, seat: 9 }).eq("id", ids[4]!),
          { explicitSeat: true },
        ),
        attempt(t, () => w.a.from("guest_tables").update({ capacity: 3 }).eq("id", t1)),
        attempt(t, () => w.a.from("guests").update({ table_id: null }).eq("id", ids[2]!)),
        attempt(t, () => w.b.from("guests").update({ table_id: t1 }).eq("id", ids[5]!)),
      ]);
      await invariants(w, `rpc vs update, round ${i}`);
    }
    noBad(t, "rpc vs plain update");
    // the plan allows a `40P01` in this cross-order case ONLY as a retried success
    expect(t.bad).toEqual([]);
  }, 240_000);

  it("AC21: overlapping bulk moves (the same 12 people, opposite order, two tables) end with every person at one table", async () => {
    const t = tally();
    for (let i = 0; i < ROUNDS; i += 1) {
      const [t1, t2] = [await makeTable(w, `S6a-${i}`, 20), await makeTable(w, `S6b-${i}`, 20)];
      const ids = await makePeople(w, 12, `O${i}x`);
      await Promise.all([
        attempt(t, () => rpc(w.a, "guests_bulk", { p_ids: ids, p_op: "assign_table", p_target: t1 })),
        attempt(t, () =>
          rpc(w.b, "guests_bulk", { p_ids: [...ids].reverse(), p_op: "assign_table", p_target: t2 }),
        ),
      ]);
      const { guests } = await invariants(w, `overlap, round ${i}`);
      const mine = guests.filter((g) => ids.includes(g.id));
      expect(mine.every((g) => g.table_id === t1 || g.table_id === t2)).toBe(true);
      expect(mine.every((g) => g.seat !== null)).toBe(true);
    }
    noBad(t, "overlapping bulk");
    expect(t.ok).toBe(ROUNDS * 2);
  }, 180_000);

  it("AC25: lowering the capacity while others sit people never leaves a seat above it", async () => {
    const t = tally();
    for (let i = 0; i < ROUNDS; i += 1) {
      const table = await makeTable(w, `S7-${i}`, 10);
      const seated = await makePeople(w, 8, `K${i}x`);
      for (const [n, id] of seated.entries()) await sit(w, id, table, n + 1);
      const arriving = await makePeople(w, 5, `L${i}x`);
      await Promise.all([
        attempt(t, () => w.a.from("guest_tables").update({ capacity: 4 }).eq("id", table)),
        ...arriving.map((id) => attempt(t, () => w.b.from("guests").update({ table_id: table }).eq("id", id))),
      ]);
      await invariants(w, `capacity vs sitting, round ${i}`);
    }
    noBad(t, "capacity vs sitting");
  }, 180_000);

  it("AC18, AC26: switching witnesses on against someone moving a witness away or in: invariants hold", async () => {
    const t = tally();
    const party = (
      await w.db.from("guest_tables").select("id").eq("wedding_id", w.wedding.weddingId).eq("spouses", true).single()
    ).data!.id;
    const elsewhere = await makeTable(w, "S8-altrove", 30);
    for (let i = 0; i < ROUNDS; i += 1) {
      const ids = await makePeople(w, 4, `T${i}x`, { witness: true });
      for (const id of ids) await sit(w, id, elsewhere);
      await w.db.from("guest_tables").update({ seat_witnesses: false }).eq("id", party);
      await Promise.all([
        attempt(t, () =>
          rpc(w.a, "set_seat_witnesses", { p_table: party, p_on: true, p_move: ids.slice(0, 2) }),
        ),
        attempt(t, () => w.b.from("guests").update({ table_id: party }).eq("id", ids[2]!)),
        attempt(t, () => w.b.from("guests").update({ table_id: null }).eq("id", ids[0]!)),
        attempt(t, () => rpc(w.b, "guests_bulk", { p_ids: ids.slice(1), p_op: "assign_table", p_target: elsewhere })),
      ]);
      await invariants(w, `witnesses, round ${i}`);
      await w.db.from("guests").update({ table_id: null }).in("id", ids);
    }
    noBad(t, "witnesses vs assign");
  }, 240_000);

  it("BR11: two deleted people with the same seat restored at the same time: one keeps it, the other takes the first free one", async () => {
    const t = tally();
    for (let i = 0; i < ROUNDS; i += 1) {
      const table = await makeTable(w, `S9-${i}`, 10);
      const [p, q] = (await makePeople(w, 2, `D${i}x`)) as [string, string];
      await sit(w, p, table, 3);
      await w.db.from("guests").update({ deleted_at: new Date().toISOString() }).eq("id", p);
      await sit(w, q, table, 3);
      await w.db.from("guests").update({ deleted_at: new Date().toISOString() }).eq("id", q);
      await Promise.all([
        attempt(t, () => w.a.from("guests").update({ deleted_at: null }).eq("id", p)),
        attempt(t, () => w.b.from("guests").update({ deleted_at: null }).eq("id", q)),
      ]);
      const { guests } = await invariants(w, `restore, round ${i}`);
      const back = guests.filter((g) => g.id === p || g.id === q);
      expect(back.map((g) => g.seat).sort()).toEqual([3, 1].sort());
    }
    noBad(t, "restores");
    expect(t.ok).toBe(ROUNDS * 2);
  }, 180_000);

  it("FEAT-2026-038 AC3, AC7: accepting a proposal against a second acceptance, a seat change, a capacity cut and a 'no'", async () => {
    const t = tally();
    for (let i = 0; i < ROUNDS; i += 1) {
      const table = await makeTable(w, `S10-${i}`, 6);
      const ids = await makePeople(w, 4, `P${i}x`);
      const items = ids.map((id) => ({ id, table_id: table }));
      const [single] = await makePeople(w, 1, `Q${i}x`);
      const rival = [
        () => rpc(w.b, "guests_accept_seats", { p_items: items }),
        () => rpc(w.b, "guests_set_seat", { p_guest: ids[0]!, p_table: table, p_seat: 5 }),
        () => w.b.from("guest_tables").update({ capacity: 3 }).eq("id", table),
        () =>
          rpc(w.b, "rsvp_set_response", {
            p_guest_id: ids[1]!,
            p_status: "no",
            p_diet: [],
            p_diet_note: null,
            p_expected: null,
          }),
      ][i % 4]!;
      const [accepted] = await Promise.all([
        attempt(t, () => rpc(w.a, "guests_accept_seats", { p_items: items })),
        attempt(t, rival, { explicitSeat: true }),
        attempt(t, () => w.b.from("guests").update({ table_id: table }).eq("id", single!)),
      ]);
      const { guests } = await invariants(w, `proposal, round ${i}`);
      const seated = guests.filter((g) => ids.includes(g.id) && g.table_id === table);
      // all or nothing: everyone of the proposal, or nobody besides what the rival did alone
      if (!accepted.error) expect(seated).toHaveLength(4);
      else expect(seated.length, `round ${i}`).toBeLessThanOrEqual(i % 4 === 0 ? 4 : 1);
    }
    // `seats_changed` is the clean refusal of this function
    expect(t.bad.filter((b) => !b.endsWith(": seats_changed"))).toEqual([]);
    expect(t.deadlock).toBe(0);
  }, 240_000);

  it("FEAT-2026-038 AC3: two different acceptances for the same free seats: one wins, never over capacity", async () => {
    const t = tally();
    for (let i = 0; i < ROUNDS; i += 1) {
      const table = await makeTable(w, `S11-${i}`, 6);
      const mine = await makePeople(w, 4, `R${i}x`);
      const theirs = await makePeople(w, 4, `T${i}x`);
      const accept = (client: typeof w.a, ids: string[]) =>
        attempt(t, () =>
          rpc(client, "guests_accept_seats", { p_items: ids.map((id) => ({ id, table_id: table })) }),
        );
      const results = await Promise.all([accept(w.a, mine), accept(w.b, theirs)]);
      expect(results.filter((r) => !r.error), `round ${i}`).toHaveLength(1);
      const { guests } = await invariants(w, `two proposals, round ${i}`);
      expect(guests.filter((g) => g.table_id === table)).toHaveLength(4);
    }
    expect(t.bad.filter((b) => !b.endsWith(": seats_changed"))).toEqual([]);
    expect(t.deadlock).toBe(0);
  }, 240_000);

  it("AC21: 1000 people moved to a table with no capacity in one bulk: seats are distinct and the 1000th has none (BR11)", async () => {
    const table = await makeTable(w, "Mille", null);
    const ids = await makePeople(w, 1000, "M");
    const r = await rpc(w.a, "guests_bulk", { p_ids: ids, p_op: "assign_table", p_target: table });
    expect(r.error).toBeNull();
    const { guests } = await invariants(w, "1000");
    const mine = guests.filter((g) => ids.includes(g.id));
    expect(mine.filter((g) => g.seat !== null)).toHaveLength(999);
    expect(mine.filter((g) => g.seat === null && g.table_id === table)).toHaveLength(1);
  }, 120_000);
});
