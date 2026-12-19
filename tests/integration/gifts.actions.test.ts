import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadGifts, type Db } from "@/features/gifts/data";
import {
  anonClient,
  createWedding,
  serviceClient,
  type TestClient,
  type TestWedding,
} from "../support/supabase";

/**
 * T5: the server actions are the trust boundary. They run for real (zod, session, data layer, RLS)
 * against the local stack; only the cookie client, the clock and `revalidatePath` are replaced.
 */
const state = vi.hoisted(() => ({
  client: null as unknown,
  now: new Date("2027-09-04T10:00:00Z"),
  revalidate: [] as unknown[][],
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("@/lib/clock", () => ({ getNow: async () => state.now }));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => {
    state.revalidate.push(args);
  },
}));

import {
  addItemAction,
  addReceivedAction,
  removeItemAction,
  removeReceivedAction,
  removeReservationAction,
  restoreItemAction,
  restoreReceivedAction,
  restoreReservationAction,
  setPromisedAction,
  setThankedAction,
  setVisibleAction,
  updateItemAction,
  updateReceivedAction,
} from "@/features/gifts/actions";

const UUID = "00000000-0000-4000-8000-000000000000";
const SECRET = "Zedmario-segreto";
const item = (extra: Record<string, unknown> = {}) => ({
  kind: "item",
  name: "Servizio",
  url: null,
  amountCents: 9550,
  notes: null,
  ...extra,
});
const got = (extra: Record<string, unknown> = {}) => ({
  itemId: null,
  giver: "Zia",
  what: "Busta",
  amountCents: null,
  receivedOn: "2027-09-04",
  thankedOn: null,
  notes: null,
  ...extra,
});

function data<T>(result: { ok: boolean }): T {
  expect(result).toMatchObject({ ok: true });
  return (result as unknown as { data: T }).data;
}

describe("gifts server actions", () => {
  let wedding: TestWedding;
  const logs = ["log", "info", "warn", "error", "debug"].map((m) => vi.spyOn(console, m as "log"));

  beforeAll(async () => {
    wedding = await createWedding();
  }, 60_000);

  beforeEach(() => {
    state.client = wedding.founderClient as TestClient;
    state.now = new Date("2027-09-04T10:00:00Z");
    state.revalidate = [];
    for (const spy of logs) spy.mockClear();
  });

  it("AC3: malformed input is refused before the database, with Italian messages and the field", async () => {
    const cases: [unknown, string, string][] = [
      [await addItemAction(item({ name: "   " })), "name", "Scrivi il nome del regalo."],
      [await addItemAction(item({ name: "x".repeat(81) })), "name", ""],
      [
        await addItemAction(item({ url: "ftp://x.test" })),
        "url",
        "Scrivi un indirizzo che inizia con http:// o https://.",
      ],
      [await addItemAction(item({ url: "https://a b.test" })), "url", ""],
      [
        await addItemAction(item({ amountCents: 100_000_000_001 })),
        "amount",
        "Scrivi un importo valido, come 95,50.",
      ],
      [await addItemAction(item({ amountCents: -1 })), "amount", ""],
      [await addItemAction(item({ kind: "robot" })), "kind", "Scegli se è un regalo o una quota."],
      [await addItemAction(item({ notes: "n".repeat(501) })), "notes", ""],
      [await addReceivedAction(got({ giver: " " })), "giver", "Scrivi da chi arriva il regalo."],
      [
        await addReceivedAction(got({ what: null })),
        "what",
        "Scrivi cosa avete ricevuto, per esempio «Busta».",
      ],
      [await addReceivedAction(got({ amountCents: 0 })), "amount", ""],
      [await addReceivedAction(got({ receivedOn: "2027-02-30" })), "receivedOn", ""],
    ];
    for (const [result, field, message] of cases) {
      expect(result).toMatchObject({ ok: false, code: "invalid", field });
      if (message) expect(result).toMatchObject({ message });
      expect((result as { message: string }).message).not.toMatch(/Invalid|expected|Required/);
    }
    for (const bad of [
      await addItemAction(5),
      await updateItemAction({ id: "nope", version: 1, ...item() }),
      await updateItemAction({ id: UUID, version: 0, ...item() }),
      await setPromisedAction({ id: UUID, version: 1, promised: "yes" }),
      await removeItemAction({ id: UUID }),
      await addReceivedAction({ itemId: "x", giver: "A" }),
    ]) {
      expect(bad).toMatchObject({ ok: false, code: "invalid" });
    }
    expect(state.revalidate).toEqual([]);
    expect((await loadGifts(wedding.founderClient as Db)).items).toEqual([]);
  });

  it("AC3, BR1: valid values are trimmed, empty optional text is null; revalidates /regali on success only", async () => {
    const { itemId } = data<{ itemId: string }>(
      await addItemAction(
        item({ name: "  Forno  ", url: "  HTTPS://Shop.test/x ", notes: "  ", amountCents: 0 }),
      ),
    );
    expect(state.revalidate).toEqual([["/regali"]]);
    const row = (await loadGifts(wedding.founderClient as Db)).items.find((i) => i.id === itemId);
    expect(row).toMatchObject({
      name: "Forno",
      url: "HTTPS://Shop.test/x",
      notes: null,
      amountCents: 0,
    });
    state.revalidate = [];
    await addItemAction(item({ name: "" }));
    expect(state.revalidate).toEqual([]);
  });

  it("AC4, AC5, BR5: promise, then a Quota drops it; promisedBy is cleared when not promised", async () => {
    const { itemId } = data<{ itemId: string }>(await addItemAction(item()));
    const p = data<{ version: number }>(
      await setPromisedAction({ id: itemId, version: 1, promised: true, promisedBy: " Anna " }),
    );
    let row = (await loadGifts(wedding.founderClient as Db)).items.find((i) => i.id === itemId);
    expect(row).toMatchObject({ promised: true, promisedBy: "Anna" });
    data(
      await updateItemAction({
        id: itemId,
        version: p.version,
        ...item({ kind: "fund", amountCents: 500_000 }),
      }),
    );
    row = (await loadGifts(wedding.founderClient as Db)).items.find((i) => i.id === itemId);
    expect(row).toMatchObject({ kind: "fund", promised: false, promisedBy: null });
  });

  it("BR2, AC7: today comes from the injected clock in Europe/Rome (day change, DST, leap day)", async () => {
    const at = async (iso: string, date: string) => {
      state.now = new Date(iso);
      return addReceivedAction(got({ receivedOn: date, giver: `G ${iso} ${date}` }));
    };
    // summer time: 23:30 UTC on 30 June is already 1 July in Rome
    expect(await at("2027-06-30T23:30:00Z", "2027-07-01")).toMatchObject({ ok: true });
    expect(await at("2027-06-30T23:30:00Z", "2027-07-02")).toMatchObject({
      ok: false,
      field: "receivedOn",
      message: "Scrivi una data che non sia nel futuro.",
    });
    // winter time: 23:30 UTC on 30 Dec is 31 Dec in Rome (00:30 UTC on 31 Dec is still 31 Dec)
    expect(await at("2027-12-30T23:30:00Z", "2027-12-31")).toMatchObject({ ok: true });
    expect(await at("2027-12-30T23:30:00Z", "2028-01-01")).toMatchObject({ ok: false });
    expect(await at("2027-12-31T00:30:00Z", "2027-12-31")).toMatchObject({ ok: true });
    expect(await at("2027-12-31T00:30:00Z", "2028-01-01")).toMatchObject({ ok: false });
    // leap day
    expect(await at("2028-02-29T12:00:00Z", "2028-02-29")).toMatchObject({ ok: true });
    expect(await at("2028-02-29T12:00:00Z", "2027-02-29")).toMatchObject({ ok: false });
    // today ok, tomorrow refused
    expect(await at("2027-09-04T10:00:00Z", "2027-09-04")).toMatchObject({ ok: true });
    expect(await at("2027-09-04T10:00:00Z", "2027-09-05")).toMatchObject({ ok: false });
  });

  it("AC8: thanked = gift day ok; the day before and the future are refused on the date field", async () => {
    const { receivedId } = data<{ receivedId: string }>(
      await addReceivedAction(got({ giver: "Per ringraziare", receivedOn: "2027-09-02" })),
    );
    const same = await addReceivedAction(
      got({ giver: "Stesso giorno", receivedOn: "2027-09-02", thankedOn: "2027-09-02" }),
    );
    expect(same).toMatchObject({ ok: true });
    expect(
      await addReceivedAction(got({ receivedOn: "2027-09-02", thankedOn: "2027-09-01" })),
    ).toMatchObject({
      ok: false,
      field: "thankedOn",
      message: "La data non può essere prima del giorno del regalo (2 set 2027).",
    });
    // "Cambia data" into the future
    expect(
      await setThankedAction({ id: receivedId, version: 1, thankedOn: "2027-09-05" }),
    ).toMatchObject({
      ok: false,
      code: "invalid",
      field: "thankedOn",
      message: "Scrivi una data che non sia nel futuro.",
    });
    // before the gift day: the CHECK answers, mapped on the field with the gift day
    expect(
      await setThankedAction({ id: receivedId, version: 1, thankedOn: "2027-09-01" }),
    ).toMatchObject({
      ok: false,
      field: "thankedOn",
      message: "La data non può essere prima del giorno del regalo (2 set 2027).",
    });
    data(await setThankedAction({ id: receivedId, version: 1, thankedOn: "2027-09-03" }));
    data(await setThankedAction({ id: receivedId, version: 2, thankedOn: null }));
    // moving the gift date after the thanks (CHECK 23514 mapped)
    data(await setThankedAction({ id: receivedId, version: 3, thankedOn: "2027-09-03" }));
    expect(
      await updateReceivedAction({
        id: receivedId,
        version: 4,
        ...got({ receivedOn: "2027-09-04", thankedOn: "2027-09-03" }),
      }),
    ).toMatchObject({ ok: false, field: "thankedOn" });
  });

  it("AC6, AC10: guard codes reach the caller mapped; delete and Annulla go through the same rules", async () => {
    const { itemId } = data<{ itemId: string }>(
      await addItemAction(item({ name: "Regalo singolo" })),
    );
    const first = data<{ receivedId: string }>(
      await addReceivedAction(got({ itemId, what: null, giver: "Uno" })),
    );
    expect(await addReceivedAction(got({ itemId, what: null, giver: "Due" }))).toMatchObject({
      ok: false,
      code: "item_already_received",
    });
    data(await removeReceivedAction({ id: first.receivedId, version: 1 }));
    data(await addReceivedAction(got({ itemId, what: null, giver: "Due" })));
    expect(await restoreReceivedAction({ id: first.receivedId, version: 2 })).toMatchObject({
      ok: false,
      code: "item_already_received",
      message: "Non posso ripristinarlo: la voce ha già un regalo ricevuto.",
    });
    data(await removeItemAction({ id: itemId, version: 1 }));
    expect(await addReceivedAction(got({ itemId, what: null, giver: "Tre" }))).toMatchObject({
      ok: false,
      code: "item_deleted",
    });
    data(await restoreItemAction({ id: itemId, version: 2 }));
  });

  it("AC11: a stale version is a conflict through the action; a gone row has current null", async () => {
    const { itemId } = data<{ itemId: string }>(
      await addItemAction(item({ name: "Due sessioni" })),
    );
    data(await updateItemAction({ id: itemId, version: 1, ...item({ name: "Cambiato" }) }));
    const stale = await updateItemAction({ id: itemId, version: 1, ...item({ name: "Vecchio" }) });
    expect(stale).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { current: { name: "Cambiato" } },
    });
    expect(await updateItemAction({ id: UUID, version: 1, ...item() })).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { current: null },
    });
  });

  it("AC1, AC10, AC9: switch, remove and restore through the actions (zod, session, revalidate)", async () => {
    const { itemId } = data<{ itemId: string }>(await addItemAction(item({ name: "Prenotabile" })));
    const gid = (
      await wedding.founderClient
        .from("guest_groups")
        .insert({ wedding_id: wedding.weddingId, name: "Famiglia Azione" })
        .select("id")
        .single()
    ).data!.id as string;
    const reserved = await serviceClient()
      .from("gift_reservations")
      .insert({ wedding_id: wedding.weddingId, item_id: itemId, kind: "item", group_id: gid })
      .select("id")
      .single();
    expect(reserved.error).toBeNull();
    const rid = reserved.data!.id as string;

    state.revalidate = [];
    expect(data<{ visible: boolean }>(await setVisibleAction({ visible: true }))).toEqual({
      visible: true,
    });
    expect(state.revalidate).toEqual([["/regali"]]);

    // "Segna promesso" on a reserved Regalo: the loser sees who took it
    expect(
      await setPromisedAction({ id: itemId, version: 1, promised: true, promisedBy: "Zio" }),
    ).toMatchObject({
      ok: false,
      code: "item_reserved",
      message: "L'ha appena prenotato Famiglia Azione.",
    });

    const removed = data<{ itemId: string; groupId: string | null; guestId: string | null }>(
      await removeReservationAction({ id: rid }),
    );
    expect(removed).toMatchObject({ itemId, groupId: gid, guestId: null });
    expect(data(await removeReservationAction({ id: rid }))).toBeNull();
    expect(
      data<{ reservationId: string }>(await restoreReservationAction(removed)).reservationId,
    ).toEqual(expect.any(String));

    state.revalidate = [];
    for (const bad of [
      await setVisibleAction({ visible: "yes" }),
      await removeReservationAction({ id: "x" }),
      await restoreReservationAction({ itemId, groupId: gid, guestId: gid }),
      await restoreReservationAction({ itemId, groupId: null, guestId: null }),
    ]) {
      expect(bad).toMatchObject({ ok: false, code: "invalid" });
    }
    expect(state.revalidate).toEqual([]);

    state.client = anonClient();
    for (const r of [
      await setVisibleAction({ visible: false }),
      await removeReservationAction({ id: rid }),
      await restoreReservationAction(removed),
    ]) {
      expect(r).toMatchObject({ ok: false, code: "session" });
    }
  });

  it("session: without a user the action stops with a fixed message and writes nothing", async () => {
    state.client = anonClient();
    const r = await addItemAction(item({ name: SECRET }));
    expect(r).toMatchObject({ ok: false, code: "session" });
    expect(state.revalidate).toEqual([]);
  });

  it("QA-5 of ADR-0002: no personal value reaches a log or a returned error", async () => {
    const results = [
      await addItemAction(item({ name: SECRET, amountCents: 100_000_000_001 })),
      await addReceivedAction(got({ giver: SECRET, receivedOn: "2099-01-01" })),
      await addReceivedAction(got({ giver: SECRET, itemId: UUID, what: null })),
      await updateItemAction({ id: UUID, version: 1, ...item({ name: SECRET }) }),
    ];
    const seen = JSON.stringify(results) + JSON.stringify(logs.flatMap((s) => s.mock.calls));
    expect(seen).not.toContain(SECRET);
  });

  it("QA-4: the actions and schemas never read the clock themselves (only getNow)", () => {
    for (const file of ["actions.ts", "schemas.ts", "data.ts", "field-labels.ts"]) {
      const source = readFileSync(`src/features/gifts/${file}`, "utf8");
      // allowlist: the two soft-delete stamps in data.ts, whose value the DB trigger ignores (REV-3)
      const lines = source
        .split("\n")
        .filter((line) => /new Date\(|Date\.now\(/.test(line))
        .filter((line) => !line.includes("value ignored: the soft-delete trigger"));
      expect(lines).toEqual([]);
    }
  });
});
