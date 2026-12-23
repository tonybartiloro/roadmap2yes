import { beforeAll, describe, expect, it } from "vitest";
import { recipientMark, resendReasons, sentContent, sentMessage } from "@/domain/invites/sent";
import type { Db } from "@/features/guests/data";
import { loadLatestSent, loadSentInvites } from "@/features/invites/sent-data";
import type { Json } from "@/lib/supabase/database.types";
import { linkFor, makeGroup, NOW, setCouple } from "../acceptance/support/invites";
import { newWedding } from "../acceptance/support/rsvp";
import type { TestWedding } from "../support/supabase";

/**
 * FEAT-2026-026 T20 (AC12, AC18): what the RPCs of the archive really answer goes through the schemas of `sent-data`
 * and the rules of `sent.ts`. Fake names only.
 */
let w: TestWedding;
let db: Db;

beforeAll(async () => {
  w = await newWedding();
  setCouple(w.weddingId);
  db = w.founderClient as unknown as Db;
}, 60_000);

type Card = { phrase: string | null; date: string | null; time: string | null; place: string | null };

describe("the archive, from the database to the screen", () => {
  it("a video to two people, then only the message: list, pages, last send", async () => {
    const { group, ids, list } = await makeGroup(w, "Gruppo Copie", ["Anna", "Luca"]);
    const { linkId } = await linkFor(w, { groupId: group });
    const prepared = await db.rpc("invite_prepare", { p_link_id: linkId, p_now: NOW });
    expect(prepared.error).toBeNull();
    const card = (prepared.data as unknown as { wedding: Card }).wedding;
    const drawn = { wedding: { ...card, phrase: "Con gioia {vi} invitiamo" }, party: null } as unknown as Json;
    const send = async (channel: "video" | "message") => {
      const r = await db.rpc("invite_mark_sent", {
        p_link_id: linkId,
        p_channel: channel,
        p_drawn: drawn,
        p_message: "Ciao {nomi}!\n{link}",
        p_now: NOW,
      });
      expect(r.error).toBeNull();
      return (r.data as { sent_id: string }).sent_id;
    };

    const video = await send("video");
    const page = await loadSentInvites(db, { guestIds: list });
    if (!page.ok) throw new Error(page.code);
    expect(page.next).toBeNull();
    expect(page.items).toHaveLength(1);
    const copy = page.items[0]!;
    expect(copy).toMatchObject({ id: video, linkId, channel: "video", event: "wedding", sentBy: w.founder.id });
    expect(copy.people.map((p) => [p.guestId, p.firstName])).toEqual([
      [ids["Anna"], "Anna"],
      [ids["Luca"], "Luca"],
    ]);
    expect(sentContent(copy)).toMatchObject({ namesText: "Anna e Luca", coupleText: "Jolanda", phrase: "Con gioia vi invitiamo" });
    expect(sentMessage(copy)).toBe("Ciao Anna e Luca!\n[link]");

    const people = list.map((id, i) => ({ id, firstName: ["Anna", "Luca"][i]! }));
    const facts = { date: card.date, place: card.place, ceremonyTime: card.time, partyTime: null };
    const mark = async (changed: Partial<typeof facts> = {}) => {
      const latest = await loadLatestSent(db);
      if (!latest.ok) throw new Error(latest.code);
      const reasons = resendReasons({ people, facts: { ...facts, ...changed }, latest, linkId });
      return { byGuest: latest.byGuest, kind: recipientMark({ link: { kind: "shared", sharedAt: copy.sentAt }, reasons }).kind };
    };
    const has = (id: string) => ({ [ids["Anna"]!]: id, [ids["Luca"]!]: id });
    expect(await mark()).toEqual({ byGuest: has(video), kind: "shared" });
    expect((await mark({ ceremonyTime: "11:15" })).kind).toBe("resend");

    const message = await send("message");
    expect(await mark({ ceremonyTime: "11:15" })).toEqual({ byGuest: has(message), kind: "shared" });

    const first = await loadSentInvites(db, { guestIds: list, limit: 1 });
    if (!first.ok) throw new Error(first.code);
    expect(first.items.map((c) => c.id)).toEqual([message]);
    const second = await loadSentInvites(db, { guestIds: list, limit: 1, before: first.next });
    expect(second).toMatchObject({ ok: true, items: [{ id: video }], next: null });
  });
});
