import { beforeAll, describe, expect, it } from "vitest";
import { giftsSummary, liveReservations } from "@/domain/gifts";
import {
  loadReservations,
  explainFailure,
  removeReservation,
  restoreReservation,
  setVisible,
} from "@/features/gifts/reservations";
import {
  addItem,
  addReceived,
  canWriteGifts,
  GiftsLoadError,
  loadGifts,
  loadGiverSuggestions,
  mapGiftsError,
  removeItem,
  removeReceived,
  restoreItem,
  restoreReceived,
  setPromised,
  setThanked,
  updateItem,
  updateReceived,
  type Db,
} from "@/features/gifts/data";
import { addGroup, addGuest, removeEntity, updateGuest } from "@/features/guests/data";
import {
  addPartnerB,
  createUser,
  createWedding,
  serviceClient,
  signInAs,
  type TestClient,
  type TestWedding,
} from "../support/supabase";

/** T5: data layer of Lista nozze against the local stack (RLS, guards and CHECKs are the real ones). */
const db = (c: TestClient) => c as unknown as Db;
const item = (extra: Record<string, unknown> = {}) => ({
  kind: "item" as const,
  name: "Servizio di piatti",
  url: null,
  amountCents: 9550,
  notes: null,
  ...extra,
});
const got = (extra: Record<string, unknown> = {}) => ({
  itemId: null as string | null,
  giver: "Zia Prova",
  what: "Busta" as string | null,
  amountCents: null as number | null,
  receivedOn: "2027-09-04",
  thankedOn: null as string | null,
  notes: null,
  ...extra,
});

function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  expect(result).toMatchObject({ ok: true });
  return result as Extract<T, { ok: true }>;
}

describe("gifts data", () => {
  let wedding: TestWedding;
  let a: Db;
  let b: Db;
  let aId: string;
  let outsider: Db;

  beforeAll(async () => {
    wedding = await createWedding();
    aId = wedding.founder.id;
    const partner = await addPartnerB(wedding);
    a = db(wedding.founderClient);
    b = db(partner.client);
    const fam = await createUser();
    await serviceClient()
      .from("memberships")
      .insert({ wedding_id: wedding.weddingId, user_id: fam.id, role: "family" });
    outsider = db(await signInAs(fam));
  }, 60_000);

  const newItem = async (extra: Record<string, unknown> = {}) =>
    ok(await addItem(a, item(extra))).data.itemId;
  const liveAndAll = async () => {
    const s = await loadGifts(a);
    return s;
  };

  it("AC3, BR1: adds and reads back, amounts as numbers in cents, 0 is a value", async () => {
    const id = await newItem({ amountCents: 0, name: "Gratis" });
    const price = await newItem({ amountCents: 100_000_000_000, name: "Massimo" });
    const none = await newItem({ amountCents: null, name: "Senza prezzo" });
    const { items } = await liveAndAll();
    const byId = new Map(items.map((i) => [i.id, i]));
    expect(byId.get(id)?.amountCents).toBe(0);
    expect(byId.get(price)?.amountCents).toBe(100_000_000_000);
    expect(typeof byId.get(price)?.amountCents).toBe("number");
    expect(byId.get(none)?.amountCents).toBeNull();
    expect(byId.get(id)).toMatchObject({
      kind: "item",
      promised: false,
      deletedAt: null,
      version: 1,
    });
  });

  it("AC3: a value over the limit is refused by the CHECK with the invalid code, no leak", async () => {
    const r = await addItem(a, item({ amountCents: 100_000_000_001, notes: "SEGRETO-9" }));
    expect(r).toMatchObject({ ok: false, code: "invalid" });
    expect(JSON.stringify(r)).not.toContain("SEGRETO-9");
  });

  it("AC11: a conflict between two sessions never overwrites, names who changed, 'save anyway' works", async () => {
    const id = await newItem({ name: "Frullatore" });
    ok(
      await updateItem(b, wedding.founder.id, {
        id,
        version: 1,
        ...item({ name: "Frullatore B" }),
      }),
    );
    const stale = await updateItem(a, aId, { id, version: 1, ...item({ name: "Frullatore A" }) });
    expect(stale).toMatchObject({ ok: false, code: "conflict" });
    if (stale.ok || !("conflict" in stale)) throw new Error("expected conflict");
    expect(stale.conflict.current).toMatchObject({ name: "Frullatore B", version: 2 });
    expect(stale.conflict.changedByName).not.toBeNull();
    expect((await liveAndAll()).items.find((i) => i.id === id)?.name).toBe("Frullatore B");
    ok(await updateItem(a, aId, { id, version: 2, ...item({ name: "Frullatore A" }) }));
    expect((await liveAndAll()).items.find((i) => i.id === id)?.name).toBe("Frullatore A");
  });

  it("AC11: a conflict on the promised toggle and on the thanked date is the same dialog data", async () => {
    const id = await newItem();
    ok(await setPromised(b, aId, { id, version: 1, promised: true, promisedBy: "Anna" }));
    const stale = await setPromised(a, aId, { id, version: 1, promised: true, promisedBy: "Luca" });
    expect(stale).toMatchObject({ ok: false, code: "conflict" });
    const rid = ok(await addReceived(a, got())).data.receivedId;
    ok(await setThanked(b, aId, { id: rid, version: 1, thankedOn: "2027-09-05" }));
    expect(
      await setThanked(a, aId, { id: rid, version: 1, thankedOn: "2027-09-06" }),
    ).toMatchObject({
      ok: false,
      code: "conflict",
    });
  });

  it("AC11: a row that is gone is a conflict with `current: null` (the UI says it is gone)", async () => {
    const r = await updateItem(a, aId, {
      id: "00000000-0000-4000-8000-000000000000",
      version: 1,
      ...item(),
    });
    expect(r).toMatchObject({ ok: false, code: "conflict", conflict: { current: null } });
  });

  it("BR5: switching to a Quota clears the promise in the same update; a fund cannot be promised", async () => {
    const id = await newItem();
    ok(await setPromised(a, aId, { id, version: 1, promised: true, promisedBy: "Anna" }));
    ok(
      await updateItem(a, aId, { id, version: 2, ...item({ kind: "fund", amountCents: 300_000 }) }),
    );
    const row = (await liveAndAll()).items.find((i) => i.id === id);
    expect(row).toMatchObject({ kind: "fund", promised: false, promisedBy: null });
    const r = await setPromised(a, aId, { id, version: 3, promised: true, promisedBy: null });
    expect(r).toMatchObject({ ok: false, code: "invalid" });
    // promise off clears "promised by" too
    const id2 = await newItem();
    ok(await setPromised(a, aId, { id: id2, version: 1, promised: true, promisedBy: "Anna" }));
    ok(await setPromised(a, aId, { id: id2, version: 2, promised: false, promisedBy: "Anna" }));
    expect((await liveAndAll()).items.find((i) => i.id === id2)).toMatchObject({
      promised: false,
      promisedBy: null,
    });
  });

  it("AC5, BR4: kind_locked with live received gifts; allowed once they are deleted", async () => {
    const id = await newItem();
    const rid = ok(await addReceived(a, got({ itemId: id, what: null }))).data.receivedId;
    const r = await updateItem(a, aId, { id, version: 1, ...item({ kind: "fund" }) });
    expect(r).toMatchObject({
      ok: false,
      code: "kind_locked",
      field: "kind",
      message: "Non puoi cambiare il tipo: ci sono già regali ricevuti per questa voce.",
    });
    ok(await removeReceived(a, aId, { id: rid, version: 1 }));
    ok(await updateItem(a, aId, { id, version: 1, ...item({ kind: "fund" }) }));
  });

  it("AC6: item_deleted on a new link to a deleted item, with the field and the text", async () => {
    const id = await newItem();
    ok(await removeItem(a, aId, { id, version: 1 }));
    const r = await addReceived(a, got({ itemId: id, what: null }));
    expect(r).toMatchObject({
      ok: false,
      code: "item_deleted",
      field: "itemId",
      message: "Questa voce non c'è più. Scegline un'altra o «Fuori lista».",
    });
  });

  it("AC6: amount_required on a Quota without an amount, on the amount field", async () => {
    const id = await newItem({ kind: "fund", amountCents: 100_000 });
    const r = await addReceived(a, got({ itemId: id, what: null, amountCents: null }));
    expect(r).toMatchObject({
      ok: false,
      code: "amount_required",
      field: "amount",
      message: "Per una quota serve l'importo.",
    });
    ok(await addReceived(a, got({ itemId: id, what: null, amountCents: 5000 })));
    ok(await addReceived(a, got({ itemId: id, what: null, amountCents: 7000, giver: "Zio" })));
  });

  it("AC6, BR3, QA-3: a second received gift on a Regalo is refused; undo of a duplicate keeps the row deleted", async () => {
    const id = await newItem();
    const first = ok(await addReceived(a, got({ itemId: id, what: null }))).data.receivedId;
    const dup = await addReceived(a, got({ itemId: id, what: null, giver: "Zio" }));
    expect(dup).toMatchObject({
      ok: false,
      code: "item_already_received",
      field: "itemId",
      message: "È già segnato come ricevuto. Per un secondo regalo uguale scegli «Fuori lista».",
    });
    ok(await removeReceived(a, aId, { id: first, version: 1 }));
    const second = ok(await addReceived(a, got({ itemId: id, what: null, giver: "Zio" }))).data
      .receivedId;
    const undo = await restoreReceived(a, aId, { id: first, version: 2 });
    expect(undo).toMatchObject({
      ok: false,
      code: "item_already_received",
      message: "Non posso ripristinarlo: la voce ha già un regalo ricevuto.",
    });
    const rows = (await liveAndAll()).received;
    expect(rows.find((r) => r.id === first)?.deletedAt).not.toBeNull();
    expect(rows.find((r) => r.id === second)?.deletedAt).toBeNull();
  });

  it("AC10, QA-3: deleting an item keeps its 3 received gifts linked; restore brings back state and promise", async () => {
    const fund = await newItem({ kind: "fund", amountCents: 300_000, name: "Viaggio" });
    for (const g of ["A", "B", "C"]) {
      ok(await addReceived(a, got({ itemId: fund, what: null, amountCents: 1000, giver: g })));
    }
    const promised = await newItem({ name: "Promessa" });
    ok(await setPromised(a, aId, { id: promised, version: 1, promised: true, promisedBy: "Anna" }));
    for (const [id, v] of [
      [fund, 1],
      [promised, 2],
    ] as const) {
      ok(await removeItem(a, aId, { id, version: v }));
    }
    const mid = await liveAndAll();
    expect(mid.received.filter((r) => r.itemId === fund)).toHaveLength(3);
    expect(mid.items.find((i) => i.id === fund)?.deletedAt).not.toBeNull();
    for (const [id, v] of [
      [fund, 2],
      [promised, 3],
    ] as const) {
      ok(await restoreItem(a, aId, { id, version: v }));
    }
    const end = await liveAndAll();
    expect(end.items.find((i) => i.id === fund)?.deletedAt).toBeNull();
    expect(end.items.find((i) => i.id === promised)).toMatchObject({
      deletedAt: null,
      promised: true,
      promisedBy: "Anna",
    });
    expect(end.received.filter((r) => r.itemId === fund && r.deletedAt === null)).toHaveLength(3);
  });

  it("QA-3: undo after the row was edited in the meantime is a conflict, not an overwrite", async () => {
    const rid = ok(await addReceived(a, got())).data.receivedId;
    ok(await removeReceived(a, aId, { id: rid, version: 1 }));
    ok(await updateReceived(b, aId, { id: rid, version: 2, ...got({ giver: "Cambiato" }) }));
    expect(await restoreReceived(a, aId, { id: rid, version: 2 })).toMatchObject({
      ok: false,
      code: "conflict",
    });
  });

  it("BR4: a received gift of a deleted item stays editable, as off list in the data", async () => {
    const id = await newItem();
    const rid = ok(await addReceived(a, got({ itemId: id, what: null }))).data.receivedId;
    ok(await removeItem(a, aId, { id, version: 1 }));
    ok(
      await updateReceived(a, aId, {
        id: rid,
        version: 1,
        ...got({ itemId: id, what: null, notes: "ok" }),
      }),
    );
  });

  it("AC8: thanked on the gift day is ok; before it is a field error with the day; null clears it", async () => {
    const rid = ok(await addReceived(a, got({ receivedOn: "2027-09-04" }))).data.receivedId;
    ok(await setThanked(a, aId, { id: rid, version: 1, thankedOn: "2027-09-04" }));
    const before = await setThanked(a, aId, { id: rid, version: 2, thankedOn: "2027-09-03" });
    expect(before).toMatchObject({
      ok: false,
      code: "thanked_before",
      field: "thankedOn",
      message: "La data non può essere prima del giorno del regalo (4 set 2027).",
    });
    ok(await setThanked(a, aId, { id: rid, version: 2, thankedOn: null }));
    // moving the gift date after the thanks is the same field error
    ok(await setThanked(a, aId, { id: rid, version: 3, thankedOn: "2027-09-05" }));
    const moved = await updateReceived(a, aId, {
      id: rid,
      version: 4,
      ...got({ receivedOn: "2027-09-10", thankedOn: "2027-09-05" }),
    });
    expect(moved).toMatchObject({ ok: false, code: "thanked_before", field: "thankedOn" });
  });

  it("AC9: the summary counts live rows only, deleted ones stay in the snapshot", async () => {
    const s = await liveAndAll();
    const sum = giftsSummary(s.items, s.received);
    expect(sum.itemCount).toBe(s.items.filter((i) => i.deletedAt === null).length);
    expect(s.items.some((i) => i.deletedAt !== null)).toBe(true);
    expect(s.received.some((r) => r.deletedAt !== null)).toBe(true);
  });

  it("BR6, D4: giver suggestions follow guests and groups; no permission or an error is []", async () => {
    const g = await addGuest(a, {
      guest: {
        firstName: "Marta",
        lastName: "Prova",
        category: "adult",
        side: null,
        phone: null,
        email: null,
        notes: null,
      },
    });
    const gone = await addGuest(a, {
      guest: {
        firstName: "Eliminato",
        lastName: null,
        category: "adult",
        side: null,
        phone: null,
        email: null,
        notes: null,
      },
    });
    ok(await addGroup(a, { name: "Famiglia Prova" }));
    const names = await loadGiverSuggestions(a);
    expect(names).toEqual(expect.arrayContaining(["Marta Prova", "Eliminato", "Famiglia Prova"]));
    if (!g.ok || !gone.ok) throw new Error("setup");
    ok(await removeEntity(a, aId, { kind: "guest", id: gone.data.guestId, version: 1 }));
    ok(
      await updateGuest(a, aId, {
        guestId: g.data.guestId,
        version: 1,
        guest: {
          firstName: "Martina",
          lastName: "Prova",
          category: "adult",
          side: null,
          phone: null,
          email: null,
          notes: null,
        },
      }),
    );
    const after = await loadGiverSuggestions(b);
    expect(after).toContain("Martina Prova");
    expect(after).not.toContain("Marta Prova");
    expect(after).not.toContain("Eliminato");
    expect(await loadGiverSuggestions(outsider)).toEqual([]);
    const broken = {
      from: () => {
        throw new Error("boom");
      },
    } as unknown as Db;
    expect(await loadGiverSuggestions(broken)).toEqual([]);
  });

  it("AC12: write permission is known; a family member sees and writes nothing", async () => {
    expect(await canWriteGifts(a)).toBe(true);
    expect(await canWriteGifts(b)).toBe(true);
    expect(await canWriteGifts(outsider)).toBe(false);
    expect(await loadGifts(outsider)).toEqual({ items: [], received: [] });
    expect(await addItem(outsider, item())).toMatchObject({ ok: false, code: "forbidden" });
  });

  it("BR7: gifts never touch the budget rows", async () => {
    const count = async (table: "budget_items" | "budget_categories") =>
      (
        await serviceClient()
          .from(table)
          .select("id", { count: "exact", head: true })
          .eq("wedding_id", wedding.weddingId)
      ).count;
    const before = [await count("budget_items"), await count("budget_categories")];
    const id = await newItem({ name: "Per il budget?" });
    ok(await removeItem(a, aId, { id, version: 1 }));
    expect([await count("budget_items"), await count("budget_categories")]).toEqual(before);
  });

  it("NFR: a missing table is not_migrated, any other failure is unknown", async () => {
    const failing = (code: string) =>
      ({
        from: () => ({
          select: () => ({
            order: () => ({ range: async () => ({ data: null, error: { code, message: "x" } }) }),
          }),
        }),
      }) as unknown as Db;
    for (const code of ["42P01", "PGRST205"]) {
      const error = await loadGifts(failing(code)).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GiftsLoadError);
      expect(error).toMatchObject({ code: "not_migrated" });
    }
    expect(await loadGifts(failing("57014")).catch((e: unknown) => e)).toMatchObject({
      code: "unknown",
    });
  });

  it("DES-11: mapGiftsError reads SQLSTATE and exact codes only, never a database text", () => {
    const leaky = "Failing row contains (Zia Prova, 9550)";
    expect(mapGiftsError({ code: "42501", message: leaky })).toMatchObject({ code: "forbidden" });
    expect(mapGiftsError({ code: "P0001", message: "kind_locked" })).toMatchObject({
      code: "kind_locked",
      field: "kind",
    });
    expect(mapGiftsError({ code: "23503", message: leaky })).toMatchObject({
      code: "item_deleted",
    });
    expect(mapGiftsError({ code: "23514", message: leaky })).toMatchObject({ code: "invalid" });
    expect(mapGiftsError({ code: "23514" }, { receivedOn: "2027-01-02" })).toMatchObject({
      code: "thanked_before",
    });
    expect(mapGiftsError({ code: "42P01" })).toMatchObject({
      code: "not_migrated",
      message: "La lista nozze non è ancora disponibile. Riprova tra qualche minuto.",
    });
    for (const e of [{ code: "XX000", message: leaky }, { message: "boom" }, null]) {
      const mapped = mapGiftsError(e);
      expect(mapped.code).toBe("unknown");
      expect(JSON.stringify(mapped)).not.toContain("Zia");
    }
  });
});

/**
 * R-15, couple side: probe of the old schema, reading the guests' choices, the switch, remove and
 * restore, and the wording of the race errors. Choices are inserted with the service client (the
 * guest side is T1/T2's RPC; here only the couple's functions are driven, with the REAL permissions).
 */
describe("gifts reservations, couple side (R-15)", () => {
  let w: TestWedding;
  let a: Db;
  let aId: string;
  let outsider: Db;
  const svc = () => serviceClient();

  beforeAll(async () => {
    w = await createWedding();
    aId = w.founder.id;
    a = db(w.founderClient);
    const fam = await createUser();
    await svc()
      .from("memberships")
      .insert({ wedding_id: w.weddingId, user_id: fam.id, role: "family" });
    outsider = db(await signInAs(fam));
  }, 60_000);

  const newItem = async (extra: Record<string, unknown> = {}) =>
    ok(await addItem(a, item(extra))).data.itemId;
  const newGroup = async (name: string) => ok(await addGroup(a, { name })).data.groupId;
  const person = async (firstName: string, lastName: string | null) =>
    ok(
      await addGuest(a, {
        guest: {
          firstName,
          lastName,
          category: "adult",
          side: null,
          phone: null,
          email: null,
          notes: null,
        },
      }),
    ).data.guestId;
  const reserve = async (
    itemId: string,
    kind: "item" | "fund",
    target: { group_id: string } | { guest_id: string },
  ) => {
    const r = await svc()
      .from("gift_reservations")
      .insert({ wedding_id: w.weddingId, item_id: itemId, kind, ...target })
      .select("id")
      .single();
    if (r.error) throw new Error(r.error.message);
    return r.data.id;
  };

  it("AC1, NFR: an old schema is not ready (no choices, switch hidden); another error is unknown", async () => {
    const missing = (code: string, where: "rpc" | "table") =>
      ({
        rpc: async () =>
          where === "rpc"
            ? { data: null, error: { code, message: "x" } }
            : { data: [], error: null },
        from: () => ({
          select: () => ({
            maybeSingle: async () => ({ data: null, error: { code, message: "x" } }),
          }),
        }),
      }) as unknown as Db;
    for (const code of ["PGRST202", "42883"]) {
      expect(await loadReservations(missing(code, "rpc"))).toEqual({
        ready: false,
        visible: false,
        rows: [],
      });
    }
    expect(await loadReservations(missing("42P01", "table"))).toMatchObject({ ready: false });
    for (const where of ["rpc", "table"] as const) {
      const error = await loadReservations(missing("57014", where)).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GiftsLoadError);
      expect(error).toMatchObject({ code: "unknown" });
    }
  });

  it("AC1: the switch starts on (no row = visible), is explicit and idempotent; a family member cannot use it", async () => {
    expect(await loadReservations(a)).toEqual({ ready: true, visible: true, rows: [] });
    ok(await setVisible(a, false));
    expect((await loadReservations(a)).visible).toBe(false);
    expect(ok(await setVisible(a, true)).data).toEqual({ visible: true });
    expect(ok(await setVisible(a, true)).data).toEqual({ visible: true });
    expect((await loadReservations(a)).visible).toBe(true);
    ok(await setVisible(a, false));
    expect((await loadReservations(a)).visible).toBe(false);
    expect(await setVisible(outsider, true)).toMatchObject({ ok: false, code: "forbidden" });
    await expect(loadReservations(outsider)).rejects.toBeInstanceOf(GiftsLoadError);
  });

  it("AC8, AC11: names come with guests/read; choices of deleted items are returned but not counted", async () => {
    const regalo = await newItem({ name: "Frullatore" });
    const quota = await newItem({ name: "Viaggio", kind: "fund", amountCents: 500_000 });
    const old = await newItem({ name: "Eliminato" });
    const gid = await newGroup("Famiglia Prova");
    const marta = await person("Marta", "Prova");
    await reserve(regalo, "item", { group_id: gid });
    await reserve(quota, "fund", { guest_id: marta });
    await reserve(old, "item", { guest_id: marta });
    ok(await removeItem(a, aId, { id: old, version: 1 }));
    const snap = await loadReservations(a);
    expect(snap.rows).toHaveLength(3);
    expect(snap.rows.find((r) => r.itemId === regalo)).toMatchObject({
      kind: "item",
      groupId: gid,
      guestId: null,
      label: "Famiglia Prova",
      active: false,
    });
    expect(snap.rows.find((r) => r.itemId === quota)).toMatchObject({
      kind: "fund",
      label: "Marta Prova",
    });
    const { items } = await loadGifts(a);
    expect(liveReservations(items, snap.rows).map((r) => r.itemId)).not.toContain(old);
    expect(liveReservations(items, snap.rows)).toHaveLength(2);
  });

  it("AC10: remove gives the target back for Annulla; removing twice is a fact, not an error", async () => {
    const id = await newItem({ name: "Da togliere" });
    const gid = await newGroup("Famiglia Togli");
    const rid = await reserve(id, "item", { group_id: gid });
    const removed = ok(await removeReservation(a, rid)).data;
    expect(removed).toEqual({
      itemId: id,
      kind: "item",
      groupId: gid,
      guestId: null,
      splitId: null,
    });
    expect(ok(await removeReservation(a, rid)).data).toBeNull();
    expect((await loadReservations(a)).rows.filter((r) => r.itemId === id)).toHaveLength(0);
    expect(await removeReservation(outsider, rid)).toMatchObject({ ok: false, code: "forbidden" });
    const restored = ok(await restoreReservation(a, removed!)).data;
    expect(restored.reservationId).toEqual(expect.any(String));
    // the same choice already there: idempotent
    expect(ok(await restoreReservation(a, removed!)).data).toEqual(restored);
  });

  it("AC9: Annulla never overwrites: item_taken, item_deleted, target_gone, each with its text", async () => {
    const gid = await newGroup("Famiglia Annulla");
    const other = await newGroup("Altra Famiglia");
    const taken = await newItem({ name: "Preso da altri" });
    const target = { itemId: taken, groupId: gid, guestId: null };
    const r1 = await reserve(taken, "item", { group_id: gid });
    ok(await removeReservation(a, r1));
    await reserve(taken, "item", { group_id: other });
    expect(await restoreReservation(a, target)).toMatchObject({
      ok: false,
      code: "item_taken",
      message: "Non posso ripristinarla: l'ha già presa qualcun altro.",
    });
    const promisedItem = await newItem({ name: "Promesso nel frattempo" });
    const r2 = await reserve(promisedItem, "item", { group_id: gid });
    ok(await removeReservation(a, r2));
    ok(
      await setPromised(a, aId, {
        id: promisedItem,
        version: 1,
        promised: true,
        promisedBy: "Zio",
      }),
    );
    expect(
      await restoreReservation(a, { itemId: promisedItem, groupId: gid, guestId: null }),
    ).toMatchObject({ ok: false, code: "item_taken" });
    const deleted = await newItem({ name: "Eliminato nel frattempo" });
    const r3 = await reserve(deleted, "item", { group_id: gid });
    ok(await removeReservation(a, r3));
    ok(await removeItem(a, aId, { id: deleted, version: 1 }));
    expect(
      await restoreReservation(a, { itemId: deleted, groupId: gid, guestId: null }),
    ).toMatchObject({
      ok: false,
      code: "item_deleted",
      message: "Non posso ripristinarla: la voce non c'è più.",
    });
    const quota = await newItem({ name: "Quota", kind: "fund", amountCents: 1000 });
    const goner = await newGroup("Gruppo Eliminato");
    const r4 = await reserve(quota, "fund", { group_id: goner });
    const gone = ok(await removeReservation(a, r4)).data!;
    const dropped = await svc().from("guest_groups").delete().eq("id", goner);
    expect(dropped.error).toBeNull();
    expect(await restoreReservation(a, gone)).toMatchObject({
      ok: false,
      code: "target_gone",
      message: "Non posso ripristinarla: l'invitato non c'è più.",
    });
    // never both or neither (the schema stops it first; the RPC says it too)
    expect(
      await restoreReservation(a, { itemId: quota, groupId: null, guestId: null }),
    ).toMatchObject({ ok: false, code: "invalid" });
    expect(await restoreReservation(outsider, target)).toMatchObject({
      ok: false,
      code: "forbidden",
    });
  });

  it("AC6: item_reserved names the recipient (re-read after the error); kind_locked says it is the choices", async () => {
    const gid = await newGroup("Famiglia Gara");
    const id = await newItem({ name: "Contesa" });
    await reserve(id, "item", { group_id: gid });
    const lost = await setPromised(a, aId, { id, version: 1, promised: true, promisedBy: "Zio" });
    expect(lost).toMatchObject({ ok: false, code: "item_reserved" });
    expect(await explainFailure(a, id, lost)).toMatchObject({
      ok: false,
      code: "item_reserved",
      message: "L'ha appena prenotato Famiglia Gara.",
    });
    const locked = await updateItem(a, aId, {
      id,
      version: 1,
      ...item({ name: "Contesa", kind: "fund" }),
    });
    expect(locked).toMatchObject({ ok: false, code: "kind_locked" });
    expect(await explainFailure(a, id, locked)).toMatchObject({
      code: "kind_locked",
      field: "kind",
      message: "Il tipo non si cambia: ci sono già delle scelte degli invitati. Toglile prima.",
    });
    // received gifts keep the old text; any other failure passes through
    const got1 = await newItem({ name: "Ricevuta" });
    ok(await addReceived(a, got({ itemId: got1, what: null })));
    const byReceived = await updateItem(a, aId, {
      id: got1,
      version: 1,
      ...item({ name: "Ricevuta", kind: "fund" }),
    });
    expect(await explainFailure(a, got1, byReceived)).toEqual(byReceived);
    const other = { ok: false, code: "forbidden", message: "x" } as const;
    expect(await explainFailure(a, id, other)).toEqual(other);
  });

  it("DES-11: the new codes map by exact code only; without a name the text says 'un invitato'", () => {
    const leaky = "Failing row contains (Famiglia Prova)";
    expect(mapGiftsError({ code: "P0001", message: "item_reserved" })).toMatchObject({
      code: "item_reserved",
      message: "L'ha appena prenotato un invitato.",
    });
    expect(
      mapGiftsError({ code: "P0001", message: "item_reserved" }, { recipient: "  Lia Neri " })
        .message,
    ).toBe("L'ha appena prenotato Lia Neri.");
    expect(mapGiftsError({ code: "P0001", message: "invalid_target" })).toMatchObject({
      code: "invalid",
    });
    // REV-13: 42883 is only "missing" for the reservations probe, never in the shared mapping
    expect(mapGiftsError({ code: "42883" })).toMatchObject({ code: "unknown" });
    expect(mapGiftsError({ code: "P0001", message: "item_taken" })).toMatchObject({
      code: "item_taken",
    });
    expect(JSON.stringify(mapGiftsError({ code: "XX000", message: leaky }))).not.toContain(
      "Famiglia",
    );
  });
});

/**
 * BR8 and AC9 at scale: limits by a `head` count of LIVE rows, a race at the 199th, and pages beyond
 * PostgREST's 1000 rows. Rows go in through the service client in batches (not through the UI).
 */
describe("gifts limits and paging", () => {
  let big: TestWedding;
  let c: Db;
  const svc = () => serviceClient();

  beforeAll(async () => {
    big = await createWedding();
    c = db(big.founderClient);
  }, 60_000);

  const batches = async <T>(rows: T[], insert: (part: T[]) => PromiseLike<{ error: unknown }>) => {
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await insert(rows.slice(i, i + 500));
      if (error) throw new Error(JSON.stringify(error));
    }
  };

  it("BR8: 200 live items block the 201st; deleted ones do not count; a race at the 199th gives at most 201", async () => {
    const wid = big.weddingId;
    const rows = Array.from({ length: 205 }, (_, n) => ({
      wedding_id: wid,
      kind: "item",
      name: `Voce ${n}`,
      ...(n >= 200 ? { deleted_at: new Date().toISOString() } : {}),
    }));
    await batches(rows, (part) => svc().from("gift_items").insert(part));
    const blocked = await addItem(c, item());
    expect(blocked).toMatchObject({
      ok: false,
      code: "limit_reached",
      message: "Hai raggiunto il massimo di 200 voci.",
    });
    const one = (await loadGifts(c)).items.find((i) => i.deletedAt === null)!;
    ok(await removeItem(c, big.founder.id, { id: one.id, version: one.version }));
    // 199 live: two parallel inserts both pass the count (documented: at most 201, no error)
    const race = await Promise.all([
      addItem(c, item({ name: "R1" })),
      addItem(c, item({ name: "R2" })),
    ]);
    expect(race.every((r) => r.ok)).toBe(true);
    const live = (await loadGifts(c)).items.filter((i) => i.deletedAt === null).length;
    expect(live).toBeGreaterThanOrEqual(200);
    expect(live).toBeLessThanOrEqual(201);
  });

  it("BR8, AC9: 1000 live received block the next; 1050 rows are all read, once, in the summary", async () => {
    const wid = big.weddingId;
    const rows = Array.from({ length: 1050 }, (_, n) => ({
      wedding_id: wid,
      giver: `Da ${n}`,
      what: "Busta",
      amount_cents: 100 + n,
      received_on: "2027-09-04",
      ...(n >= 1000 ? { deleted_at: new Date().toISOString() } : {}),
    }));
    await batches(rows, (part) => svc().from("gifts_received").insert(part));
    expect(await addReceived(c, got())).toMatchObject({
      ok: false,
      code: "limit_reached",
      message: "Hai raggiunto il massimo di 1.000 regali ricevuti.",
    });
    const snapshot = await loadGifts(c);
    expect(snapshot.received).toHaveLength(1050);
    expect(new Set(snapshot.received.map((r) => r.id)).size).toBe(1050);
    const sum = giftsSummary(snapshot.items, snapshot.received);
    expect(sum.receivedCount).toBe(1000);
    expect(sum.moneyCents).toBe(
      Array.from({ length: 1000 }, (_, n) => 100 + n).reduce((x, y) => x + y),
    );
  }, 120_000);
});
