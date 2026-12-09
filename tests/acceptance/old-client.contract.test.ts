import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { makePeople, makeTable, sit, world, type World } from "./support/seating";
import { SPOUSES } from "./support/sql";

/**
 * QA T12 (FEAT-2026-010, QA-4, P11, plan "Compatibilita"): the OLD client against the NEW schema. For the
 * minutes between the migration and a rolled-back deploy, the code of R-09 keeps calling the database
 * with the payloads it always sent: no seat, no `skipped`, no spouse. This file sends exactly those
 * calls (PostgREST, a real user JWT) to a NEW wedding, which already has the two spouses and the
 * wedding-party table, and proves the database rules alone keep every one of them safe:
 *  - an old insert / direct `table_id` update / `shape` update works and gets its seat from the trigger;
 *  - the old bulk RPCs, the old undo payload (no `seat`) and the RSVP RPCs skip the spouses, count them
 *    in a key the old reader ignores, and change everything else as before;
 *  - a single action on a spouse is refused with a STABLE code the old code shows as a generic error.
 */

type Row = Record<string, unknown>;
let w: World;
let spouseIds: string[];
let party: string;

beforeAll(async () => {
  w = await world();
  const s = await w.db.from("guests").select("id,spouse").eq("wedding_id", w.wedding.weddingId).not("spouse", "is", null);
  spouseIds = (s.data ?? []).map((r) => r.id);
  party = (
    await w.db.from("guest_tables").select("id").eq("wedding_id", w.wedding.weddingId).eq("spouses", true).single()
  ).data!.id;
}, 60_000);

const spouseState = async () =>
  (
    await w.db
      .from("guests")
      .select("id,first_name,table_id,seat,deleted_at,group_id,version,witness")
      .in("id", spouseIds)
      .order("id")
  ).data;
const rpc = (name: string, args: Record<string, unknown>) =>
  w.a.rpc(name as never, args as never) as PromiseLike<{ data: Row | null; error: { code: string; message: string } | null }>;

describe("the R-09 client on the new schema (QA-4)", () => {
  it("the new wedding has the 2 spouses and the party table the old client knows nothing about", () => {
    expect(spouseIds).toHaveLength(SPOUSES);
  });

  it("an old insert with a `table_id` and no seat works and gets the first free seat (the party table starts at 3)", async () => {
    const table = await makeTable(w, "Vecchio", 4);
    const r = await w.a
      .from("guests")
      .insert({ wedding_id: w.wedding.weddingId, first_name: "Vecchia", last_name: "Prova", category: "adult", table_id: table })
      .select("id,seat")
      .single();
    expect(r.error).toBeNull();
    expect(r.data!.seat).toBe(1);
    const atParty = await w.a
      .from("guests")
      .insert({ wedding_id: w.wedding.weddingId, first_name: "Ospite", last_name: "Prova", category: "adult", table_id: party })
      .select("seat")
      .single();
    expect(atParty.error).toBeNull();
    expect(atParty.data!.seat).toBe(3);
  });

  it("an old direct `table_id` update (assignGuest) on a full table works over the capacity and leaves the person with no seat", async () => {
    const table = await makeTable(w, "Pieno", 2);
    const [a, b, c] = await makePeople(w, 3, "Pieno");
    for (const id of [a!, b!]) expect((await w.a.from("guests").update({ table_id: table }).eq("id", id)).error).toBeNull();
    const over = await w.a.from("guests").update({ table_id: table }).eq("id", c!).select("table_id,seat").single();
    expect(over.error).toBeNull();
    expect(over.data).toEqual({ table_id: table, seat: null });
    // and taking someone off the table (null) never leaves a seat behind
    const off = await w.a.from("guests").update({ table_id: null }).eq("id", a!).select("seat").single();
    expect(off.data!.seat).toBeNull();
  });

  it("an old `shape` update to 'rect' works, and a table with no position is still valid", async () => {
    const table = await makeTable(w, "Forma", 6);
    const r = await w.a.from("guest_tables").update({ shape: "rect" }).eq("id", table).select("shape,pos_x,pos_y").single();
    expect(r.error).toBeNull();
    expect(r.data).toEqual({ shape: "rect", pos_x: null, pos_y: null });
  });

  it("old guests_bulk assign_table with the 2 spouses in the selection: they are skipped and counted, the rest moves", async () => {
    const table = await makeTable(w, "Massa", 30);
    const people = await makePeople(w, 8, "Massa");
    const before = await spouseState();
    const r = await rpc("guests_bulk", { p_ids: [...spouseIds, ...people], p_op: "assign_table", p_target: table });
    expect(r.error).toBeNull();
    // the keys the old reader uses are all there and unchanged
    expect(r.data).toMatchObject({ changed: 8 });
    expect(Array.isArray(r.data!["previous"])).toBe(true);
    expect(r.data!["skipped"]).toBe(SPOUSES); // an added key the old code ignores
    expect(await spouseState()).toEqual(before);
  });

  it("old guests_bulk_undo with a payload WITHOUT `seat` puts people back, skips a spouse, and never fails", async () => {
    const table = await makeTable(w, "Annulla", 30);
    const people = await makePeople(w, 4, "Annulla");
    const moved = await rpc("guests_bulk", { p_ids: people, p_op: "assign_table", p_target: table });
    const previous = (moved.data!["previous"] as Row[]).map(({ id, op, group_id, table_id, deleted }) => ({
      id, op, group_id, table_id, deleted, // the R-09 shape: no `seat`
    }));
    const withSpouse = [...previous, { id: spouseIds[0], op: "assign_table", group_id: null, table_id: null, deleted: false }];
    const before = await spouseState();
    const undone = await rpc("guests_bulk_undo", { p_previous: withSpouse });
    expect(undone.error).toBeNull();
    expect(undone.data).toMatchObject({ restored: 4 });
    expect(await spouseState()).toEqual(before);
    const rows = await w.db.from("guests").select("table_id,seat").in("id", people);
    expect(rows.data!.every((g) => g.table_id === null && g.seat === null)).toBe(true);
  });

  it("old bulk delete and restore with a spouse in the selection: the spouse stays alive and in place", async () => {
    const people = await makePeople(w, 3, "Elimina");
    const before = await spouseState();
    const del = await rpc("guests_bulk", { p_ids: [...spouseIds, ...people], p_op: "delete" });
    expect(del.error).toBeNull();
    expect(del.data).toMatchObject({ changed: 3, skipped: SPOUSES });
    expect(await spouseState()).toEqual(before);
    const res = await rpc("guests_bulk", { p_ids: [...spouseIds, ...people], p_op: "restore" });
    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({ changed: 3 });
  });

  it("old rsvp_create_links, rsvp_mark_presence and rsvp_restore_responses with the spouses in the list", async () => {
    const people = await makePeople(w, 5, "Rsvp");
    const items = [...spouseIds, ...people].map((guest_id) => ({
      link_id: randomUUID(),
      token_hash: `\\x${randomBytes(32).toString("hex")}`,
      guest_id,
    }));
    const links = await rpc("rsvp_create_links", { p_items: items });
    expect(links.error).toBeNull();
    expect((links.data!["created"] as string[]).length).toBe(people.length);
    const forSpouses = await w.db.from("rsvp_links").select("id", { count: "exact", head: true }).in("guest_id", spouseIds);
    expect(forSpouses.count).toBe(0);

    const before = await spouseState();
    const marked = await rpc("rsvp_mark_presence", { p_ids: [...spouseIds, ...people], p_status: "no" });
    expect(marked.error).toBeNull();
    expect((marked.data!["changed"] as unknown[]).length).toBe(people.length);
    expect(marked.data!["skipped"]).toBe(SPOUSES);
    const answers = await w.db.from("rsvp_responses").select("status,source").in("id", spouseIds);
    expect(answers.data).toEqual(Array.from({ length: SPOUSES }, () => ({ status: "yes", source: "couple" })));

    const restored = await rpc("rsvp_restore_responses", {
      p_items: [...(marked.data!["changed"] as unknown[]), ...spouseIds.map((id) => ({ id, previous: null, token: null }))],
    });
    expect(restored.error).toBeNull();
    expect(restored.data).toMatchObject({ restored: people.length, left: SPOUSES });
    expect(await spouseState()).toEqual(before);
  });

  it("the old estimate and RSVP status keep the keys the old code reads", async () => {
    const counts = await rpc("location_estimate_counts", {});
    expect(counts.error).toBeNull();
    expect(counts.data).toHaveProperty("guestList");
    expect(counts.data).toHaveProperty("yes");
    const status = await rpc("rsvp_status", {});
    expect(status.error).toBeNull();
    for (const key of ["expires_on", "links", "resend_guest_ids"]) expect(status.data).toHaveProperty(key);
  });

  it("a single old action on a spouse is refused with a stable code and writes nothing", async () => {
    const before = await spouseState();
    const spouse = spouseIds[0]!;
    const refused = [
      await w.a.from("guests").update({ deleted_at: new Date().toISOString() }).eq("id", spouse),
      await w.a.from("guests").update({ table_id: null }).eq("id", spouse),
      await w.a.from("guests").update({ first_name: "Altro" }).eq("id", spouse),
      await w.a.from("guests").update({ group_id: null, category: "child" }).eq("id", spouse),
    ];
    for (const r of refused) expect(r.error?.message, JSON.stringify(r.error)).toMatch(/^spouse_locked$/);
    const current = await w.db.from("rsvp_responses").select("updated_at").eq("id", spouse).single();
    const answer = await rpc("rsvp_set_response", {
      p_guest_id: spouse, p_status: "no", p_diet: [], p_diet_note: null, p_expected: current.data!.updated_at,
    });
    expect(answer.error?.message).toBe("spouse_presence_locked");
    expect(await spouseState()).toEqual(before);
    // what the old code could always do: notes and preferences of a spouse
    const note = await w.a.from("guests").update({ notes: "Nota finta" }).eq("id", spouse);
    expect(note.error).toBeNull();
  });

  it("the party table cannot be deleted by the old client: `spouses_table_locked`", async () => {
    const r = await w.a.from("guest_tables").delete().eq("id", party);
    const soft = await w.a.from("guest_tables").update({ deleted_at: new Date().toISOString() }).eq("id", party);
    // the hard delete is filtered by RLS (only soft-deleted rows can go): no row, no error; the soft one is the guard's
    expect(r.error).toBeNull();
    expect(soft.error?.message).toBe("spouses_table_locked");
    const still = await w.db.from("guest_tables").select("id,deleted_at,spouses").eq("id", party).single();
    expect(still.data).toMatchObject({ deleted_at: null, spouses: true });
    expect(await sit(w, (await makePeople(w, 1, "Ultimo"))[0]!, party)).toBeUndefined();
  });
});
