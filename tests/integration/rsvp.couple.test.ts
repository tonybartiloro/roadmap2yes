import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareExport } from "@/features/export/data";
import type { Db } from "@/features/guests/data";
import {
  dismissDateNotice,
  loadRsvp,
  markPresence,
  restoreResponses,
  setDeadline,
  setResponse,
} from "@/features/rsvp/data";
import { restoreChunks, restoreItemsOf, type MarkChanged } from "@/features/rsvp/view";
import {
  addPartnerB,
  createUser,
  createWedding,
  serviceClient,
  signInAs,
  type TestWedding,
} from "../support/supabase";
import { SPOUSES, existingWedding } from "../acceptance/support/sql";

/**
 * T11: the couple side of the answers, the deadline and the date notice against the REAL local
 * stack (guests/write enforced by the database, token as an opaque string, batches, Annulla in
 * chunks). The action layer runs for real too; only the cookie client and `revalidatePath` change.
 */
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import {
  dismissDateNoticeAction,
  markPresenceAction,
  restoreResponsesAction,
  setResponseAction,
} from "@/features/rsvp/actions";

const NOW = new Date("2027-01-10T10:00:00Z");
const MB = 1024 * 1024;
const CANARY = "canarino-nocciole-segreto";

async function addGuests(wedding: TestWedding, count: number, tag: string): Promise<string[]> {
  const ids: string[] = [];
  for (let from = 0; from < count; from += 500) {
    const rows = Array.from({ length: Math.min(500, count - from) }, (_, i) => ({
      wedding_id: wedding.weddingId,
      first_name: `${tag}${from + i}`,
    }));
    const inserted = await serviceClient().from("guests").insert(rows).select("id");
    if (inserted.error) throw new Error("insert guests");
    ids.push(...inserted.data.map((r) => r.id));
  }
  return ids;
}

/** The `changed` list of a successful "Segna presenza" (the test fails loudly otherwise). */
function changedOf(result: unknown): MarkChanged[] {
  const r = result as { ok: boolean; data?: { changed: MarkChanged[] } };
  if (!r.ok || !r.data) throw new Error("markPresence did not succeed");
  return r.data.changed;
}

async function answers(db: Db) {
  return new Map((await loadRsvp(db, NOW))!.responses.map((r) => [r.guestId, r]));
}

describe("rsvp couple side: answers", () => {
  let wedding: TestWedding;
  let db: Db;
  let partner: Db;
  let family: Db;
  let ids: string[];
  const logs = (["log", "info", "warn", "error", "debug"] as const).map((l) =>
    vi.spyOn(console, l),
  );

  beforeAll(async () => {
    wedding = await createWedding();
    db = wedding.founderClient as unknown as Db;
    partner = (await addPartnerB(wedding)).client as unknown as Db;
    const fam = await createUser();
    await serviceClient()
      .from("memberships")
      .insert({ wedding_id: wedding.weddingId, user_id: fam.id, role: "family" });
    family = (await signInAs(fam)) as unknown as Db;
    ids = await addGuests(wedding, 12, "Pers");
  }, 60_000);

  beforeEach(() => {
    state.client = wedding.founderClient;
    for (const spy of logs) spy.mockClear();
  });
  afterEach(() => {
    expect(JSON.stringify(logs.flatMap((s) => s.mock.calls))).not.toContain(CANARY);
  });

  it("every write is forbidden without guests/write and changes nothing", async () => {
    const denied = { ok: false, code: "forbidden" };
    expect(
      await setResponse(family, {
        guestId: ids[0]!,
        status: "yes",
        diet: [],
        dietNote: null,
        expected: null,
      }),
    ).toMatchObject(denied);
    expect(await markPresence(family, { ids: [ids[0]!], status: "yes" })).toMatchObject(denied);
    expect(
      await restoreResponses(family, { items: [{ id: ids[0]!, token: null, previous: null }] }),
    ).toMatchObject(denied);
    expect(
      await setDeadline(family, { until: "2027-06-12", expectedVersion: 0, now: NOW }),
    ).toMatchObject(denied);
    expect(await dismissDateNotice(family, { chosenAt: NOW.toISOString() })).toMatchObject(denied);
    // nothing written: only the answers the spouses have from the start (M2)
    const left = (await loadRsvp(db, NOW))!.responses;
    expect(left).toHaveLength(SPOUSES);
    expect(left.every((r) => r.status === "yes" && r.source === "couple")).toBe(true);
  });

  it("token round trip: loadRsvp -> setResponse with that string is no conflict, after another write it is", async () => {
    const first = await setResponse(db, {
      guestId: ids[0]!,
      status: "yes",
      diet: ["vegan"],
      dietNote: CANARY,
      expected: null,
    });
    expect(first).toMatchObject({ ok: true, data: { changed: true, previous: null } });
    const written = first.ok ? first.data.response! : null;
    expect(written).toMatchObject({ source: "couple", status: "yes", diet: ["vegan"] });

    const read = (await answers(db)).get(ids[0]!)!;
    expect(read).toMatchObject({ source: "couple", dietNote: CANARY });
    // the string the database sent, to the character (microseconds included)
    expect(read.updatedAt).toBe(written!.updated_at);

    const second = await setResponse(partner, {
      guestId: ids[0]!,
      status: "no",
      diet: [],
      dietNote: null,
      expected: read.updatedAt!,
    });
    expect(second).toMatchObject({ ok: true, data: { changed: true } });

    // the guest answers meanwhile (service role = no auth.uid(): origin "guest")
    await serviceClient().from("rsvp_responses").update({ status: "yes" }).eq("id", ids[0]!);
    const stale = await setResponse(db, {
      guestId: ids[0]!,
      status: "no",
      diet: [],
      dietNote: null,
      expected: read.updatedAt!,
    });
    expect(stale).toMatchObject({
      ok: false,
      code: "conflict",
      current: { status: "yes", source: "guest" },
    });
    const mine = await answers(db);
    expect(mine.get(ids[0]!)!.status).toBe("yes");
    // "Salva comunque": the current token
    const current = (stale as { current: { updated_at: string } }).current;
    expect(
      await setResponse(db, {
        guestId: ids[0]!,
        status: "no",
        diet: [],
        dietNote: null,
        expected: current.updated_at,
      }),
    ).toMatchObject({ ok: true, data: { changed: true } });
    // "In attesa" removes the row; a business error keeps its code
    const gone = await setResponse(db, {
      guestId: ids[0]!,
      status: null,
      diet: [],
      dietNote: null,
      expected: (await answers(db)).get(ids[0]!)!.updatedAt!,
    });
    expect(gone).toMatchObject({ ok: true, data: { changed: true, response: null } });
    expect(
      await setResponse(db, {
        guestId: ids[0]!,
        status: "no",
        diet: ["vegan"],
        dietNote: null,
        expected: null,
      }),
    ).toMatchObject({ ok: false, code: "invalid_response" });
  });

  it("mark -> restore puts back status, preferences, origin and date, as the same strings", async () => {
    const [a, b, c] = [ids[1]!, ids[2]!, ids[3]!];
    // a: answered by the guest (yes, vegan); b: answered no; c: nothing
    await serviceClient()
      .from("rsvp_responses")
      .insert([
        { id: a, wedding_id: wedding.weddingId, status: "yes", diet: ["vegan"], diet_note: CANARY },
        { id: b, wedding_id: wedding.weddingId, status: "no", diet: [] },
      ]);
    const before = await answers(db);
    const marked = await markPresence(db, { ids: [a, b, c, ids[4]!], status: "no" });
    expect(marked).toMatchObject({ ok: true, data: { unchanged: 1, skipped: 0 } }); // b already no (BR8)
    const changed = changedOf(marked);
    expect(changed.map((x) => x.id).sort()).toEqual([a, c, ids[4]!].sort());
    const now = await answers(db);
    expect(now.get(a)).toMatchObject({ status: "no", diet: [], dietNote: null, source: "couple" });
    expect(now.get(b)).toEqual(before.get(b)); // untouched: origin and date stay

    const items = restoreItemsOf(changed as never);
    expect(await restoreResponses(db, { items })).toEqual({
      ok: true,
      data: { restored: 3, left: 0, leftSpouses: 0 },
    });
    const after = await answers(db);
    expect(after.get(a)).toMatchObject({
      status: "yes",
      diet: ["vegan"],
      dietNote: CANARY,
      source: "guest",
      answeredAt: before.get(a)!.answeredAt,
    });
    expect(after.has(c)).toBe(false);
    // a second Annulla finds other tokens: nothing is touched
    expect(await restoreResponses(db, { items })).toEqual({
      ok: true,
      data: { restored: 0, left: 3, leftSpouses: 0 },
    });
  });

  it("restore leaves who changed meanwhile and counts them in `left` (BR7)", async () => {
    const [x, y] = [ids[5]!, ids[6]!];
    const marked = await markPresence(db, { ids: [x, y], status: "yes" });
    const changed = changedOf(marked);
    await serviceClient().from("rsvp_responses").update({ status: "no" }).eq("id", x);
    expect(await restoreResponses(db, { items: restoreItemsOf(changed) })).toEqual({
      ok: true,
      data: { restored: 1, left: 1, leftSpouses: 0 },
    });
    const now = await answers(db);
    expect(now.get(x)!.status).toBe("no");
    expect(now.has(y)).toBe(false);
  });

  it("a deleted, foreign or unknown id is `skipped`, not an error", async () => {
    const other = await createWedding();
    const [foreign] = await addGuests(other, 1, "Altro");
    const result = await markPresence(db, {
      ids: [foreign!, "00000000-0000-4000-8000-0000000000ff"],
      status: "yes",
    });
    expect(result).toEqual({
      ok: true,
      data: { changed: [], unchanged: 0, skipped: 2, skippedSpouses: 0 },
    });
  });

  it("the actions validate the shape, never pass an invalid payload on, and log no note", async () => {
    expect(
      await setResponseAction({
        guestId: "x",
        status: "yes",
        diet: [],
        dietNote: null,
        expected: null,
      }),
    ).toMatchObject({ ok: false, code: "invalid" });
    expect(
      await setResponseAction({
        guestId: ids[7]!,
        status: "maybe",
        diet: [],
        dietNote: null,
        expected: null,
      }),
    ).toMatchObject({ code: "invalid" });
    expect(await restoreResponsesAction({ items: [] })).toMatchObject({ code: "invalid" });
    expect(await markPresenceAction({ ids: [], status: "yes" })).toMatchObject({ code: "invalid" });
    expect(await dismissDateNoticeAction({ chosenAt: "not a date" })).toMatchObject({
      code: "invalid",
    });

    const set = await setResponseAction({
      guestId: ids[7]!,
      status: "yes",
      diet: ["vegan"],
      dietNote: CANARY,
      expected: null,
    });
    expect(set).toMatchObject({ ok: true });
    const marked = await markPresenceAction({ ids: [ids[7]!, ids[8]!], status: "no" });
    expect(marked).toMatchObject({ ok: true, data: { unchanged: 0 } });
    const changed = changedOf(marked);
    expect(await restoreResponsesAction({ items: restoreItemsOf(changed) })).toEqual({
      ok: true,
      data: { restored: 2, left: 0, leftSpouses: 0 },
    });
    state.client = family;
    expect(await markPresenceAction({ ids: [ids[7]!], status: "no" })).toMatchObject({
      ok: false,
      code: "forbidden",
    });
  });
});

describe("rsvp couple side: volumes", () => {
  let wedding: TestWedding;
  let db: Db;
  let ids: string[];

  beforeAll(async () => {
    // the volume paths are about the people added here: a wedding as before M2 (no spouses)
    wedding = await createWedding();
    existingWedding(wedding.weddingId);
    db = wedding.founderClient as unknown as Db;
    ids = await addGuests(wedding, 5000, "Massa");
  }, 120_000);

  const count = async () =>
    (
      await serviceClient()
        .from("rsvp_responses")
        .select("id", { count: "exact", head: true })
        .eq("wedding_id", wedding.weddingId)
    ).count;

  /** `db` whose n-th `rsvp_mark_presence` call runs `onCall` and then fails. */
  function failingOn(n: number, onCall: () => Promise<void>): Db {
    let calls = 0;
    return new Proxy(db, {
      get(target, prop, receiver) {
        if (prop !== "rpc") return Reflect.get(target, prop, receiver);
        return async (name: string, args: never) => {
          if (name === "rsvp_mark_presence" && ++calls === n) {
            await onCall();
            return { data: null, error: { code: "XX000", message: "boom" } };
          }
          return (target.rpc as (a: string, b: never) => unknown)(name, args);
        };
      },
    });
  }

  it("2500 people: batches 1000/1000/500 in the database", async () => {
    const result = await markPresence(db, { ids: ids.slice(0, 2500), status: "yes" });
    expect(result).toMatchObject({ ok: true, data: { unchanged: 0, skipped: 0 } });
    expect(changedOf(result)).toHaveLength(2500);
    expect(await count()).toBe(2500);
    // clean up through the real Annulla
    const items = restoreItemsOf(changedOf(result));
    expect(await restoreResponses(db, { items: items.slice(0, 1000) })).toMatchObject({
      data: { restored: 1000 },
    });
    expect(await restoreResponses(db, { items: items.slice(1000, 2000) })).toMatchObject({
      data: { restored: 1000 },
    });
    expect(await restoreResponses(db, { items: items.slice(2000) })).toMatchObject({
      data: { restored: 500 },
    });
    expect(await count()).toBe(0);
  }, 120_000);

  it("a failing second batch rolls the first back (state as before)", async () => {
    const result = await markPresence(
      failingOn(2, async () => undefined),
      { ids: ids.slice(0, 2500), status: "yes" },
    );
    expect(result).toMatchObject({ ok: false, code: "unknown" });
    expect(await count()).toBe(0);
  }, 120_000);

  it("a failing second batch with a row changed meanwhile: rollback incomplete = partial", async () => {
    const result = await markPresence(
      failingOn(2, async () => {
        await serviceClient().from("rsvp_responses").update({ status: "no" }).eq("id", ids[0]!);
      }),
      { ids: ids.slice(0, 2500), status: "yes" },
    );
    expect(result).toMatchObject({ ok: false, code: "partial" });
    expect(await count()).toBe(1); // only the row somebody else changed is left
    await serviceClient().from("rsvp_responses").delete().eq("wedding_id", wedding.weddingId);
  }, 120_000);

  it("Annulla of 5000 in 5 chunks of 1000: restored and left add up", async () => {
    const marked = await markPresence(db, { ids, status: "yes" });
    const changed = changedOf(marked);
    expect(changed).toHaveLength(5000);
    const hand = [10, 1500, 2999, 4000, 4999];
    for (const i of hand) {
      await serviceClient().from("rsvp_responses").update({ status: "no" }).eq("id", ids[i]!);
    }
    const chunks = restoreChunks(restoreItemsOf(changed));
    expect(chunks.map((c) => c.length)).toEqual([1000, 1000, 1000, 1000, 1000]);
    let restored = 0;
    let left = 0;
    for (const part of chunks) {
      const r = await restoreResponses(db, { items: part });
      expect(r.ok).toBe(true);
      if (r.ok) {
        restored += r.data.restored;
        left += r.data.left;
      }
    }
    expect({ restored, left }).toEqual({ restored: 4995, left: 5 });
    expect(await count()).toBe(5);
    await serviceClient().from("rsvp_responses").delete().eq("wedding_id", wedding.weddingId);
  }, 180_000);

  it("1000 answers with 200-emoji notes: the Annulla body is measured and split under 1 MB (QA-29)", async () => {
    const emoji = "😀".repeat(200);
    const rows = ids.slice(0, 1000).map((id) => ({
      id,
      wedding_id: wedding.weddingId,
      status: "yes",
      diet: ["vegan", "gluten_free"],
      diet_note: emoji,
    }));
    for (let from = 0; from < rows.length; from += 500) {
      expect(
        (
          await serviceClient()
            .from("rsvp_responses")
            .insert(rows.slice(from, from + 500))
        ).error,
      ).toBeNull();
    }
    const marked = await markPresence(db, { ids: ids.slice(0, 1000), status: "no" });
    const items = restoreItemsOf(changedOf(marked));
    const bytes = (part: unknown[]) =>
      new TextEncoder().encode(JSON.stringify({ items: part })).length;
    expect(bytes(items)).toBeGreaterThan(800 * 1024); // one call of 1000 would be too close to 1 MB
    const chunks = restoreChunks(items);
    expect(chunks.map((c) => c.length)).toEqual([500, 500]);
    for (const part of chunks) expect(bytes(part)).toBeLessThan(MB);
    for (const part of chunks) {
      expect(await restoreResponses(db, { items: part })).toMatchObject({
        ok: true,
        data: { restored: 500, left: 0, leftSpouses: 0 },
      });
    }
    const back = await serviceClient()
      .from("rsvp_responses")
      .select("diet_note")
      .eq("id", ids[999]!)
      .single();
    expect(back.data?.diet_note).toBe(emoji);
    await serviceClient().from("rsvp_responses").delete().eq("wedding_id", wedding.weddingId);
  }, 180_000);
});

describe("rsvp couple side: deadline, date notice, export, old schema", () => {
  let wedding: TestWedding;
  let db: Db;

  beforeAll(async () => {
    wedding = await createWedding();
    db = wedding.founderClient as unknown as Db;
  }, 60_000);

  it("deadline: set, read back with the server clock, conflict, past, remove; and the JSON export carries it", async () => {
    const empty = (await loadRsvp(db, NOW))!;
    expect(empty).toMatchObject({ writesReady: true, responsesUntil: null, deadlineClosed: false });
    const set = await setDeadline(db, {
      until: "2027-06-12",
      expectedVersion: empty.deadlineVersion!,
      now: NOW,
    });
    expect(set).toMatchObject({ ok: true, data: { responsesUntil: "2027-06-12" } });
    const open = (await loadRsvp(db, NOW))!;
    expect(open).toMatchObject({ responsesUntil: "2027-06-12", deadlineClosed: false });
    expect(open.deadlineVersion).toBe((set as { data: { version: number } }).data.version);
    // the same day, 23:59 Rome = open; the next day Rome 00:00 = closed (summer time, p_now decides)
    expect((await loadRsvp(db, new Date("2027-06-12T21:59:59Z")))!.deadlineClosed).toBe(false);
    expect((await loadRsvp(db, new Date("2027-06-12T22:00:00Z")))!.deadlineClosed).toBe(true);

    expect(
      await setDeadline(db, {
        until: "2027-07-01",
        expectedVersion: empty.deadlineVersion!,
        now: NOW,
      }),
    ).toMatchObject({ ok: false, code: "deadline_changed" });
    expect(
      await setDeadline(db, {
        until: "2027-01-09",
        expectedVersion: open.deadlineVersion!,
        now: NOW,
      }),
    ).toMatchObject({ ok: false, code: "deadline_past" });

    const bundle = await prepareExport(db, NOW);
    expect(bundle.ok && JSON.parse(bundle.bundle.json).rsvpSettings).toEqual({
      responsesUntil: "2027-06-12",
    });

    const removed = await setDeadline(db, {
      until: null,
      expectedVersion: open.deadlineVersion!,
      now: NOW,
    });
    expect(removed).toMatchObject({ ok: true, data: { responsesUntil: null } });
    expect((await loadRsvp(db, NOW))!.responsesUntil).toBeNull();
  });

  it("the date notice: a stale chosen_at is `date_changed`; the right one is saved for both partners", async () => {
    expect(
      await dismissDateNotice(db, { chosenAt: "2027-02-01T10:00:00.123456+00:00" }),
    ).toMatchObject({ ok: false, code: "date_changed" });
    // really take the date: onboarding seeds the "date" decision with its option, then the app's RPC
    const onboarded = await db.rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    expect(onboarded.error).toBeNull();
    const decision = await db.from("decisions").select("id").eq("key", "date").single();
    const option = await db
      .from("decision_options")
      .select("id")
      .eq("decision_id", decision.data!.id)
      .limit(1)
      .single();
    const chosen = await db.rpc("choose_option", {
      p_decision_id: decision.data!.id,
      p_option_id: option.data!.id,
    });
    expect(chosen.error).toBeNull();
    const read = (await loadRsvp(db, NOW))!;
    expect(read.dateChosenAt).not.toBeNull();
    const done = await dismissDateNotice(db, { chosenAt: read.dateChosenAt! });
    expect(done).toMatchObject({ ok: true });
    expect((await loadRsvp(db, NOW))!.dateNoticeDismissedFor).toBe(read.dateChosenAt);
  });

  it("an old schema (no responses_until key) is writesReady=false: writes hidden, no deadline", async () => {
    const old = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop !== "rpc") return Reflect.get(target, prop, receiver);
        return async (name: string, args: never) => {
          const rpc = target.rpc as unknown as (a: string, b: never) => Promise<{ data: unknown }>;
          const result = await rpc.call(target, name, args);
          if (name === "rsvp_status" && result.data) {
            const { expires_on, links, resend_guest_ids } = result.data as Record<string, unknown>;
            return { ...result, data: { expires_on, links, resend_guest_ids } };
          }
          return result;
        };
      },
    });
    expect(await loadRsvp(old, NOW)).toMatchObject({
      writesReady: false,
      responsesUntil: null,
      deadlineClosed: false,
      deadlineVersion: 0,
      weddingDate: null,
    });
  });
});
