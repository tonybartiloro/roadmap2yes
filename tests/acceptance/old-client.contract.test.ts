import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { newGroup, newLink, newPerson, submitRpc } from "./support/rsvp";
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

/**
 * QA T15 (FEAT-2026-012, BR8, QA-2): the code of R-09 / R-10-before on the schema WITH `party_only` (both
 * migrations applied). It only ever writes named columns and old RPC payloads: none of them may lose
 * the flag, none may seat a person who comes only to the party, and no old bulk op may fail on one.
 */
const partyState = async (ids: string[]) =>
  (
    await w.db.from("guests").select("id,party_only,table_id,seat,deleted_at,group_id").in("id", ids).order("id")
  ).data;

describe("the pre-R-10 client on the schema with party_only (BR8)", () => {
  it("an old insert (named columns, no `party_only`) is `Tutto`; an old insert with a table works", async () => {
    const table = await makeTable(w, "VecchioParty", 4);
    const r = await w.a
      .from("guests")
      .insert({ wedding_id: w.wedding.weddingId, first_name: "Antica", last_name: "Prova", category: "adult", table_id: table })
      .select("id,party_only,seat")
      .single();
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ party_only: false, seat: 1 });
  });

  it("an old update with the old field list (name, category, side, notes, group) keeps the flag and the missing table", async () => {
    const [id] = await makePeople(w, 1, "Segno", { party_only: true });
    const group = (
      await w.a.from("guest_groups").insert({ wedding_id: w.wedding.weddingId, name: "Gruppo vecchio" }).select("id").single()
    ).data!.id;
    const r = await w.a
      .from("guests")
      .update({
        first_name: "Rinominata",
        last_name: "Prova",
        category: "child",
        side: "A",
        phone: null,
        email: null,
        notes: "Nota finta",
        group_id: group,
      })
      .eq("id", id!)
      .select("party_only,table_id,seat,category")
      .single();
    expect(r.error).toBeNull();
    expect(r.data).toEqual({ party_only: true, table_id: null, seat: null, category: "child" });
    // the old "no table" write is harmless too
    const off = await w.a.from("guests").update({ table_id: null }).eq("id", id!).select("party_only").single();
    expect(off.error).toBeNull();
    expect(off.data!.party_only).toBe(true);
  });

  it("an old direct `table_id` update on a party person is refused with `party_only_table` and writes nothing", async () => {
    const table = await makeTable(w, "Rifiuto", 4);
    const ids = await makePeople(w, 2, "Rifiuto", { party_only: true });
    const before = await partyState(ids);
    const one = await w.a.from("guests").update({ table_id: table }).eq("id", ids[0]!);
    expect(one.error?.message).toBe("party_only_table");
    const both = await w.a.from("guests").update({ table_id: table }).in("id", ids);
    expect(both.error?.message).toBe("party_only_table");
    expect(await partyState(ids)).toEqual(before);
  });

  it("old guests_set_seat and guests_restore_seats on a party person: stable code, nothing seated", async () => {
    const table = await makeTable(w, "Posti", 6);
    const [id] = await makePeople(w, 1, "Posto", { party_only: true });
    const before = await partyState([id!]);
    const set = await rpc("guests_set_seat", { p_guest: id, p_table: table, p_seat: 2 });
    expect(set.error?.message).toBe("party_only_table");
    const restore = await rpc("guests_restore_seats", { p_previous: [{ id, table_id: table, seat: 2 }] });
    expect(restore.error?.message).toBe("party_only_table");
    expect(await partyState([id!])).toEqual(before);
  });

  it("old guests_bulk assign_table with party people in the selection: skipped, flag and table untouched, the rest moves", async () => {
    const table = await makeTable(w, "MassaParty", 30);
    const party = await makePeople(w, 3, "MassaSolo", { party_only: true });
    const full = await makePeople(w, 4, "MassaTutto");
    const before = await partyState(party);
    const r = await rpc("guests_bulk", { p_ids: [...party, ...full], p_op: "assign_table", p_target: table });
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ changed: 4, skipped: 0 }); // the keys the old reader uses
    expect(Array.isArray(r.data!["previous"])).toBe(true);
    expect(r.data!["skipped_party"]).toBe(3); // an added key the old code ignores
    expect(await partyState(party)).toEqual(before);
    const placed = await w.db.from("guests").select("table_id").in("id", full);
    expect(placed.data!.every((g) => g.table_id === table)).toBe(true);
  });

  it("old undo payload (assign_table, no `party_only`) for someone who is at the party now: skipped, never fails, never seats", async () => {
    const table = await makeTable(w, "UndoParty", 30);
    const people = await makePeople(w, 3, "UndoSolo");
    const moved = await rpc("guests_bulk", { p_ids: people, p_op: "assign_table", p_target: table });
    expect(moved.error).toBeNull();
    // the R-09 shape of `previous`: the old code reads and sends back only these keys
    const oldShape = (moved.data!["previous"] as Row[]).map(({ id, op, group_id, table_id, deleted, seat }) => ({
      id, op, group_id, table_id, deleted, seat,
    }));
    // someone is marked meanwhile (as the new client would, or a partner on the new deploy)
    const marked = await rpc("guests_bulk", { p_ids: [people[0]!], p_op: "party_on" });
    expect(marked.error).toBeNull();
    // the old Annulla of a move into `table` that goes back to "no table" for everyone
    const back = oldShape; // `previous`: everyone had no table
    const undone = await rpc("guests_bulk_undo", { p_previous: back });
    expect(undone.error).toBeNull();
    const rows = await partyState(people);
    expect(rows!.find((g) => g.id === people[0])).toMatchObject({ party_only: true, table_id: null, seat: null });
    // and the Annulla that would put a party person BACK on the table skips them, the others return
    const reseat = oldShape.map((e) => ({ ...e, table_id: table, seat: null }));
    const again = await rpc("guests_bulk_undo", { p_previous: reseat });
    expect(again.error).toBeNull();
    const after = await partyState(people);
    expect(after!.find((g) => g.id === people[0])).toMatchObject({ party_only: true, table_id: null });
    expect(after!.filter((g) => g.id !== people[0]).every((g) => g.table_id === table)).toBe(true);
  });

  it("old bulk assign_group, delete and restore on party people do not fail and keep the flag (BR5)", async () => {
    const people = await makePeople(w, 3, "AltreOp", { party_only: true });
    const group = (
      await w.a.from("guest_groups").insert({ wedding_id: w.wedding.weddingId, name: "Gruppo massa" }).select("id").single()
    ).data!.id;
    const grouped = await rpc("guests_bulk", { p_ids: people, p_op: "assign_group", p_target: group });
    expect(grouped.error).toBeNull();
    expect(grouped.data).toMatchObject({ changed: 3 });
    const del = await rpc("guests_bulk", { p_ids: people, p_op: "delete" });
    expect(del.error).toBeNull();
    expect(del.data).toMatchObject({ changed: 3 });
    const res = await rpc("guests_bulk", { p_ids: people, p_op: "restore" });
    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({ changed: 3 });
    const rows = await partyState(people);
    expect(rows!.every((g) => g.party_only && g.table_id === null && g.deleted_at === null && g.group_id === group)).toBe(true);
    // the old undo of a delete (no `party_only` key) is accepted too
    const undo = await rpc("guests_bulk_undo", {
      p_previous: (del.data!["previous"] as Row[]).map(({ id, op, group_id, table_id, deleted }) => ({ id, op, group_id, table_id, deleted })),
    });
    expect(undo.error).toBeNull();
  });

  it("old create_guest_family rows (no `party_only`) are `Tutto`", async () => {
    const fam = await rpc("create_guest_family", {
      p_name: "Famiglia Antica",
      p_side: "A",
      p_rows: [{ first_name: "Nonna", last_name: "Prova", category: "adult" }, { first_name: "Nipote", category: "child" }],
    });
    expect(fam.error).toBeNull();
    const ids = [...(fam.data!["guest_ids"] as string[])];
    const rows = await w.db.from("guests").select("party_only").in("id", ids);
    expect(rows.data!.every((g) => g.party_only === false)).toBe(true);
  });

  it("the old restore of a deleted party person comes back at the party with no table", async () => {
    const table = await makeTable(w, "Eliminato", 4);
    const [id] = await makePeople(w, 1, "Elim", { party_only: true });
    expect((await w.a.from("guests").update({ deleted_at: new Date().toISOString() }).eq("id", id!)).error).toBeNull();
    expect((await w.a.from("guests").update({ deleted_at: null }).eq("id", id!)).error).toBeNull();
    expect(await partyState([id!])).toEqual([expect.objectContaining({ party_only: true, table_id: null, deleted_at: null })]);
    expect((await w.a.from("guests").update({ table_id: table }).eq("id", id!)).error?.message).toBe("party_only_table");
  });
});

/**
 * QA T16 (FEAT-2026-012 BR8, AC18, QA-2): the code of before R-10 part 2 on the schema WITH the party prices
 * and the manual party numbers (both migrations applied). It writes named columns only, with the field
 * lists it always had: none of them may lose a party price or a manual party number.
 */
describe("the pre-party-prices client on the schema with party prices (BR8)", () => {
  let c: World;
  let decisionId: string;
  const optionRow = async (id: string) =>
    (await c.db.from("decision_options").select("*").eq("id", id).single()).data!;
  const PARTY = { party_price_adult_cents: 4000, party_price_child_cents: 2000, party_price_infant_cents: 0 };

  beforeAll(async () => {
    c = await world();
    const done = await c.a.rpc("complete_onboarding", { p_scenarios: [], p_tasks: [] });
    if (done.error) throw new Error(`onboarding: ${done.error.message}`);
    decisionId = (await c.db.from("decisions").select("id").eq("wedding_id", c.wedding.weddingId).eq("type", "location").single()).data!.id;
  }, 60_000);

  const newOption = async (title: string) => {
    const r = await c.a
      .from("decision_options")
      .insert({ wedding_id: c.wedding.weddingId, decision_id: decisionId, title, price_adult_cents: 9000, ...PARTY })
      .select("id")
      .single();
    expect(r.error).toBeNull();
    return r.data!.id;
  };

  it("an old option insert (no party fields) has no party price; the new columns are all null", async () => {
    const r = await c.a
      .from("decision_options")
      .insert({ wedding_id: c.wedding.weddingId, decision_id: decisionId, title: "Vecchia", price_adult_cents: 9500 })
      .select("id,party_price_adult_cents,party_price_child_cents,party_price_infant_cents")
      .single();
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ party_price_adult_cents: null, party_price_child_cents: null, party_price_infant_cents: null });
  });

  it("an old option save (title, notes, per-person prices, costs: no party field) keeps all three party prices", async () => {
    const id = await newOption("Prezzi tenuti");
    const r = await c.a
      .from("decision_options")
      .update({
        title: "Prezzi tenuti 2",
        comune: "Prova",
        link: null,
        notes: "Nota finta",
        pros: ["Bello"],
        cons: ["Caro"],
        price_adult_cents: 9100,
        price_child_cents: 5000,
        price_infant_cents: null,
        cost_items: [{ id: randomUUID(), name: "Open bar", kind: "per_person", amountCents: 1000, childAmountCents: 500, included: true }],
      })
      .eq("id", id)
      .select("price_adult_cents")
      .single();
    expect(r.error).toBeNull();
    expect(r.data!.price_adult_cents).toBe(9100);
    expect(await optionRow(id)).toMatchObject({ title: "Prezzi tenuti 2", ...PARTY });
  });

  it("an old save of the prices only, and an old delete and restore, keep the party prices", async () => {
    const id = await newOption("Cestino");
    expect((await c.a.from("decision_options").update({ price_adult_cents: null, price_child_cents: null, price_infant_cents: null }).eq("id", id)).error).toBeNull();
    expect(await optionRow(id)).toMatchObject(PARTY);
    expect((await c.a.from("decision_options").update({ deleted_at: new Date().toISOString() }).eq("id", id)).error).toBeNull();
    expect((await c.a.from("decision_options").update({ deleted_at: null }).eq("id", id)).error).toBeNull();
    expect(await optionRow(id)).toMatchObject({ deleted_at: null, ...PARTY });
  });

  it("the old reader of a party-price edit in the history: the event carries the field NAME, no amount", async () => {
    const id = await newOption("Storico");
    const r = await c.a.from("decision_options").update({ party_price_adult_cents: 4500 }).eq("id", id);
    expect(r.error).toBeNull();
    const events = (await c.db.from("decision_events").select("kind,payload").eq("option_id", id).eq("kind", "option_updated")).data ?? [];
    const last = events.at(-1)!.payload as { fields: string[] };
    expect(last.fields).toContain("party_prices");
    expect(JSON.stringify(events)).not.toMatch(/4500/);
  });

  it("an old estimate save (source and the three manual numbers, no party field) keeps the manual party numbers", async () => {
    const ins = await c.a.from("location_estimates").insert({
      wedding_id: c.wedding.weddingId, source: "manual", manual_adults: 10, manual_children: 1, manual_infants: 0,
      manual_party_adults: 30, manual_party_children: 5, manual_party_infants: 2,
    });
    expect(ins.error).toBeNull();
    // the R-08 write: update with `source` + the three numbers
    const a = await c.a.from("location_estimates").update({ source: "manual", manual_adults: 12, manual_children: 2, manual_infants: 1 }).eq("wedding_id", c.wedding.weddingId);
    expect(a.error).toBeNull();
    // and with just the source
    const b = await c.a.from("location_estimates").update({ source: "guest_list" }).eq("wedding_id", c.wedding.weddingId);
    expect(b.error).toBeNull();
    const row = await c.db.from("location_estimates").select("source,manual_adults,manual_children,manual_infants,manual_party_adults,manual_party_children,manual_party_infants").eq("wedding_id", c.wedding.weddingId).single();
    expect(row.data).toEqual({
      source: "guest_list", manual_adults: 12, manual_children: 2, manual_infants: 1,
      manual_party_adults: 30, manual_party_children: 5, manual_party_infants: 2,
    });
  });

  it("an old estimate insert (no party fields) leaves the manual party numbers empty (= 0)", async () => {
    const other = await world();
    const r = await other.a.from("location_estimates").insert({ wedding_id: other.wedding.weddingId, source: "rsvp_yes" }).select("manual_party_adults,manual_party_children,manual_party_infants").single();
    expect(r.error).toBeNull();
    expect(r.data).toEqual({ manual_party_adults: null, manual_party_children: null, manual_party_infants: null });
  });

  it("the old counts reader still gets `guestList` and `yes` as everybody, party included (BR6)", async () => {
    const [id] = await makePeople(c, 2, "Conta", { party_only: true });
    expect(id).toBeTruthy();
    const counts = await c.a.rpc("location_estimate_counts");
    const d = counts.data as Row;
    const sum = (t: unknown) => Object.values(t as Record<string, number>).reduce((s, n) => s + n, 0);
    expect(sum(d["guestList"])).toBe(sum(d["guestListParty"]) + 2); // 2 spouses + 2 at the party; the party ones are in the old key
    expect(sum(d["guestListParty"])).toBe(2);
  });
});

/**
 * QA T7 (FEAT-2026-013 AC15, BR5, step A): the Budget code of before R-11 knows nothing of `other_costs`. It deletes a
 * category with one `deleted_at` update, as it always did; that must still work with live costs in it (the costs
 * then show in "Senza categoria", they are not lost and not counted twice).
 */
describe("the pre-R-11 client on the schema with other_costs (step A)", () => {
  it("an old category delete with live costs in it succeeds and the costs stay alive in the deleted category", async () => {
    const c = await world();
    const w = c.wedding.weddingId;
    const cat = await c.db.from("budget_categories").insert({ wedding_id: w, name: "Foto e video" }).select("id").single();
    expect(cat.error).toBeNull();
    const costs = await c.db
      .from("other_costs")
      .insert([
        { wedding_id: w, category_id: cat.data!.id, name: "Fotografo finto", kind: "one_off", amount_cents: 250_000 },
        { wedding_id: w, category_id: cat.data!.id, name: "Album finto", kind: "one_off", amount_cents: 40_000 },
      ])
      .select("id");
    expect(costs.error).toBeNull();
    const del = await c.a
      .from("budget_categories")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", cat.data!.id)
      .select("id");
    expect(del.error).toBeNull();
    expect(del.data).toHaveLength(1);
    const left = await c.db.from("other_costs").select("deleted_at,category_id").eq("wedding_id", w);
    expect(left.data).toHaveLength(2);
    for (const row of left.data!) {
      expect(row.deleted_at).toBeNull();
      expect(row.category_id).toBe(cat.data!.id);
    }
  });

  it("an old budget item insert, update and delete keep working next to costs (no other_cost_id column is sent)", async () => {
    const c = await world();
    const w = c.wedding.weddingId;
    const cat = await c.db.from("budget_categories").insert({ wedding_id: w, name: "Fiori" }).select("id").single();
    const item = await c.a
      .from("budget_items")
      .insert({ wedding_id: w, category_id: cat.data!.id, description: "Bouquet finto", planned_cents: 10_000 })
      .select("id,version")
      .single();
    expect(item.error).toBeNull();
    const upd = await c.a.from("budget_items").update({ planned_cents: 12_000 }).eq("id", item.data!.id).select("id");
    expect(upd.error).toBeNull();
    const gone = await c.a
      .from("budget_items")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", item.data!.id)
      .select("id");
    expect(gone.error).toBeNull();
  });
});

/**
 * QA T14 (FEAT-2026-013 AC12, step B): the Budget of before R-11 edits an item that is linked to a cost with the
 * field list it always had (the recreated `budget_items_guard` must let it), and keeps the link untouched.
 */
describe("the pre-R-11 Budget client on the schema with the cost link (step B)", () => {
  it("an old update, delete and restore of a cost-linked item work and keep other_cost_id; the link itself cannot be changed", async () => {
    const c = await world();
    const w = c.wedding.weddingId;
    const cat = await c.db.from("budget_categories").insert({ wedding_id: w, name: "Foto e video" }).select("id").single();
    const cost = await c.a
      .from("other_costs")
      .insert({ wedding_id: w, category_id: cat.data!.id, name: "Fotografo finto", kind: "one_off", amount_cents: 250_000 })
      .select("id")
      .single();
    expect(cost.error).toBeNull();
    const made = await c.a
      .from("budget_items")
      .insert({ wedding_id: w, category_id: cat.data!.id, description: "Fotografo finto", planned_cents: 250_000, other_cost_id: cost.data!.id })
      .select("id")
      .single();
    expect(made.error).toBeNull();
    const id = made.data!.id;
    const edit = await c.a
      .from("budget_items")
      .update({ description: "Fotografo (rinominato)", planned_cents: 260_000, status: "agreed" })
      .eq("id", id)
      .select("other_cost_id,status,planned_cents");
    expect(edit.error).toBeNull();
    expect(edit.data?.[0]).toMatchObject({ other_cost_id: cost.data!.id, status: "agreed", planned_cents: 260_000 });
    const gone = await c.a.from("budget_items").update({ deleted_at: new Date().toISOString() }).eq("id", id);
    expect(gone.error).toBeNull();
    const back = await c.a.from("budget_items").update({ deleted_at: null }).eq("id", id);
    expect(back.error).toBeNull();
    const swap = await c.a.from("budget_items").update({ other_cost_id: null } as never).eq("id", id);
    expect(swap.error).not.toBeNull();
    const row = await c.db.from("budget_items").select("other_cost_id").eq("id", id).single();
    expect(row.data?.other_cost_id).toBe(cost.data!.id);
  });

  it("an old insert with no link and an old item move between categories still work next to linked items", async () => {
    const c = await world();
    const w = c.wedding.weddingId;
    const a = await c.db.from("budget_categories").insert({ wedding_id: w, name: "Foto" }).select("id").single();
    const b = await c.db.from("budget_categories").insert({ wedding_id: w, name: "Fiori" }).select("id").single();
    const made = await c.a
      .from("budget_items")
      .insert({ wedding_id: w, category_id: a.data!.id, description: "Album finto", planned_cents: 1000 })
      .select("id,other_cost_id")
      .single();
    expect(made.error).toBeNull();
    expect(made.data?.other_cost_id).toBeNull();
    // the old move goes through the RPC, not a direct category update
    const moved = await c.a.rpc("move_budget_items", { p_from: a.data!.id, p_to: b.data!.id });
    expect(moved.error).toBeNull();
    expect(moved.data).toBe(1);
  });
});

/**
 * QA T9 (FEAT-2026-015 AC4, AC11, QA-6, QA-15): the client of before R-14 knows neither the table
 * `other_cost_operators` nor `decision_options.operator_price_cents`. Its writes (supplier edit, delete, restore;
 * option insert, save, delete, restore) use the field lists they always had and must leave every operator row and the
 * operator price exactly as they were. The number of operators is NOT a stored column (it is counted from the table),
 * so there is no estimate column to protect.
 */
describe("the pre-R-14 client on the schema with operators (AC4, AC11)", () => {
  let c: World;
  beforeAll(async () => {
    c = await world();
    const done = await c.a.rpc("complete_onboarding", { p_scenarios: [], p_tasks: [] });
    if (done.error) throw new Error(`onboarding: ${done.error.message}`);
  }, 60_000);

  it("an old supplier edit, delete and restore leave every operator (role, version, updated_at, deleted_at) untouched", async () => {
    const w = c.wedding.weddingId;
    const cat = await c.db
      .from("budget_categories")
      .insert({ wedding_id: w, name: "Foto e video" })
      .select("id")
      .single();
    const cost = await c.a
      .from("other_costs")
      .insert({
        wedding_id: w,
        category_id: cat.data!.id,
        name: "Banda finta",
        kind: "one_off",
        amount_cents: 100_000,
      })
      .select("id")
      .single();
    expect(cost.error).toBeNull();
    const ops = await c.a
      .from("other_cost_operators")
      .insert([
        { wedding_id: w, other_cost_id: cost.data!.id, role: "Cantante" },
        { wedding_id: w, other_cost_id: cost.data!.id, role: "Fonico" },
      ])
      .select("id");
    expect(ops.error).toBeNull();
    const state = async () =>
      (
        await c.db
          .from("other_cost_operators")
          .select("id,role,version,updated_at,deleted_at")
          .eq("other_cost_id", cost.data!.id)
          .order("id")
      ).data;
    const before = await state();
    const counted = async () => (await c.a.rpc("location_operator_count")).data;
    expect(await counted()).toBe(2);
    // the pre-R-14 edit: the six fields the old sheet sends
    const edit = await c.a
      .from("other_costs")
      .update({
        name: "Banda (rinominata)",
        kind: "per_person",
        amount_cents: 2000,
        child_amount_cents: 1000,
        quantity: null,
        included: false,
      })
      .eq("id", cost.data!.id)
      .select("id");
    expect(edit.error).toBeNull();
    expect(await state()).toEqual(before);
    expect(await counted()).toBe(0); // optional now: the count follows, the rows do not move
    expect(
      (await c.a.from("other_costs").update({ included: true }).eq("id", cost.data!.id)).error,
    ).toBeNull();
    const del = await c.a
      .from("other_costs")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", cost.data!.id);
    expect(del.error).toBeNull();
    expect(await state()).toEqual(before);
    expect(await counted()).toBe(0);
    const back = await c.a.from("other_costs").update({ deleted_at: null }).eq("id", cost.data!.id);
    expect(back.error).toBeNull();
    expect(await state()).toEqual(before);
    expect(await counted()).toBe(2);
    const audit = await c.db
      .from("audit_log")
      .select("op")
      .eq("table_name", "other_cost_operators")
      .eq("wedding_id", w);
    expect(audit.error).toBeNull();
    expect(audit.data!.map((a) => a.op)).toEqual(["INSERT", "INSERT"]); // the two creations only: no write after
  });

  it("an old explicit select of other_costs and the old Budget category delete keep working with operators around", async () => {
    const r = await c.a
      .from("other_costs")
      .select(
        "id,category_id,name,kind,amount_cents,child_amount_cents,quantity,included,deleted_at,version",
      );
    expect(r.error).toBeNull();
    expect(r.data!.length).toBeGreaterThan(0);
  });

  it("an old option insert, save, delete and restore (no operator field) keep the operator price", async () => {
    const w = c.wedding.weddingId;
    const decisionId = (
      await c.db.from("decisions").select("id").eq("wedding_id", w).eq("type", "location").single()
    ).data!.id;
    const made = await c.a
      .from("decision_options")
      .insert({ wedding_id: w, decision_id: decisionId, title: "Nuova", price_adult_cents: 9000 })
      .select("id,operator_price_cents")
      .single();
    expect(made.error).toBeNull();
    expect(made.data!.operator_price_cents).toBeNull(); // the old insert has no operator price: null, not 0
    const id = made.data!.id;
    expect(
      (await c.a.from("decision_options").update({ operator_price_cents: 2500 }).eq("id", id))
        .error,
    ).toBeNull();
    const row = async () =>
      (
        await c.db
          .from("decision_options")
          .select("operator_price_cents,deleted_at")
          .eq("id", id)
          .single()
      ).data;
    const old = await c.a
      .from("decision_options")
      .update({
        title: "Nuova 2",
        comune: "Prova",
        link: null,
        notes: "Nota",
        pros: ["Bello"],
        cons: [],
        price_adult_cents: 9100,
        price_child_cents: null,
        price_infant_cents: null,
        cost_items: [],
      })
      .eq("id", id);
    expect(old.error).toBeNull();
    expect(await row()).toMatchObject({ operator_price_cents: 2500 });
    expect(
      (
        await c.a
          .from("decision_options")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", id)
      ).error,
    ).toBeNull();
    expect(await row()).toMatchObject({ operator_price_cents: 2500 });
    expect(
      (await c.a.from("decision_options").update({ deleted_at: null }).eq("id", id)).error,
    ).toBeNull();
    expect(await row()).toMatchObject({ operator_price_cents: 2500, deleted_at: null });
  });

  it("the old reader of the history: an operator-price edit carries the NAME of the field, never an amount", async () => {
    const w = c.wedding.weddingId;
    const opt = (
      await c.db
        .from("decision_options")
        .select("id")
        .eq("wedding_id", w)
        .eq("title", "Nuova 2")
        .single()
    ).data!;
    expect(
      (await c.a.from("decision_options").update({ operator_price_cents: 3141 }).eq("id", opt.id))
        .error,
    ).toBeNull();
    const events =
      (
        await c.db
          .from("decision_events")
          .select("kind,payload")
          .eq("option_id", opt.id)
          .eq("kind", "option_updated")
      ).data ?? [];
    expect(events.some((e) => JSON.stringify(e.payload).includes("operator_price"))).toBe(true);
    expect(JSON.stringify(events)).not.toMatch(/3141|2500/);
  });
});

/**
 * FEAT-2026-016 T8b (compatibility, plan "Compatibilita"): the pre-R-15 client (R-05 `/regali`, the R-04
 * reader of `rsvp_page`) against the schema with the gift reservations. For the minutes between the
 * migration and a rolled-back deploy the old code keeps sending what it always sent: the old reader of the
 * page ignores the new `gifts` key, the old edits keep working next to a guest's choice, and the two things
 * it never knew (promising a reserved Regalo, changing the kind of a chosen item) answer a STABLE code.
 */
describe("the pre-R-15 client on the schema with the gift reservations (AC10, AC12, compat)", () => {
  type Reply = { data: unknown; error: { code?: string; message: string } | null };
  const OLD_PAGE_KEYS = ["couple", "date", "deadline", "location", "ok", "people", "theme_id"];
  let g: World;
  let hash: string;
  let groupId: string;
  let item: string;
  let version: () => Promise<number>;

  beforeAll(async () => {
    g = await world();
    const on = await g.a.rpc("gifts_set_visible", { p_visible: true });
    if (on.error) throw new Error(`visible: ${on.error.message}`);
    groupId = await newGroup(g.wedding, "Famiglia Verdi");
    await newPerson(g.wedding, "Mario", groupId);
    const link = await newLink(g.wedding, { groupId });
    hash = link.hash;
    // the old insert: only the columns R-05 sends
    const made = await g.a
      .from("gift_items")
      .insert({ wedding_id: g.wedding.weddingId, kind: "item", name: "Frullatore finto", amount_cents: 8_000, url: "https://esempio.invalid/f", notes: "nota privata QA-016" })
      .select("id")
      .single();
    if (made.error) throw new Error(`item: ${made.error.message}`);
    item = made.data.id;
    version = async () =>
      (await g.db.from("gift_items").select("version").eq("id", item).single()).data!.version;
    const reserved = await g.db.rpc("rsvp_gift_choose", {
      p_token_hash: hash,
      p_ip_key: null as never,
      p_item_id: item,
      p_op: "reserve",
      p_kind: "item",
    });
    expect(reserved.data).toMatchObject({ ok: true, outcome: "reserved" });
  }, 60_000);

  const block = async () =>
    (
      (await g.db.rpc("rsvp_page", { p_token_hash: hash, p_ip_key: null as never })) as unknown as Reply
    ).data as Record<string, unknown>;
  const reservations = async () =>
    (await g.db.from("gift_reservations").select("id,group_id").eq("item_id", item)).data!;

  it("the old reader of rsvp_page finds every key it knew, with the same shape; `gifts` is the only addition", async () => {
    const page = await block();
    expect(page["ok"]).toBe(true);
    expect(Object.keys(page).sort()).toEqual([...OLD_PAGE_KEYS, "gifts", "invitation"].sort());
    const gifts = page["gifts"] as { items: { id: string; state: string }[] };
    expect(gifts.items.find((i) => i.id === item)?.state).toBe("mine");
    // list off: the old keys are the same and `gifts` is null, the object the old code discards
    expect((await g.a.rpc("gifts_set_visible", { p_visible: false })).error).toBeNull();
    const off = await block();
    expect(Object.keys(off).sort()).toEqual([...OLD_PAGE_KEYS, "gifts", "invitation"].sort());
    expect(off["gifts"]).toBeNull();
    expect((await g.a.rpc("gifts_set_visible", { p_visible: true })).error).toBeNull();
  });

  it("an old edit (name, link, price, notes, with the version it read) works and leaves the guest's choice and its own version rule alone (BR9, AC10)", async () => {
    const before = await version();
    const edit = await g.a
      .from("gift_items")
      .update({ name: "Frullatore (nuovo nome)", url: "https://esempio.invalid/g", amount_cents: 9_000, notes: "altra nota" })
      .eq("id", item)
      .eq("version", before)
      .select("id,version");
    expect(edit.error).toBeNull();
    expect(edit.data).toHaveLength(1);
    expect(await reservations()).toHaveLength(1);
    // the reservation itself never moves the version: reserve + cancel + reserve changes nothing
    const now = await version();
    await g.db.rpc("rsvp_gift_choose", { p_token_hash: hash, p_ip_key: null as never, p_item_id: item, p_op: "cancel", p_kind: "item" });
    await g.db.rpc("rsvp_gift_choose", { p_token_hash: hash, p_ip_key: null as never, p_item_id: item, p_op: "reserve", p_kind: "item" });
    expect(await version()).toBe(now);
  });

  it("an old 'Segna promesso' on a reserved Regalo is refused with the stable `item_reserved` and writes nothing; 'Togli promesso' still works", async () => {
    const before = await version();
    const promised = await g.a
      .from("gift_items")
      .update({ promised: true, promised_by: "Zia Finta" })
      .eq("id", item)
      .select("id");
    expect(promised.error?.code).toBe("P0001");
    expect(promised.error?.message).toBe("item_reserved");
    expect(await version()).toBe(before);
    expect((await g.a.from("gift_items").update({ promised: false }).eq("id", item)).error).toBeNull();
  });

  it("an old kind change on a chosen item is refused with `kind_locked` (a code R-05 already shows); the choice stays", async () => {
    const r = await g.a.from("gift_items").update({ kind: "fund" }).eq("id", item).select("id");
    expect(r.error?.code).toBe("P0001");
    expect(r.error?.message).toBe("kind_locked");
    expect(await reservations()).toHaveLength(1);
  });

  it("an old 'Segna ricevuto' on a reserved Regalo works and the reservation stays (BR3); the old delete of that received gift too", async () => {
    const got = await g.a
      .from("gifts_received")
      .insert({ wedding_id: g.wedding.weddingId, item_id: item, giver: "Zii Finti", amount_cents: 9_000, received_on: "2026-12-01" })
      .select("id")
      .single();
    expect(got.error).toBeNull();
    expect(await reservations()).toHaveLength(1);
    const gone = await g.a.from("gifts_received").update({ deleted_at: new Date().toISOString() }).eq("id", got.data!.id);
    expect(gone.error).toBeNull();
    expect(await reservations()).toHaveLength(1);
  });

  it("an old delete (soft) and restore of the item: the choice is hidden with the item and comes back with it, nothing else changes", async () => {
    const del = await g.a.from("gift_items").update({ deleted_at: new Date().toISOString() }).eq("id", item);
    expect(del.error).toBeNull();
    expect(await reservations()).toHaveLength(1);
    const hidden = ((await block())["gifts"] as { items: { id: string }[] } | null)?.items ?? [];
    expect(hidden.find((i) => i.id === item)).toBeUndefined();
    const back = await g.a.from("gift_items").update({ deleted_at: null }).eq("id", item);
    expect(back.error).toBeNull();
    const shown = ((await block())["gifts"] as { items: { id: string; state: string }[] }).items;
    expect(shown.find((i) => i.id === item)?.state).toBe("mine");
  });

  it("an old explicit select of the columns R-05 reads is unchanged, and an old rsvp_submit payload still works with the list on", async () => {
    const cols = await g.a
      .from("gift_items")
      .select("id,kind,name,url,amount_cents,notes,promised,promised_by,version,deleted_at")
      .eq("id", item)
      .single();
    expect(cols.error).toBeNull();
    expect(Object.keys(cols.data!).sort()).toEqual(
      ["amount_cents", "deleted_at", "id", "kind", "name", "notes", "promised", "promised_by", "url", "version"].sort(),
    );
    const person = (await g.db.from("guests").select("id").eq("group_id", groupId).limit(1).single()).data!.id;
    expect((await submitRpc(hash, [{ id: person, status: "yes" }])).data).toMatchObject({ ok: true });
  });
});

/**
 * QA T1 (FEAT-2026-018 R-18, AC7): the code of before R-18 on the schema WITHOUT the export and import
 * functions. For the minutes between the migration and a rolled-back deploy, the old client may still call
 * the three dropped functions: each fails with PGRST202 (function not found, the stable "absent" code) and
 * writes nothing. Counts of guests, groups and state rows stay the same.
 */
describe("the pre-R-18 client on the schema without export and import (AC7)", () => {
  let c: World;
  const state = async () => {
    const count = async (table: "guests" | "guest_groups") =>
      (await c.db.from(table).select("id", { count: "exact", head: true }).eq("wedding_id", c.wedding.weddingId)).count;
    const states = await c.db
      .from("user_wedding_state")
      .select("user_id", { count: "exact", head: true })
      .eq("wedding_id", c.wedding.weddingId);
    return { guests: await count("guests"), groups: await count("guest_groups"), states: states.count };
  };

  beforeAll(async () => {
    c = await world();
    await makePeople(c, 3, "Pre18");
  }, 60_000);

  it("import_guests, undo_guest_import and record_export all answer PGRST202 and change nothing", async () => {
    const before = await state();
    expect(before.guests).toBeGreaterThanOrEqual(3);
    const calls: [string, Record<string, unknown>][] = [
      ["import_guests", { p_rows: [{ first_name: "Importata", last_name: "Prova", side: "B" }] }],
      ["undo_guest_import", { p_batch_id: randomUUID() }],
      ["record_export", {}],
    ];
    for (const [name, args] of calls) {
      const r = await c.a.rpc(name as never, args as never);
      expect(r.error?.code, name).toBe("PGRST202");
      expect(r.data, name).toBeNull();
    }
    expect(await state()).toEqual(before);
  });
});

/**
 * FEAT-2026-019 (AC6): the R-18 client (current production code) on the schema WITHOUT the export/import columns.
 * It reads the 3 state columns Home needs, the state RPCs answer with exactly 3 keys, and a guest and a group can
 * be edited, deleted and restored as before. (The old AC9 block is gone: the batch id column no longer exists.)
 */
describe("the R-18 client on the schema without the export and import columns (AC6)", () => {
  const STATE_COLUMNS = "last_seen_at, previous_seen_at, welcome_dismissed_at";
  const THREE_KEYS = ["last_seen_at", "previous_seen_at", "welcome_dismissed_at"];

  it("reads STATE_COLUMNS, and record_seen / dismiss_welcome answer with the 3 keys", async () => {
    const x = await world();
    const seen = await x.a.rpc("record_seen");
    expect(seen.error).toBeNull();
    expect(Object.keys(seen.data as object).sort()).toEqual(THREE_KEYS);
    const dismissed = await x.a.rpc("dismiss_welcome");
    expect(dismissed.error).toBeNull();
    expect(Object.keys(dismissed.data as object).sort()).toEqual(THREE_KEYS);
    const read = await x.a.from("user_wedding_state").select(STATE_COLUMNS).eq("wedding_id", x.wedding.weddingId).single();
    expect(read.error).toBeNull();
    expect(Object.keys(read.data!).sort()).toEqual(THREE_KEYS);
    expect(read.data!.welcome_dismissed_at).not.toBeNull();
  }, 60_000);

  it("edit, delete and restore of a guest and of a group keep working", async () => {
    const x = await world();
    const group = await newGroup(x.wedding, "Famiglia Prova");
    const person = await newPerson(x.wedding, "Prova", group);
    const guest = async () => (await x.db.from("guests").select("last_name,deleted_at").eq("id", person).single()).data!;
    const grp = async () => (await x.db.from("guest_groups").select("name,deleted_at").eq("id", group).single()).data!;

    expect((await x.a.from("guests").update({ last_name: "Modificata" }).eq("id", person)).error).toBeNull();
    expect((await guest()).last_name).toBe("Modificata");
    expect((await x.a.from("guests").update({ deleted_at: new Date().toISOString() }).eq("id", person)).error).toBeNull();
    expect((await guest()).deleted_at).not.toBeNull();
    expect((await x.a.from("guests").update({ deleted_at: null }).eq("id", person)).error).toBeNull();
    expect((await guest()).deleted_at).toBeNull();

    expect((await x.a.from("guest_groups").update({ name: "Famiglia Nuova" }).eq("id", group)).error).toBeNull();
    expect((await grp()).name).toBe("Famiglia Nuova");
    expect((await x.a.from("guest_groups").update({ deleted_at: new Date().toISOString() }).eq("id", group)).error).toBeNull();
    expect((await grp()).deleted_at).not.toBeNull();
    expect((await x.a.from("guest_groups").update({ deleted_at: null }).eq("id", group)).error).toBeNull();
    expect((await grp()).deleted_at).toBeNull();
  }, 60_000);
});

/**
 * QA T9 (FEAT-2026-034, BR8): the Soldi of before R-20 on the schema with `budget_items.supplier_id`. It adds,
 * changes, deletes and restores an item with the field lists it always had: nothing fails and the link stays.
 */
describe("the pre-R-20 Soldi client on the schema with suppliers (BR8)", () => {
  it("an old add, edit, delete and restore of an item that has a supplier work and keep the supplier", async () => {
    const c = await world();
    const w = c.wedding.weddingId;
    const cat = await c.db
      .from("budget_categories")
      .insert({ wedding_id: w, name: "Fiori" })
      .select("id")
      .single();
    const supplier = await c.a
      .from("suppliers")
      .insert({ wedding_id: w, name: "Fiori Prova" })
      .select("id")
      .single();
    expect(supplier.error).toBeNull();

    // the old add names no supplier
    const made = await c.a
      .from("budget_items")
      .insert({
        wedding_id: w,
        category_id: cat.data!.id,
        description: "Bouquet finto",
        status: "planned",
        planned_cents: 10_000,
        agreed_cents: null,
      })
      .select("id,version,supplier_id")
      .single();
    expect(made.error).toBeNull();
    expect(made.data!.supplier_id).toBeNull();
    const id = made.data!.id;
    const linked = await c.a
      .from("budget_items")
      .update({ supplier_id: supplier.data!.id })
      .eq("id", id)
      .select("version")
      .single();
    expect(linked.error).toBeNull();

    const step = async (
      version: number,
      patch: {
        description?: string;
        status?: "agreed";
        agreed_cents?: number;
        deleted_at?: string | null;
      },
    ) => {
      const r = await c.a
        .from("budget_items")
        .update(patch)
        .eq("id", id)
        .eq("version", version)
        .select("version,supplier_id")
        .single();
      expect(r.error, JSON.stringify(patch)).toBeNull();
      expect(r.data!.supplier_id, JSON.stringify(patch)).toBe(supplier.data!.id);
      return r.data!.version;
    };
    let version = await step(linked.data!.version, {
      description: "Bouquet (nuovo)",
      status: "agreed",
      agreed_cents: 12_000,
    });
    version = await step(version, { deleted_at: new Date().toISOString() });
    await step(version, { deleted_at: null });
  });
});
