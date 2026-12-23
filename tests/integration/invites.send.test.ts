import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sentMessage } from "@/domain/invites/sent";
import type { Db } from "@/features/guests/data";
import { LINK_ONLY, messageOf, planPrepared } from "@/features/invites/couple/send-invite";
import { loadLatestSent, loadSentInvites } from "@/features/invites/sent-data";
import { createUser, serviceClient, signInAs, type TestWedding } from "../support/supabase";
import { linkFor, makeGroup, namesOn, NOW, pageOf, setCouple } from "../acceptance/support/invites";
import { newWedding, type TestLink } from "../acceptance/support/rsvp";
import { sql } from "../acceptance/support/sql";

/**
 * FEAT-2026-026 T19: "Manda l'invito" against the real database, through the server actions and the same pure code
 * the sheet uses: send, cancel, undo, two sends undone in either order, "L'ho mandato". Fake names only.
 */
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2027-01-10T10:00:00Z") }));

import {
  lastSentAction,
  markSentAction,
  openInviteAction,
  prepareInviteAction,
  unmarkSentAction,
} from "@/features/invites/send-actions";

let w: TestWedding;
let link: TestLink;
let count = 0;
const logs = (["log", "info", "warn", "error", "debug"] as const).map((l) => vi.spyOn(console, l));

beforeAll(async () => {
  process.env["NEXT_PUBLIC_SITE_URL"] ??= "https://r2y.example.test";
  w = await newWedding();
  setCouple(w.weddingId);
}, 60_000);
beforeEach(async () => {
  state.client = w.founderClient;
  const { group } = await makeGroup(w, `Gruppo Invio ${++count}`, ["Anna", "Luca", ["Sofia", "child"]]);
  link = await linkFor(w, { groupId: group });
});
afterAll(() => {
  // names, texts and addresses never reach the output of the server
  for (const log of logs) {
    for (const call of log.mock.calls) expect(JSON.stringify(call)).not.toMatch(/Anna|\/rsvp\//);
  }
});

const must = <T>(result: { ok: true; data: T } | { ok: false; code: string; message: string }): T => {
  if (!result.ok) throw new Error(result.code);
  return result.data;
};
const prepare = async () => must(await prepareInviteAction({ linkId: link.linkId }));
/** What the sheet sends for a tap, body included when it was edited by hand. */
async function payload(channel: "video" | "message", byHand?: string) {
  const prepared = await prepare();
  const sheet = planPrepared(prepared);
  if (sheet.plan.kind !== "invite") throw new Error(sheet.plan.kind);
  const { archived } = messageOf({
    chat: sheet.plan.chat,
    template: sheet.template,
    body: byHand ?? sheet.plan.chat,
    url: prepared.url,
    deadline: null,
    now: new Date(NOW),
  });
  return { linkId: link.linkId, channel, drawn: sheet.drawn, ...archived };
}
const send = async (channel: "video" | "message" = "video", byHand?: string) =>
  must(await markSentAction(await payload(channel, byHand))).sentId;
const undo = async (sentId: string) => must(await unmarkSentAction({ sentId }));
const row = () =>
  sql(
    `select coalesce(shared_at::text, '-') || '|' || coalesce(invite_at::text, '-') || '|' || cardinality(invite_marks)
     from public.rsvp_links where id = '${link.linkId}'`,
  );
const copies = () =>
  Number(sql(`select count(*) from public.sent_invites where link_id = '${link.linkId}'`));
const invitation = async () => (await pageOf(link.hash))["invitation"];

describe("Manda l'invito", () => {
  it("a send opens the link and keeps what was drawn, without names in the text; the undo leaves nothing", async () => {
    expect(await invitation()).toBeNull();
    const before = row();
    const sentId = await send();
    expect(namesOn(await pageOf(link.hash))).toEqual(["Anna", "Luca", "Sofia"]);
    expect(await prepare()).toMatchObject({
      opens: true,
      oldLink: false,
      last: { id: sentId, mine: true, current: true },
    });
    const copy = await w.founderClient
      .from("sent_invites")
      .select("channel, phrase, message, message_text, couple")
      .eq("id", sentId)
      .single();
    expect(copy.data).toEqual({
      channel: "video",
      phrase: "Con gioia {vi} invitiamo al nostro matrimonio",
      message: "Ciao {nomi}, questo è il nostro invito! Per aprirlo e rispondere:\n{link}",
      message_text: null,
      couple: ["Jolanda"], // this wedding has one partner so far
    });
    expect(await undo(sentId)).toEqual({ restored: true, opens: false });
    expect(row()).toBe(before);
    expect(copies()).toBe(0);
    expect(await invitation()).toBeNull();
    // the other partner, or a second tap: nothing more to take away
    expect(await undo(sentId)).toEqual({ restored: false, opens: false });
  });

  it("the text by hand is archived with {link} in place of the address", async () => {
    const sentId = await send("message", "Ciao a voi\u0007");
    const copy = await w.founderClient
      .from("sent_invites")
      .select("message, message_text")
      .eq("id", sentId)
      .single();
    expect(copy.data).toEqual({ message: null, message_text: "Ciao a voi\n{link}" });
  });

  it("Copia link from the sheet of the link: one row in the archive, and the last send of its people (REV3-1)", async () => {
    await send("video");
    const { sentId } = must(await markSentAction({ ...(await payload("message")), ...LINK_ONLY }));
    const archive = await loadSentInvites(w.founderClient as unknown as Db, {
      guestIds: (await prepare()).drawn.wedding!.people.map((p) => p.id),
    });
    if (!archive.ok) throw new Error(archive.code);
    expect(archive.items.map((c) => c.channel)).toEqual(["message", "video"]);
    expect(sentMessage(archive.items[0]!)).toBe("[link]");
    const latest = await loadLatestSent(w.founderClient as unknown as Db);
    if (!latest.ok) throw new Error(latest.code);
    for (const p of archive.items[0]!.people) expect(latest.byGuest[p.guestId!]).toBe(sentId);
  });

  it("downloaded, never confirmed, then sent and undone: the answer says the link is still open (SEC3-6)", async () => {
    must(await openInviteAction({ linkId: link.linkId }));
    expect(await undo(await send())).toEqual({ restored: true, opens: true });
    expect(await invitation()).not.toBeNull();
    expect(must(await lastSentAction({ linkId: link.linkId }))).toEqual({ last: null, opens: true });
  });

  it.each([
    ["the last one first", [1, 0]],
    ["the first one first", [0, 1]],
  ])("two sends undone, %s: the state before the first", async (_, turns) => {
    const before = row();
    const ids = [await send(), await send("message")];
    expect(copies()).toBe(2);
    expect((await undo(ids[turns[0]!]!)).opens).toBe(true);
    expect(await invitation()).not.toBeNull();
    // after a reload the one left is there, with its own undo
    const left = must(await lastSentAction({ linkId: link.linkId }));
    expect(left).toMatchObject({ opens: true, last: { id: ids[turns[1]!], current: true } });
    expect((await undo(left.last!.id)).opens).toBe(false);
    expect(row()).toBe(before);
    expect(await invitation()).toBeNull();
  });

  it("a cancelled second send leaves the first as it was", async () => {
    const first = await send();
    const before = row();
    await undo(await send());
    expect(row()).toBe(before);
    expect(must(await lastSentAction({ linkId: link.linkId })).last).toMatchObject({
      id: first,
      current: true,
    });
  });

  it("downloaded then L'ho mandato: open at once, Condiviso later, one undo closes it", async () => {
    const before = row();
    const { mark } = must(await openInviteAction({ linkId: link.linkId }));
    expect(await invitation()).not.toBeNull();
    expect(row().startsWith("-|")).toBe(true); // not "Condiviso" yet
    const { sentId } = must(await markSentAction({ ...(await payload("video")), opened: mark }));
    expect(row().endsWith("|1")).toBe(true);
    expect((await undo(sentId)).opens).toBe(false);
    expect(row()).toBe(before);
  });

  it("nobody drawn is there any more: refused, nothing written, and drawing again works", async () => {
    const old = await payload("video");
    const { ids } = await makeGroup(w, "Gruppo Altro", ["Marta"]);
    const other = { ...old.drawn.wedding!, people: [{ id: ids["Marta"]!, first_name: "Marta" }] };
    const before = row();
    expect(
      await markSentAction({ ...old, drawn: { wedding: other, party: null } }),
    ).toMatchObject({ ok: false, code: "invite_changed" });
    expect(row()).toBe(before);
    expect(copies()).toBe(0);
    await send();
  });

  it("no name of the couple: nothing to draw, nothing marked", async () => {
    const old = await payload("video");
    sql(
      `update public.wedding_partners set first_name = null where wedding_id = '${w.weddingId}'`,
    );
    try {
      expect(planPrepared(await prepare()).plan.kind).toBe("plain");
      expect(await markSentAction(old)).toMatchObject({ ok: false, code: "no_couple" });
      expect(await openInviteAction({ linkId: link.linkId })).toMatchObject({
        ok: false,
        code: "no_couple",
      });
      expect(copies()).toBe(0);
      expect(await invitation()).toBeNull();
    } finally {
      setCouple(w.weddingId);
    }
  });

  it("read-only people and another wedding can do none of it", async () => {
    const good = await payload("video");
    const sentId = await send();
    const family = await createUser();
    await serviceClient()
      .from("memberships")
      .insert({ wedding_id: w.weddingId, user_id: family.id, role: "family" });
    const outsider = await newWedding();
    const before = row();
    for (const client of [await signInAs(family), outsider.founderClient]) {
      state.client = client;
      expect((await prepareInviteAction({ linkId: link.linkId })).ok).toBe(false);
      expect((await markSentAction(good)).ok).toBe(false);
      expect((await openInviteAction({ linkId: link.linkId })).ok).toBe(false);
      const taken = await unmarkSentAction({ sentId });
      expect(taken.ok && taken.data.restored).toBe(false);
    }
    expect(row()).toBe(before);
    expect(copies()).toBe(1);
  });
});
