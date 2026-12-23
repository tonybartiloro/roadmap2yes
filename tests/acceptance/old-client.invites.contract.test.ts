import { beforeAll, describe, expect, it } from "vitest";
import { pickGifts } from "@/features/rsvp/public/gifts";
import { versionedUpdate } from "@/lib/supabase/versioned-update";
import type { TestClient, TestWedding } from "../support/supabase";
import { linkFor, makeGroup, NOW, pageOf, setCouple } from "./support/invites";
import { newWedding } from "./support/rsvp";
import { sql } from "./support/sql";

/**
 * FEAT-2026-026 T13 (QA-1, plan "Compatibilita"): the code of `main` (46a04d5, before R-19) against the NEW schema,
 * for the minutes between the migration and a rolled-back deploy. This file sends exactly what `main` sends and reads
 * exactly what `main` reads (readers frozen below from `public-rpc.ts`, `rsvp/data.ts`, `gifts/reservations.ts` and
 * `guests/data.ts` of `main`), on data only the NEW schema can hold: a group "Scegli tu" (`custom`), links of an
 * invitation (`split_id`), a gift reserved by an invitation, a sent invitation (mark). Nothing may throw, the public
 * page must still be understood, and the old code must never be able to spoil what the new code wrote.
 */

// ---- frozen from main: src/features/rsvp/public-rpc.ts (pickPage and what it calls), 46a04d5 ----
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const strOrNull = (v: unknown): string | null | undefined =>
  v === null ? null : typeof v === "string" ? v : undefined;
const DIET = ["vegetarian", "vegan", "gluten_free", "lactose_free"];
function oldPickPerson(raw: unknown) {
  if (!isObj(raw)) return null;
  const { id, first_name, category, status, diet } = raw;
  const last = strOrNull(raw["last_name"]);
  const note = strOrNull(raw["diet_note"]);
  const answered = strOrNull(raw["answered_at"]);
  if (typeof id !== "string" || typeof first_name !== "string") return null;
  if (last === undefined || note === undefined || answered === undefined) return null;
  if (category !== "adult" && category !== "child" && category !== "infant") return null;
  if (status !== null && status !== "yes" && status !== "no") return null;
  if (!Array.isArray(diet)) return null;
  const partyOnly = raw["party_only"];
  if (partyOnly !== undefined && typeof partyOnly !== "boolean") return null;
  return {
    ...(partyOnly === true ? { party_only: true } : {}),
    id,
    first_name,
    last_name: last,
    category,
    status,
    diet: diet.filter((d) => typeof d === "string" && DIET.includes(d)),
    diet_note: note,
    answered_at: answered,
  };
}
const DAY = /^\d{4}-\d{2}-\d{2}$/;
function oldPickPage(data: Obj) {
  const people = Array.isArray(data["people"]) ? data["people"].map(oldPickPerson) : null;
  if (!people || !people.every((p) => p !== null)) return null;
  const couple = data["couple"];
  if (!Array.isArray(couple)) return null;
  const [a, b] = [strOrNull(couple[0]), strOrNull(couple[1])];
  const date = strOrNull(data["date"]);
  if (a === undefined || b === undefined || date === undefined) return null;
  const loc = data["location"];
  if (
    loc !== null &&
    loc !== undefined &&
    (!isObj(loc) || typeof loc["name"] !== "string" || strOrNull(loc["comune"]) === undefined)
  )
    return null;
  const deadline = data["deadline"];
  if (
    deadline !== null &&
    deadline !== undefined &&
    (!isObj(deadline) ||
      typeof deadline["on"] !== "string" ||
      !DAY.test(deadline["on"]) ||
      typeof deadline["closed"] !== "boolean")
  )
    return null;
  if (pickGifts(data["gifts"]) === undefined) return null;
  return { couple: [a, b], date, people };
}
// ---- frozen from main: src/features/rsvp/data.ts toLink, 46a04d5 ----
const asString = (v: unknown): string | null => (typeof v === "string" ? v : null);
function oldToLink(raw: unknown) {
  const l = raw as Record<string, unknown> | null;
  if (!l || typeof l["id"] !== "string") return null;
  return {
    id: l["id"],
    groupId: asString(l["group_id"]),
    guestId: asString(l["guest_id"]),
    working: l["working"] === true,
    revokedAt: asString(l["revoked_at"]),
    sharedAt: asString(l["shared_at"]),
    createdAt: asString(l["created_at"]) ?? "",
  };
}

let w: TestWedding;
let c: TestClient;
let ids: Record<string, string>;
let group: string;
let splitId: string;
let splitLink: Awaited<ReturnType<typeof linkFor>>;
let loneLink: Awaited<ReturnType<typeof linkFor>>;

beforeAll(async () => {
  w = await newWedding();
  c = w.founderClient;
  setCouple(w.weddingId);
  const g = await makeGroup(w, "Gruppo Vecchio", ["Anna", "Luca", "Marta", ["Sofia", "child"]]);
  ids = g.ids;
  group = g.group;
  const done = await c.rpc("rsvp_set_split", {
    p_group_id: group,
    p_expected_version: 1,
    p_mode: "custom",
    p_splits: [{ id: null, origin_guest_id: null, guest_ids: [ids["Anna"], ids["Luca"]] }] as never,
  });
  expect(done.error).toBeNull();
  splitId = (done.data as { splits: { id: string }[] }).splits[0]!.id;
  splitLink = await linkFor(w, { splitId });
  loneLink = await linkFor(w, { guestId: ids["Marta"]! }); // Marta is "a sé" in the divided group
  await c.rpc("rsvp_mark_shared", { p_link_id: splitLink.linkId, p_now: NOW, p_invite: true }); // sent with the new code
}, 60_000);

describe("the public page of the new schema, read by the code of main", () => {
  it.each([
    ["an invitation sent (mark) on a divided group", () => splitLink.hash, ["Anna", "Luca"]],
    ["a person alone in a divided group, not sent", () => loneLink.hash, ["Marta"]],
  ])(
    "%s: main understands it (not `retry`), the people are right, `invitation` is simply ignored",
    async (_label, hash, names) => {
      const raw = await pageOf(hash());
      const old = oldPickPage(raw);
      expect(old, "main would answer `retry`").not.toBeNull();
      expect(old!.people.map((p) => p!.first_name).sort()).toEqual([...names].sort());
      // every key main reads is still there, with the same type; the only key main does not know is `invitation`
      const known = ["couple", "date", "deadline", "gifts", "location", "ok", "people", "theme_id"];
      expect(Object.keys(raw).filter((k) => !known.includes(k))).toEqual(["invitation"]);
    },
  );

  it("the party-only and the mixed group, sent: still understood by main (`party_only` strictly boolean)", async () => {
    const party = await makeGroup(w, "Gruppo Festa Vecchio", ["Nina", "Leo"]);
    sql(`update public.guests set party_only = true where id = '${party.ids["Nina"]}'`);
    const l = await linkFor(w, { groupId: party.group });
    await c.rpc("rsvp_mark_shared", { p_link_id: l.linkId, p_now: NOW, p_invite: true });
    const old = oldPickPage(await pageOf(l.hash));
    expect(old!.people.map((p) => p!.first_name).sort()).toEqual(["Leo", "Nina"]);
  });

  it("an old submit on the link of an invitation answers for its people only, as before", async () => {
    const { submitRpc } = await import("./support/rsvp");
    const r = await submitRpc(splitLink.hash, [
      { id: ids["Anna"]!, status: "yes" },
      { id: ids["Marta"]!, status: "no" },
    ]);
    expect((r.data as { ok: boolean }).ok).toBe(true);
    expect(sql(`select count(*) from public.rsvp_responses where id = '${ids["Marta"]}'`)).toBe(
      "0",
    );
    expect(sql(`select status from public.rsvp_responses where id = '${ids["Anna"]}'`)).toBe("yes");
  });
});

describe("the couple's screens of main on the new schema", () => {
  it("rsvp_status: main's reader maps every link, one of an invitation has no group and no person, nothing throws", async () => {
    const r = await c.rpc("rsvp_status", { p_now: NOW });
    expect(r.error).toBeNull();
    const body = r.data as Obj;
    expect(Array.isArray(body["links"]) && Array.isArray(body["resend_guest_ids"])).toBe(true);
    const links = (body["links"] as unknown[]).map(oldToLink);
    expect(links.every((l) => l !== null)).toBe(true);
    const mine = links.find((l) => l!.id === splitLink.linkId)!;
    expect(mine).toMatchObject({ groupId: null, guestId: null, working: true });
    for (const key of ["expires_on", "responses_until", "deadline_closed", "wedding_date"])
      expect(body, key).toHaveProperty(key);
  });

  it("the guests screen reads a `custom` group (main shows it as `together`) and the names of every person", async () => {
    const groups = await c
      .from("guest_groups")
      .select("id, name, deleted_at, version, rsvp_mode")
      .eq("id", group);
    expect(groups.error).toBeNull();
    const mode = (groups.data![0] as { rsvp_mode: string }).rsvp_mode;
    expect(mode).toBe("custom");
    expect(mode === "separate" ? "separate" : "together", "main's mapping").toBe("together");
    const guests = await c
      .from("guests")
      .select("id, first_name, last_name, group_id, party_only")
      .eq("group_id", group);
    expect(guests.data).toHaveLength(4);
  });

  it("main's create-links payload (group_id or guest_id, no split_id): a `custom` group is skipped, a person alone gets a link", async () => {
    const { randomUUID } = await import("node:crypto");
    const { deriveRsvpToken, hashRsvpToken } = await import("@/features/rsvp/token");
    const { RSVP_SECRET } = await import("./support/rsvp");
    const item = (extra: Obj) => {
      const id = randomUUID();
      return { link_id: id, token_hash: hashRsvpToken(deriveRsvpToken(RSVP_SECRET, id)), ...extra };
    };
    const forGroup = await c.rpc("rsvp_create_links", {
      p_items: [item({ group_id: group })] as never,
    });
    expect(forGroup.error).toBeNull();
    expect((forGroup.data as { created: string[] }).created).toEqual([]); // not `together`: skipped, no error
    const sofia = ids["Sofia"]!;
    const forPerson = await c.rpc("rsvp_create_links", {
      p_items: [item({ guest_id: sofia })] as never,
    });
    expect(forPerson.error).toBeNull();
    expect((forPerson.data as { created: string[] }).created).toHaveLength(1);
  });

  it("main's mark with two arguments writes `Condiviso` only: the invitation of a sent link is not touched, a not-sent one stays not-sent", async () => {
    const g = await makeGroup(w, "Gruppo Marchio Vecchio", ["Nina", "Leo"]);
    const l = await linkFor(w, { groupId: g.group });
    const old = await c.rpc("rsvp_mark_shared", { p_link_id: l.linkId, p_now: NOW });
    expect(old.error).toBeNull();
    const previous = (old.data as { previous: Obj }).previous;
    expect(Object.keys(previous).sort()).toEqual(["people", "shared_at", "shared_by"]);
    expect(
      (await pageOf(l.hash))["invitation"],
      "main's send is not an invitation (AC19)",
    ).toBeNull();
    // main's Annulla (the answer's `previous` as it is) restores and keeps the invitation exactly as it was
    const undone = await c.rpc("rsvp_unmark_shared", {
      p_link_id: l.linkId,
      p_previous: previous as never,
    });
    expect(undone.error).toBeNull();
    expect(sql(`select shared_at is null from public.rsvp_links where id = '${l.linkId}'`)).toBe(
      "t",
    );

    // a link already sent as an invitation by the new code: main's send and undo never close it
    const sent = await c.rpc("rsvp_mark_shared", {
      p_link_id: l.linkId,
      p_now: NOW,
      p_invite: true,
    });
    expect(sent.error).toBeNull();
    const again = await c.rpc("rsvp_mark_shared", { p_link_id: l.linkId, p_now: NOW });
    await c.rpc("rsvp_unmark_shared", {
      p_link_id: l.linkId,
      p_previous: (again.data as { previous: Obj }).previous as never,
    });
    expect((await pageOf(l.hash))["invitation"]).not.toBeNull();
  });

  it("main's rotate, revoke and group-name edit work next to the new data; a rename never changes the mode", async () => {
    const rotated = await c.rpc("rsvp_rotate_link", {
      p_link_id: splitLink.linkId,
      p_new_id: crypto.randomUUID(),
      p_new_hash: sql(
        "select '\\x'||encode(extensions.digest(gen_random_uuid()::text,'sha256'),'hex')",
      ) as never,
      p_now: NOW,
    });
    expect(rotated.error).toBeNull();
    expect(await pageOf(splitLink.hash)).toEqual({ ok: false });
    const version = Number(sql(`select version from public.guest_groups where id = '${group}'`));
    const renamed = await versionedUpdate(c as never, "guest_groups", group, version, {
      name: "Gruppo Rinominato",
    });
    expect(renamed.conflict).toBe(false);
    expect(sql(`select rsvp_mode from public.guest_groups where id = '${group}'`)).toBe("custom");
  });

  it("main's switch of the mode (`together`/`separate`) on a divided group works and the new code finds the division again", async () => {
    const g = await makeGroup(w, "Gruppo Cambio Vecchio", ["Anna", "Luca", "Marta"]);
    const made = await c.rpc("rsvp_set_split", {
      p_group_id: g.group,
      p_expected_version: 1,
      p_mode: "custom",
      p_splits: [
        { id: null, origin_guest_id: null, guest_ids: [g.ids["Anna"], g.ids["Luca"]] },
      ] as never,
    });
    expect(made.error).toBeNull();
    let version = Number(sql(`select version from public.guest_groups where id = '${g.group}'`));
    const sep = await versionedUpdate(c as never, "guest_groups", g.group, version, {
      rsvp_mode: "separate",
    });
    expect(sep.conflict).toBe(false);
    version = Number(sql(`select version from public.guest_groups where id = '${g.group}'`));
    const back = await c.rpc("rsvp_set_split", {
      p_group_id: g.group,
      p_expected_version: version,
      p_mode: "custom",
    });
    expect(back.error).toBeNull();
    expect(
      (back.data as { splits: { guest_ids: string[] }[] }).splits[0]!.guest_ids.sort(),
    ).toEqual([g.ids["Anna"], g.ids["Luca"]].sort());
  });

  it("main's gift calls: the 3-argument restore works for a person or a group; the list's old columns are all there", async () => {
    expect((await c.rpc("gifts_set_visible", { p_visible: true })).error).toBeNull();
    const item = await c
      .from("gift_items")
      .insert({
        wedding_id: w.weddingId,
        kind: "item",
        name: "Tostapane finto",
        amount_cents: 4_000,
      })
      .select("id")
      .single();
    const restored = await c.rpc("gift_reservation_restore", {
      p_item_id: item.data!.id,
      p_group_id: null as never,
      p_guest_id: ids["Sofia"] as never,
    });
    expect(restored.error).toBeNull();
    const list = await c.rpc("gift_reservations_list");
    expect(list.error).toBeNull();
    const row = (list.data as Obj[]).find((r) => r["item_id"] === item.data!.id)!;
    for (const key of [
      "id",
      "item_id",
      "kind",
      "group_id",
      "guest_id",
      "created_at",
      "label",
      "active",
    ])
      expect(row, key).toHaveProperty(key);
  });

  it("main's Annulla of a reservation of an invitation (it knows no `split_id`) is refused with a stable code and writes nothing", async () => {
    const item = await c
      .from("gift_items")
      .insert({
        wedding_id: w.weddingId,
        kind: "item",
        name: "Bollitore finto",
        amount_cents: 3_000,
      })
      .select("id")
      .single();
    const current = (await c.rpc("rsvp_status", { p_now: NOW })).data as {
      splits: { id: string; group_id: string }[];
    };
    const target = current.splits.find((s) => s.group_id === group)!;
    const made = await c.rpc("gift_reservation_restore", {
      p_item_id: item.data!.id,
      p_group_id: null as never,
      p_guest_id: null as never,
      p_split_id: target.id,
    });
    expect(made.error).toBeNull();
    const removed = await c.rpc("gift_reservation_remove", {
      p_id: (made.data as { id: string }).id,
    });
    expect(removed.error).toBeNull();
    const old = await c.rpc("gift_reservation_restore", {
      p_item_id: item.data!.id,
      p_group_id: (removed.data as Obj)["group_id"] as never,
      p_guest_id: (removed.data as Obj)["guest_id"] as never,
    });
    expect(old.error?.message).toBe("invalid_target");
    expect(
      sql(`select count(*) from public.gift_reservations where item_id = '${item.data!.id}'`),
    ).toBe("0");
  });

  it("main's create_guest_family (three arguments) works and the new people have a place in no invitation", async () => {
    const r = await c.rpc("create_guest_family", {
      p_name: "Famiglia Vecchia",
      p_side: "both",
      p_rows: [{ first_name: "Paolo" }, { first_name: "Nina" }],
    });
    expect(r.error).toBeNull();
    const made = r.data as { group_id: string; guest_ids: string[] };
    expect(made.guest_ids).toHaveLength(2);
    expect(
      sql(
        `select count(*) from public.rsvp_split_people where guest_id = any ('{${made.guest_ids.join(",")}}')`,
      ),
    ).toBe("0");
  });
});
