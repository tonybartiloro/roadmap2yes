import { beforeAll, describe, expect, it, vi } from "vitest";
import { acceptSeats, undoAcceptSeats } from "@/features/guests/proposal-data";
import type { Db } from "@/features/guests/data";
import { asDb, makePeople, makeTable, sit, world, type World } from "../acceptance/support/seating";

/**
 * FEAT-2026-038, T2: accepting a proposal and its "Annulla" through the data functions and the
 * server actions (AC3, AC7, AC8). Only the cookie client and `revalidatePath` are replaced.
 * All people are invented.
 */
const state = vi.hoisted(() => ({
  client: null as unknown,
  revalidate: [] as unknown[][],
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.client,
}));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => {
    state.revalidate.push(args);
  },
}));

import { acceptSeatsAction, undoAcceptSeatsAction } from "@/features/guests/proposal-actions";

describe("seat proposal: accept and undo", () => {
  let w: World;
  beforeAll(async () => {
    w = await world();
    state.client = w.a;
  }, 60_000);

  const where = async (ids: string[]) => {
    const rows = await w.db.from("guests").select("id, table_id, seat").in("id", ids);
    return ids.map((id) => rows.data!.find((r) => r.id === id)!);
  };
  const items = (ids: string[], table_id: string) => ids.map((id) => ({ id, table_id }));

  it("seats in the given order and refreshes the page; a second time is refused, then undone", async () => {
    const table = await makeTable(w, "Proposta 1", 8);
    const ids = await makePeople(w, 3, "Accetta");

    const done = await acceptSeatsAction({ items: items(ids, table) });
    expect(done).toEqual({
      ok: true,
      data: {
        seated: ids.map((id, i) => ({ id, table_id: table, seat: i + 1 })),
      },
    });
    expect(state.revalidate).toContainEqual(["/invitati"]);

    const again = await acceptSeats(asDb(w.b), { items: items(ids, table) });
    expect(again).toMatchObject({ ok: false, code: "seats_changed" });

    const undone = await undoAcceptSeatsAction({ items: items(ids, table) });
    expect(undone).toEqual({ ok: true, data: { removed: 3, kept: 0 } });
    expect((await where(ids)).map((r) => r.table_id)).toEqual([null, null, null]);
  });

  it("writes nothing when the partner has meanwhile seated one of them (AC7)", async () => {
    const [table, other] = [
      await makeTable(w, "Proposta 2", 8),
      await makeTable(w, "Proposta 3", 8),
    ];
    const ids = await makePeople(w, 3, "Cambia");
    await sit(w, ids[1]!, other);
    const result = await acceptSeats(asDb(w.a), { items: items(ids, table) });
    expect(result).toMatchObject({ ok: false, code: "seats_changed" });
    expect((await where(ids)).map((r) => r.table_id)).toEqual([null, other, null]);
  });

  it("Annulla leaves who was moved meanwhile and says how many (AC8)", async () => {
    const [table, other] = [
      await makeTable(w, "Proposta 4", 8),
      await makeTable(w, "Proposta 5", 8),
    ];
    const ids = await makePeople(w, 2, "Resta");
    await acceptSeats(asDb(w.a), { items: items(ids, table) });
    await sit(w, ids[0]!, other);
    const undone = await undoAcceptSeats(asDb(w.a), {
      items: items(ids, table),
    });
    expect(undone).toEqual({ ok: true, data: { removed: 1, kept: 1 } });
    expect((await where(ids)).map((r) => r.table_id)).toEqual([other, null]);
  });

  it("answers a database without the functions with the 'not ready' text", async () => {
    const old = {
      rpc: async () => ({
        data: null,
        error: { code: "PGRST202", message: "not found" },
      }),
    } as unknown as Db;
    const one = [{ id: crypto.randomUUID(), table_id: crypto.randomUUID() }];
    for (const call of [acceptSeats, undoAcceptSeats]) {
      expect(await call(old, { items: one })).toEqual({
        ok: false,
        code: "not_ready",
        message: "Questa funzione non è ancora pronta. Riprova tra qualche minuto.",
      });
    }
  });

  it("refuses a wrong shape before the database, and asks to sign in again without a session", async () => {
    expect(await acceptSeatsAction({ items: [] })).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect(await undoAcceptSeatsAction({ items: [{ id: "x" }] })).toMatchObject({
      ok: false,
      code: "invalid",
    });
    state.client = { auth: { getClaims: async () => ({ data: null }) } };
    const one = [{ id: crypto.randomUUID(), table_id: crypto.randomUUID() }];
    expect(await acceptSeatsAction({ items: one })).toMatchObject({
      ok: false,
      code: "session",
    });
    state.client = w.a;
  });
});
