import { beforeAll, describe, expect, it } from "vitest";
import {
  addPartnerB,
  anonClient,
  createUser,
  serviceClient,
  signInAs,
  type TestClient,
  type TestWedding,
} from "../support/supabase";
import { linkFor, makeGroup, NOW, pageOf, setCouple } from "./support/invites";
import { newWedding, revoke } from "./support/rsvp";
import { sql } from "./support/sql";

/**
 * FEAT-2026-026 T13 (AC8, AC19, BR1, BR10, BR16) against the real database: the EXACT set of keys of the public
 * page with and without an invitation, and "mandato = visibile": only a SENT invitation opens, cancel and undo in
 * every order, two partners, message-only sending. Fake names only.
 */

const keys = (o: unknown): string[] => Object.keys(o as object).sort();
const TOP = [
  "couple",
  "date",
  "deadline",
  "gifts",
  "invitation",
  "location",
  "ok",
  "people",
  "theme_id",
];
const PERSON = [
  "answered_at",
  "category",
  "diet",
  "diet_note",
  "first_name",
  "id",
  "last_name",
  "party_only",
  "status",
];
const FORBIDDEN =
  /email|phone|"side"|notes|table|shared_at|shared_by|invite_at|invite_mark|link_id|token|hash|wedding_id|created_|updated_|version|split|origin|group_id|Gruppo Segreto/i;

type Page = Record<string, unknown> & {
  invitation: null | {
    first: number;
    people: string[];
    wedding: Record<string, unknown> | null;
    party: Record<string, unknown> | null;
  };
};
const page = async (hash: string): Promise<Page> => (await pageOf(hash)) as Page;

let w: TestWedding;
let b: TestClient;

beforeAll(async () => {
  w = await newWedding();
  b = (await addPartnerB(w)).client;
  setCouple(w.weddingId);
}, 60_000);

type Previous = Record<string, unknown>;
const mark = async (c: TestClient, linkId: string, invite = true) => {
  const r = await c.rpc("rsvp_mark_shared", {
    p_link_id: linkId,
    p_now: NOW,
    ...(invite ? { p_invite: true } : {}),
  });
  expect(r.error?.message, "mark").toBeUndefined();
  return r.data as { previous: Previous; invited: boolean };
};
const unmark = (c: TestClient, linkId: string, previous: Previous) =>
  c.rpc("rsvp_unmark_shared", { p_link_id: linkId, p_previous: previous as never });
const isOpen = async (hash: string) => (await page(hash)).invitation !== null;

describe("the exact set of keys of the page (AC8)", () => {
  it("a link never sent: today's keys and `invitation: null`", async () => {
    const g = await makeGroup(w, "Gruppo Segreto Famiglia", ["Anna", "Luca"]);
    const l = await linkFor(w, { groupId: g.group });
    const p = await page(l.hash);
    expect(keys(p)).toEqual(TOP);
    expect(p.invitation).toBeNull();
    for (const person of p["people"] as object[]) expect(keys(person)).toEqual(PERSON);
  });

  it("a sent wedding invitation: only style, palette, phrase and time of the wedding part, the ids of its people, who is first", async () => {
    const g = await makeGroup(w, "Gruppo Segreto Famiglia", ["Anna", "Luca", ["Sofia", "child"]]);
    const l = await linkFor(w, { groupId: g.group });
    await mark(w.founderClient, l.linkId);
    const p = await page(l.hash);
    expect(keys(p)).toEqual(TOP);
    expect(keys(p.invitation)).toEqual(["first", "party", "people", "wedding"]);
    expect(keys(p.invitation!.wedding)).toEqual(["palette", "phrase", "style", "time"]);
    expect(p.invitation!.party).toBeNull();
    expect(p.invitation!.people).toEqual(g.list);
    expect(p.invitation!.first).toBe(1);
    expect(JSON.stringify(p)).not.toMatch(FORBIDDEN);
    for (const person of p["people"] as object[]) expect(keys(person)).toEqual(PERSON);
  });

  it("a person's own link (a person of a `separate` group): the same keys, one person", async () => {
    const g = await makeGroup(w, "Gruppo Segreto Famiglia", ["Marta", "Paolo"]);
    expect(
      (
        await w.founderClient
          .from("guest_groups")
          .update({ rsvp_mode: "separate" })
          .eq("id", g.group)
      ).error,
    ).toBeNull();
    const l = await linkFor(w, { guestId: g.ids["Marta"]! });
    await mark(w.founderClient, l.linkId);
    const p = await page(l.hash);
    expect(keys(p)).toEqual(TOP);
    expect(p.invitation!.people).toEqual([g.ids["Marta"]]);
    expect(JSON.stringify(p)).not.toMatch(/Paolo|Gruppo Segreto/);
    expect(JSON.stringify(p)).not.toMatch(FORBIDDEN);
  });

  it("a party-only link: the `party` part only; a mixed group: both parts, the wedding one first in the page's order", async () => {
    const party = await makeGroup(w, "Gruppo Segreto Festa", ["Nina", "Leo"]);
    sql(`update public.guests set party_only = true where id in ('${party.list.join("','")}')`);
    const lp = await linkFor(w, { groupId: party.group });
    await mark(w.founderClient, lp.linkId);
    const pp = await page(lp.hash);
    expect(pp.invitation!.wedding).toBeNull();
    expect(keys(pp.invitation!.party)).toEqual(["palette", "phrase", "style", "time"]);

    const mixed = await makeGroup(w, "Gruppo Segreto Misto", ["Anna", "Luca"]);
    sql(`update public.guests set party_only = true where id = '${mixed.ids["Luca"]}'`);
    const lm = await linkFor(w, { groupId: mixed.group });
    await mark(w.founderClient, lm.linkId);
    const pm = await page(lm.hash);
    expect(keys(pm.invitation!.wedding)).toEqual(["palette", "phrase", "style", "time"]);
    expect(keys(pm.invitation!.party)).toEqual(["palette", "phrase", "style", "time"]);
    expect(pm.invitation!.people).toHaveLength(2);
    expect(JSON.stringify(pm)).not.toMatch(FORBIDDEN);
  });

  it("the phrase is the couple's text and nothing else; the default phrase is `null` (the page writes it)", async () => {
    const g = await makeGroup(w, "Gruppo Segreto Frase", ["Anna"]);
    const l = await linkFor(w, { groupId: g.group });
    await mark(w.founderClient, l.linkId);
    expect((await page(l.hash)).invitation!.wedding!["phrase"]).toBeNull();
    const saved = await w.founderClient.rpc("invite_text_save", {
      p_event: "wedding",
      p_field: "phrase",
      p_expected_version: 0,
      p_value: "Ci sposiamo, venite {nomi}!",
    });
    expect(saved.error?.message).toBeUndefined();
    expect((await page(l.hash)).invitation!.wedding!["phrase"]).toBe("Ci sposiamo, venite {nomi}!");
    // the other texts (subject, email, chat) are for the sending, never for the page
    await w.founderClient.rpc("invite_text_save", {
      p_event: "wedding",
      p_field: "chat",
      p_expected_version: 0,
      p_value: "TESTO-SOLO-CHAT {nomi}",
    });
    expect(JSON.stringify(await pageOf(l.hash))).not.toContain("TESTO-SOLO-CHAT");
  });

  it("a neutral link stays exactly `{ ok: false }`", async () => {
    const g = await makeGroup(w, "Gruppo Segreto Neutro", ["Anna"]);
    const l = await linkFor(w, { groupId: g.group });
    await mark(w.founderClient, l.linkId);
    await revoke(w, l.linkId);
    expect(await pageOf(l.hash)).toEqual({ ok: false });
  });
});

describe("only a SENT invitation opens (BR16, AC19)", () => {
  it("never sent, shared as a message only (the code of today), or opened only through the mark: three different states", async () => {
    const g = await makeGroup(w, "Gruppo Marchio", ["Anna", "Luca"]);
    const l = await linkFor(w, { groupId: g.group });
    expect(await isOpen(l.hash)).toBe(false);

    const message = await mark(w.founderClient, l.linkId, false); // "Condiviso" with no mark
    expect(message.invited).toBe(false);
    expect(await isOpen(l.hash)).toBe(false);
    expect(
      sql(`select shared_at is not null from public.rsvp_links where id = '${l.linkId}'`),
    ).toBe("t");

    const opened = await w.founderClient.rpc("rsvp_open_invite", {
      p_link_id: l.linkId,
      p_now: NOW,
    });
    expect(opened.error).toBeNull();
    expect(await isOpen(l.hash)).toBe(true);
    // a message sent afterwards does not close what was opened
    await mark(w.founderClient, l.linkId, false);
    expect(await isOpen(l.hash)).toBe(true);
  });

  it('`rsvp_open_invite` alone ("L\'ho mandato") writes the mark and not `Condiviso`', async () => {
    const g = await makeGroup(w, "Gruppo Solo Marchio", ["Anna"]);
    const l = await linkFor(w, { groupId: g.group });
    const r = await w.founderClient.rpc("rsvp_open_invite", { p_link_id: l.linkId, p_now: NOW });
    expect((r.data as { invited: boolean }).invited).toBe(true);
    expect(sql(`select shared_at is null from public.rsvp_links where id = '${l.linkId}'`)).toBe(
      "t",
    );
    expect(await isOpen(l.hash)).toBe(true);
  });

  it("a wedding where no partner has a first name never opens (BR4): `invited: false`", async () => {
    const bare = await newWedding();
    const g = await makeGroup(bare, "Gruppo Senza Sposi", ["Anna"]);
    const l = await linkFor(bare, { groupId: g.group });
    const r = await bare.founderClient.rpc("rsvp_mark_shared", {
      p_link_id: l.linkId,
      p_now: NOW,
      p_invite: true,
    });
    expect((r.data as { invited: boolean }).invited).toBe(false);
    expect(await isOpen(l.hash)).toBe(false);
  });

  it("cancel (Annulla) puts back the state before: not sent -> closed, already sent -> still open", async () => {
    const g = await makeGroup(w, "Gruppo Annulla", ["Anna", "Luca"]);
    const l = await linkFor(w, { groupId: g.group });
    const first = await mark(w.founderClient, l.linkId);
    expect(await isOpen(l.hash)).toBe(true);
    const undone = await unmark(w.founderClient, l.linkId, first.previous);
    expect(undone.data).toMatchObject({ restored: true, invite_at: null });
    expect(await isOpen(l.hash)).toBe(false);
    expect(
      sql(
        `select shared_at is null and invite_at is null from public.rsvp_links where id = '${l.linkId}'`,
      ),
    ).toBe("t");

    const one = await mark(w.founderClient, l.linkId);
    const two = await mark(w.founderClient, l.linkId); // sent twice: the second one has a mark of its own
    await unmark(w.founderClient, l.linkId, two.previous);
    expect(await isOpen(l.hash), "the first send still counts").toBe(true);
    await unmark(w.founderClient, l.linkId, one.previous);
    expect(await isOpen(l.hash)).toBe(false);
  });

  it("two partners send: every order of the two cancels leaves it open until the LAST mark is undone", async () => {
    const orders: [string, string[]][] = [
      ["A then B", ["A", "B"]],
      ["B then A", ["B", "A"]],
    ];
    for (const [label, order] of orders) {
      const g = await makeGroup(w, `Gruppo Due ${label}`, ["Anna", "Luca"]);
      const l = await linkFor(w, { groupId: g.group });
      const client = (who: string) => (who === "A" ? w.founderClient : b);
      const sentA = await mark(w.founderClient, l.linkId);
      const sentB = await mark(b, l.linkId);
      const previous = { A: sentA.previous, B: sentB.previous };
      expect(await isOpen(l.hash), label).toBe(true);
      const [firstUndo, lastUndo] = order as ["A" | "B", "A" | "B"];
      expect(
        (await unmark(client(firstUndo), l.linkId, previous[firstUndo])).data,
        label,
      ).toMatchObject({ restored: true });
      expect(await isOpen(l.hash), `${label}: one mark is left`).toBe(true);
      expect(
        (await unmark(client(lastUndo), l.linkId, previous[lastUndo])).data,
        label,
      ).toMatchObject({ restored: true });
      expect(await isOpen(l.hash), `${label}: all undone`).toBe(false);
    }
  });

  it("a second undo of the same send is a no-op (`restored: false`) and never closes what the other partner opened", async () => {
    const g = await makeGroup(w, "Gruppo Doppio Annulla", ["Anna"]);
    const l = await linkFor(w, { groupId: g.group });
    const a = await mark(w.founderClient, l.linkId);
    await mark(b, l.linkId);
    await unmark(w.founderClient, l.linkId, a.previous);
    const again = await unmark(w.founderClient, l.linkId, a.previous);
    expect(again.data).toMatchObject({ restored: false });
    expect(await isOpen(l.hash)).toBe(true);
  });

  it("the undo of a message-only send (no mark in `previous`) never touches the mark", async () => {
    const g = await makeGroup(w, "Gruppo Solo Messaggio", ["Anna"]);
    const l = await linkFor(w, { groupId: g.group });
    await mark(w.founderClient, l.linkId); // sent as an invitation
    const messageOnly = await mark(b, l.linkId, false);
    expect(messageOnly.previous).not.toHaveProperty("invite_mark");
    await unmark(b, l.linkId, messageOnly.previous);
    expect(await isOpen(l.hash)).toBe(true);
  });

  it("forged or broken `previous`: `invalid_previous`, nothing changes; a mark that never existed closes nothing", async () => {
    const g = await makeGroup(w, "Gruppo Falso", ["Anna"]);
    const l = await linkFor(w, { groupId: g.group });
    const real = await mark(w.founderClient, l.linkId);
    const bad: Previous[] = [
      { shared_at: null, shared_by: null },
      { shared_at: null, shared_by: null, people: "x" },
      { shared_at: null, shared_by: null, people: [], invite_at: null }, // a mark was meant but is missing
      { shared_at: "2999-01-01T00:00:00Z", shared_by: null, people: [] },
    ];
    for (const previous of bad) {
      const r = await unmark(w.founderClient, l.linkId, previous);
      expect(r.error?.message, JSON.stringify(previous)).toBe("invalid_previous");
    }
    const ghost = {
      shared_at: null,
      shared_by: null,
      people: [],
      invite_at: null,
      invite_mark: "2020-01-01T00:00:00Z",
    };
    expect((await unmark(w.founderClient, l.linkId, ghost)).data).toMatchObject({
      restored: false,
    });
    expect(await isOpen(l.hash)).toBe(true);
    expect(real.invited).toBe(true);
  });

  it("a rotation starts as not sent (BR16): the new link opens today's page, the old one is neutral", async () => {
    const g = await makeGroup(w, "Gruppo Rotazione", ["Anna", "Luca"]);
    const l = await linkFor(w, { groupId: g.group });
    await mark(w.founderClient, l.linkId);
    expect(await isOpen(l.hash)).toBe(true);
    const { randomUUID } = await import("node:crypto");
    const { deriveRsvpToken, hashRsvpToken } = await import("@/features/rsvp/token");
    const { RSVP_SECRET } = await import("./support/rsvp");
    const newId = randomUUID();
    const newHash = hashRsvpToken(deriveRsvpToken(RSVP_SECRET, newId));
    const rotated = await w.founderClient.rpc("rsvp_rotate_link", {
      p_link_id: l.linkId,
      p_new_id: newId,
      p_new_hash: newHash as never,
      p_now: NOW,
    });
    expect(rotated.error).toBeNull();
    expect(await pageOf(l.hash)).toEqual({ ok: false });
    expect((await page(newHash)).ok).toBe(true);
    expect(await isOpen(newHash)).toBe(false);
  });

  it("errors: an unknown, a revoked or another wedding's link is `link_not_found`; a link that covers nobody is `link_not_working`", async () => {
    const g = await makeGroup(w, "Gruppo Errori", ["Anna"]);
    const l = await linkFor(w, { groupId: g.group });
    const stranger = await newWedding();
    const sg = await makeGroup(stranger, "Gruppo Altrui", ["Nina"]);
    const theirs = await linkFor(stranger, { groupId: sg.group });
    for (const id of [crypto.randomUUID(), theirs.linkId]) {
      expect(
        (await w.founderClient.rpc("rsvp_mark_shared", { p_link_id: id, p_invite: true })).error
          ?.message,
      ).toBe("link_not_found");
      expect(
        (await w.founderClient.rpc("rsvp_open_invite", { p_link_id: id })).error?.message,
      ).toBe("link_not_found");
    }
    expect(await isOpen(theirs.hash)).toBe(false);
    sql(`update public.guests set deleted_at = now() where id = '${g.ids["Anna"]}'`);
    expect(
      (await w.founderClient.rpc("rsvp_mark_shared", { p_link_id: l.linkId, p_invite: true })).error
        ?.message,
    ).toBe("link_not_working");
    sql(`update public.guests set deleted_at = null where id = '${g.ids["Anna"]}'`);
    await revoke(w, l.linkId);
    expect(
      (await w.founderClient.rpc("rsvp_mark_shared", { p_link_id: l.linkId, p_invite: true })).error
        ?.message,
    ).toBe("link_not_found");
  });

  it("who may send: family and a stranger are `forbidden`, anon cannot call; nothing opens", async () => {
    const g = await makeGroup(w, "Gruppo Permessi", ["Anna"]);
    const l = await linkFor(w, { groupId: g.group });
    const fam = await createUser();
    await serviceClient()
      .from("memberships")
      .insert({ wedding_id: w.weddingId, user_id: fam.id, role: "family" });
    const stranger = await createUser();
    for (const client of [await signInAs(fam), await signInAs(stranger)]) {
      for (const fn of ["rsvp_mark_shared", "rsvp_open_invite"] as const) {
        const r = await client.rpc(fn, { p_link_id: l.linkId, p_invite: true } as never);
        expect(r.error, fn).not.toBeNull();
      }
      expect(
        (await unmark(client, l.linkId, { shared_at: null, shared_by: null, people: [] })).error,
      ).not.toBeNull();
    }
    for (const fn of [
      "rsvp_mark_shared",
      "rsvp_open_invite",
      "rsvp_unmark_shared",
      "rsvp_page",
    ] as const) {
      const r = await anonClient().rpc(fn, {
        p_link_id: l.linkId,
        p_token_hash: l.hash,
        p_previous: {},
      } as never);
      expect(r.error, `anon ${fn}`).not.toBeNull();
    }
    expect(await isOpen(l.hash)).toBe(false);
  });
});
