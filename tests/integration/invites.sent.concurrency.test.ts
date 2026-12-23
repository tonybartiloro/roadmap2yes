import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Json } from "@/lib/supabase/database.types";
import { linkFor, makeGroup, NOW, pageOf, setCouple } from "../acceptance/support/invites";
import { newWedding, softDeletePerson, type TestLink } from "../acceptance/support/rsvp";
import { heldTransaction, sql } from "../acceptance/support/sql";
import { addPartnerB, type TestClient, type TestWedding } from "../support/supabase";

/**
 * FEAT-2026-026 T23 (BR12, BR16, SEC3-1, SEC3-4): the archive of the sent invitations with two REAL sessions. No timing:
 * the first session holds its transaction open, the second one (the other partner's API call) is SEEN waiting for its
 * lock (`pg_blocking_pids`), and only then the first commits or rolls back. Fake names only.
 */
let w: TestWedding;
let b: TestClient;
let link: TestLink;
let ids: Record<string, string>;
let count = 0;

beforeAll(async () => {
  w = await newWedding();
  b = (await addPartnerB(w)).client;
  setCouple(w.weddingId);
}, 60_000);

beforeEach(async () => {
  const made = await makeGroup(w, `Gruppo Gara ${++count}`, ["Anna", "Luca"]);
  ids = made.ids;
  link = await linkFor(w, { groupId: made.group });
});

type Drawn = { wedding: Record<string, unknown> | null; party: null };

async function drawn(linkId = link.linkId): Promise<Drawn> {
  const r = await w.founderClient.rpc("invite_prepare", { p_link_id: linkId, p_now: NOW });
  if (r.error) throw new Error(r.error.message);
  const card = (r.data as { wedding: Record<string, unknown> }).wedding;
  return { wedding: { ...card, phrase: "Con gioia {vi} invitiamo" }, party: null };
}

const TEXT = "Cari Anna e Luca, vi aspettiamo {link}";

/** The other partner sends, with a text edited by hand that has the names in it. */
const sendB = async (card: Drawn, linkId = link.linkId) =>
  b.rpc("invite_mark_sent", {
    p_link_id: linkId,
    p_channel: "video",
    p_drawn: card as unknown as Json,
    p_message_text: TEXT,
    p_now: NOW,
  });
const undoB = async (sentId: string) => b.rpc("invite_unmark_sent", { p_sent_id: sentId });
const sentId = (r: { data: unknown; error: { message: string } | null }): string => {
  if (r.error) throw new Error(r.error.message);
  return (r.data as { sent_id: string }).sent_id;
};
const restored = (r: { data: unknown; error: { message: string } | null }): boolean => {
  if (r.error) throw new Error(r.error.message);
  return (r.data as { restored: boolean }).restored;
};

/** A session of partner A with an open transaction. */
async function partnerA() {
  const held = heldTransaction();
  const pid = Number(await held.run("select pg_backend_pid()"));
  const claims = JSON.stringify({ sub: w.founder.id, role: "authenticated" });
  await held.run(`select set_config('request.jwt.claims', '${claims}', true)`);
  await held.run("set local role authenticated");
  return {
    ...held,
    pid,
    send: (card: Drawn, linkId = link.linkId) =>
      held.run(
        `select public.invite_mark_sent('${linkId}', 'video', $j$${JSON.stringify(card)}$j$, null, $t$${TEXT}$t$, '${NOW}') ->> 'sent_id'`,
      ),
    undo: (id: string) => held.run(`select public.invite_unmark_sent('${id}') ->> 'restored'`),
  };
}

/**
 * Starts the other session's call and resolves once the database says it waits for `pid`. The call comes back in an
 * object: an async function would wait for the end of a promise it returns.
 */
async function race<T>(pid: number, call: () => Promise<T>): Promise<{ second: Promise<T> }> {
  let settled = false;
  const second = call().finally(() => {
    settled = true;
  });
  await expect
    .poll(
      () => sql(`select count(*) from pg_stat_activity where ${pid} = any (pg_blocking_pids(pid))`),
      { timeout: 15_000 },
    )
    .toBe("1");
  expect(settled).toBe(false);
  return { second };
}

const state = (linkId = link.linkId) =>
  sql(
    `select (shared_at is not null)::text || '/' || (invite_at is not null)::text || '/' || cardinality(invite_marks) || '/' ||
       (select count(*) from public.sent_invites s where s.link_id = l.id) || '/' ||
       (select count(*) from public.rsvp_link_people p where p.link_id = l.id)
     from public.rsvp_links l where l.id = '${linkId}'`,
  );
const NEVER_SENT = "false/false/0/0/0";

describe("undo against undo", () => {
  it("both partners cancel the same send: one does it, the other finds nothing, and it is as before", async () => {
    const id = sentId(await sendB(await drawn()));
    const a = await partnerA();
    expect(await a.undo(id)).toBe("true");
    const { second } = await race(a.pid, () => undoB(id));
    await a.commit();
    expect(restored(await second)).toBe(false);
    expect(state()).toBe(NEVER_SENT);
    expect((await pageOf(link.hash))["invitation"]).toBeNull();
  });

  it.each([
    ["the older one first", [0, 1]],
    ["the newer one first", [1, 0]],
  ])("each cancels their own send, %s: nothing was ever sent", async (_, order) => {
    const card = await drawn();
    const sends = [sentId(await sendB(card)), sentId(await sendB(card))];
    const a = await partnerA();
    expect(await a.undo(sends[order[0]!]!)).toBe("true");
    const { second } = await race(a.pid, () => undoB(sends[order[1]!]!));
    await a.commit();
    expect(restored(await second)).toBe(true);
    expect(state()).toBe(NEVER_SENT);
  });

  it("the first undo does not go through: the second one does it", async () => {
    const id = sentId(await sendB(await drawn()));
    const a = await partnerA();
    await a.undo(id);
    const { second } = await race(a.pid, () => undoB(id));
    await a.rollback();
    expect(restored(await second)).toBe(true);
    expect(state()).toBe(NEVER_SENT);
  });

  it("an undo while the other partner sends: the new send stays, with its own mark and people", async () => {
    const card = await drawn();
    const first = sentId(await sendB(card));
    const a = await partnerA();
    const second = await a.send(card);
    const { second: undone } = await race(a.pid, () => undoB(first));
    await a.commit();
    expect(restored(await undone)).toBe(true);
    expect(state()).toBe("true/true/1/1/2");
    expect(restored(await undoB(second))).toBe(true);
    expect(state()).toBe(NEVER_SENT);
  });
});

/** Rows of the archive that still know Luca: by name, by id, in a text by hand, among the people of before. */
const lucaIn = () =>
  sql(
    `select (select count(*) from public.sent_invite_people p join public.sent_invites s on s.id = p.sent_id
               where s.link_id = '${link.linkId}' and (p.first_name = 'Luca' or p.guest_id = '${ids["Luca"]}')) || '/' ||
            (select count(*) from public.sent_invites where link_id = '${link.linkId}' and message_text like '%Luca%') || '/' ||
            (select count(*) from public.sent_invites where link_id = '${link.linkId}' and '${ids["Luca"]}' = any (prev_people))`,
  );
const people = () =>
  sql(
    `select string_agg(coalesce(p.first_name, '-'), ',' order by p.position) from public.sent_invite_people p
     join public.sent_invites s on s.id = p.sent_id where s.link_id = '${link.linkId}'`,
  );

describe("send against Elimina definitivamente (BR12, SEC3-1)", () => {
  it("the deletion is running, the send waits: the name is not written, nor the text by hand", async () => {
    const card = await drawn();
    await softDeletePerson(w, ids["Luca"]!);
    const a = await partnerA();
    await a.run(`delete from public.guests where id = '${ids["Luca"]}'`);
    const { second } = await race(a.pid, () => sendB(card));
    await a.commit();
    expect((await second).error).toBeNull();
    expect(people()).toBe("Anna,-");
    expect(lucaIn()).toBe("0/0/0");
  });

  it("the send is running, the deletion waits: the copy just written is emptied", async () => {
    const card = await drawn();
    await sendB(card); // so that the new copy also remembers who the link had
    await softDeletePerson(w, ids["Luca"]!);
    const a = await partnerA();
    await a.send(card);
    const { second } = await race(a.pid, async () =>
      b.from("guests").delete().eq("id", ids["Luca"]!).select("id"),
    );
    await a.commit();
    expect((await second).data).toHaveLength(1);
    expect(people()).toBe("Anna,Anna,-,-");
    expect(lucaIn()).toBe("0/0/0");
  });

  it("the deletion does not go through: the send keeps the name and the text", async () => {
    const card = await drawn();
    await softDeletePerson(w, ids["Luca"]!);
    const a = await partnerA();
    await a.run(`delete from public.guests where id = '${ids["Luca"]}'`);
    const { second } = await race(a.pid, () => sendB(card));
    await a.rollback();
    expect((await second).error).toBeNull();
    expect(people()).toBe("Anna,Luca");
    expect(lucaIn()).toBe("1/1/0");
  });

  it("an undo while a person is deleted: both go through, nothing is left of either", async () => {
    const card = await drawn();
    const first = sentId(await sendB(card));
    const second = sentId(await sendB(card));
    await softDeletePerson(w, ids["Luca"]!);
    const a = await partnerA();
    await a.run(`delete from public.guests where id = '${ids["Luca"]}'`);
    const { second: undone } = await race(a.pid, () => undoB(first));
    await a.commit();
    expect(restored(await undone)).toBe(true);
    expect(lucaIn()).toBe("0/0/0");
    expect(restored(await undoB(second))).toBe(true);
    expect(state()).toBe(NEVER_SENT);
  });
});

describe("two sends at the cap of 5000 copies (SEC3-4)", () => {
  /** The archive of this wedding with `n` copies; the filler has no people and no link. */
  const fill = (n: number) =>
    sql(
      `delete from public.sent_invites where wedding_id = '${w.weddingId}';
       insert into public.sent_invites (wedding_id, channel, event, sent_by, mark, style, palette, couple, phrase)
       select '${w.weddingId}', 'video', 'wedding', '${w.founder.id}', '2026-01-01', 'fedi', 1, '{Tito}', 'x' from generate_series(1, ${n})`,
    );
  const total = () =>
    Number(sql(`select count(*) from public.sent_invites where wedding_id = '${w.weddingId}'`));

  it.each(["commit", "rollback"] as const)(
    "one place left, two links, the first %ss: 5000 and never more",
    async (end) => {
      const other = await makeGroup(w, `Gruppo Limite ${end}`, ["Marta"]);
      const otherLink = await linkFor(w, { groupId: other.group });
      const [cardA, cardB] = [await drawn(), await drawn(otherLink.linkId)];
      fill(4999);
      try {
        const a = await partnerA();
        await a.send(cardA);
        const { second } = await race(a.pid, () => sendB(cardB, otherLink.linkId));
        await a[end]();
        const answer = await second;
        expect(answer.error?.message ?? "sent").toBe(end === "commit" ? "too_many_sent" : "sent");
        expect(total()).toBe(5000);
        // refused = nothing written: the guest's link still opens the page of before
        expect(state(otherLink.linkId)).toBe(end === "commit" ? NEVER_SENT : "true/true/1/1/1");
      } finally {
        fill(0);
      }
    },
  );
});
