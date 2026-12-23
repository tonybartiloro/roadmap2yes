import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import type { TestClient, TestWedding } from "../support/supabase";
import { linkFor, makeGroup, NOW, pageOf, setCouple } from "./support/invites";
import { newWedding, type TestLink } from "./support/rsvp";
import { sql } from "./support/sql";

/**
 * FEAT-2026-026 T30 (plan, "Compatibilità"): the code of release 3 (f612677) against the schema of release 4 with emails
 * in it, for the minutes between migration and deploy and after a rollback. Its two readers of the archive are frozen
 * here: they refuse a whole answer if one row is not a video or a message, and "Inviti mandati" would be an error for
 * everybody. Its sends and its Annulla must keep working next to emails they know nothing of.
 */

// ---- frozen from release 3: src/features/invites/sent-data.ts, f612677 ----
const event = z.enum(["wedding", "party"]);
const instant = z.iso.datetime({ offset: true });
const person = z
  .object({
    part: event,
    guest_id: z.guid().nullable(),
    first_name: z.string().min(1).nullable(),
    address: z.string().nullable(),
  })
  .refine((p) => (p.guest_id === null) === (p.first_name === null) && (p.guest_id !== null || p.address === null));
const copyFields = {
  id: z.guid(),
  link_id: z.guid().nullable(),
  channel: z.enum(["video", "message"]),
  event,
  sent_at: instant,
  sent_by: z.guid(),
  style: z.string(),
  palette: z.number(),
  couple: z.array(z.string()).min(1).max(2),
  date: z.string().nullable(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  place: z.string().nullable(),
  people: z.array(person).min(1),
};
const oldList = z.object({
  items: z.array(
    z.object({ ...copyFields, phrase: z.string().min(1), message: z.string().nullable(), message_text: z.string().nullable() }),
  ),
  next: instant.nullable(),
});
const oldLatest = z
  .object({ copies: z.array(z.object(copyFields)), latest: z.record(z.guid(), z.guid()) })
  .refine((a) => {
    const ids = new Set(a.copies.map((c) => c.id));
    return Object.values(a.latest).every((id) => ids.has(id));
  });

let w: TestWedding;
let c: TestClient;
let link: TestLink;
let ids: Record<string, string>;

const ok = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};
type Cards = Record<"wedding" | "party", ({ hash: string } & Record<string, unknown>) | null>;
const cards = async () => ok(await c.rpc("invite_prepare", { p_link_id: link.linkId, p_now: NOW })) as unknown as Cards;

/** "Manda l'invito" of release 3. */
async function chat(message = "Ciao {nomi} {link}"): Promise<string> {
  const now = await cards();
  const drawn = Object.fromEntries(
    Object.entries(now).map(([key, card]) => [key, card && { ...card, phrase: "Con gioia {vi} invitiamo" }]),
  );
  const sent = await c.rpc("invite_mark_sent", {
    p_link_id: link.linkId,
    p_channel: "video",
    p_drawn: drawn as never,
    p_message: message,
  });
  return (ok(sent) as { sent_id: string }).sent_id;
}

async function email(name: string, status: "sent" | "failed" | "uncertain" | null): Promise<void> {
  const claim = ok(
    await c.rpc("invite_email_claim", {
      p_link_id: link.linkId,
      p_event: "wedding",
      p_guest_id: ids[name]!,
      p_hash: (await cards()).wedding!.hash,
      p_texts: { subject: "Invito", message: "Ciao {nomi}", phrase: "Con gioia" },
      p_service: "gmail",
      p_now: NOW,
    }),
  ) as { state: string; send_id: string; key: string };
  expect(claim.state).toBe("claimed");
  if (!status) return;
  ok(
    await c.rpc("invite_email_settle", {
      p_send_id: claim.send_id,
      p_key: claim.key,
      p_status: status,
      ...(status === "sent" ? {} : { p_reason: "network" }),
    }),
  );
}

const opens = async () => (await pageOf(link.hash))["invitation"] !== null;
const shared = () => sql(`select shared_at is not null from public.rsvp_links where id = '${link.linkId}'`) === "t";
const read = async () => {
  const list = oldList.parse(ok(await c.rpc("invite_sent_list", { p_guest_ids: Object.values(ids) })));
  const latest = oldLatest.parse(ok(await c.rpc("invite_sent_latest")));
  return { list, latest };
};

beforeAll(async () => {
  w = await newWedding({ date: "2098-06-12" });
  c = w.founderClient;
  setCouple(w.weddingId);
  const group = await makeGroup(w, "Gruppo Uscita 3", ["Anna", "Luca", "Marta", "Sofia"]);
  ids = group.ids;
  for (const [name, id] of Object.entries(ids)) {
    sql(`update public.guests set email = '${name.toLowerCase()}@example.test' where id = '${id}'`);
  }
  link = await linkFor(w, { groupId: group.group });
}, 60_000);

describe("the code of release 3 on the schema of release 4, with emails", () => {
  it("only emails, in every state: the archive is read, empty, and nothing is an error", async () => {
    await email("Anna", "sent");
    await email("Luca", "failed");
    await email("Marta", "uncertain");
    await email("Sofia", null);
    const { list, latest } = await read();
    expect(list.items).toEqual([]);
    expect(latest).toMatchObject({ copies: [], latest: {} });
    expect(await opens()).toBe(true);
  });

  it("a send in chat among them: it is there, alone, and its Annulla leaves what the emails had done", async () => {
    const id = await chat();
    const { list, latest } = await read();
    expect(list.items.map((i) => i.id)).toEqual([id]);
    expect(new Set(Object.values(latest.latest))).toEqual(new Set([id]));
    expect(ok(await c.rpc("invite_unmark_sent", { p_sent_id: id }))).toMatchObject({ restored: true });
    expect((await read()).list.items).toEqual([]);
    // Anna has her email: the link still opens the invitation, and is still shared
    expect(await opens()).toBe(true);
    expect(shared()).toBe(true);
  });

  it("the pages of the archive go on past the emails, to the last chat send", async () => {
    const first = await chat("Primo {link}");
    for (let n = 0; n < 3; n += 1) {
      sql(`delete from public.sent_invites where channel = 'email' and wedding_id = '${w.weddingId}' and status = 'claimed'`);
      await email("Sofia", "failed");
    }
    const last = await chat("Ultimo {link}");
    const found: string[] = [];
    let before: string | null = null;
    for (let page = 0; page < 20; page += 1) {
      const answer: z.infer<typeof oldList> = oldList.parse(
        ok(
          await c.rpc("invite_sent_list", {
            p_guest_ids: Object.values(ids),
            p_limit: 1,
            ...(before ? { p_before: before } : {}),
          }),
        ),
      );
      found.push(...answer.items.map((i) => i.id));
      before = answer.next;
      if (before === null) break;
    }
    expect(before).toBeNull();
    expect(found).toEqual([last, first]);
  });
});
