import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addPartnerB, type TestClient, type TestWedding } from "../support/supabase";
import { linkFor, makeGroup, NOW, pageOf, setCouple } from "./support/invites";
import { newWedding, softDeletePerson, type TestLink } from "./support/rsvp";
import { heldTransaction, sql } from "./support/sql";

/**
 * FEAT-2026-026 T25 (AC14-AC16, BR8, BR12, BR16): the e-mails to the guests with two REAL sessions. As in
 * tests/integration/invites.sent.concurrency.test.ts: the first session holds its transaction open, the other partner's
 * API call is SEEN waiting for its lock, and only then the first one ends. Fake names only.
 */
let w: TestWedding;
let b: TestClient;
let link: TestLink;
let ids: Record<string, string>;
let count = 0;

const TEXTS = { subject: "Il matrimonio di {sposi}", message: "Ciao {nomi}", phrase: "Con gioia {vi} invitiamo" };

beforeAll(async () => {
  // without a chosen date no e-mail leaves (BR4)
  w = await newWedding({ date: "2098-06-12" });
  b = (await addPartnerB(w)).client;
  setCouple(w.weddingId);
}, 60_000);

beforeEach(async () => {
  sql(`delete from public.sent_invites where wedding_id = '${w.weddingId}'; delete from private.invite_email_slots where wedding_id = '${w.weddingId}'`);
  ({ link, ids } = await family(["Anna", "Luca"]));
});

async function family(names: string[]): Promise<{ link: TestLink; ids: Record<string, string> }> {
  const made = await makeGroup(w, `Gruppo Email ${++count}`, names);
  for (const [name, id] of Object.entries(made.ids)) {
    sql(`update public.guests set email = '${name.toLowerCase()}.${count}@example.test' where id = '${id}'`);
  }
  return { link: await linkFor(w, { groupId: made.group }), ids: made.ids };
}

type Answer = { state: string; send_id?: string; key?: string; used?: number };

async function hash(linkId = link.linkId): Promise<string> {
  const r = await w.founderClient.rpc("invite_prepare", { p_link_id: linkId, p_now: NOW });
  if (r.error) throw new Error(r.error.message);
  return (r.data as { wedding: { hash: string } }).wedding.hash;
}

type Claim = { link: string; guest: string; hash: string; service?: string; cap?: number };

const claimB = async (c: Claim): Promise<Answer> => {
  const r = await b.rpc("invite_email_claim", {
    p_link_id: c.link,
    p_event: "wedding",
    p_guest_id: c.guest,
    p_hash: c.hash,
    p_texts: TEXTS,
    p_service: c.service ?? "gmail",
    p_cap: c.cap ?? 300,
    p_now: NOW,
  });
  return r.error ? { state: r.error.message } : (r.data as Answer);
};

/** A session of partner A with an open transaction. */
async function partnerA() {
  const held = heldTransaction();
  const pid = Number(await held.run("select pg_backend_pid()"));
  await held.run(
    `select set_config('request.jwt.claims', '${JSON.stringify({ sub: w.founder.id, role: "authenticated" })}', true)`,
  );
  await held.run("set local role authenticated");
  return {
    ...held,
    pid,
    claim: async (c: Claim): Promise<Answer> =>
      JSON.parse(
        await held.run(
          `select public.invite_email_claim('${c.link}', 'wedding', '${c.guest}', '${c.hash}', '${JSON.stringify(TEXTS)}', '${c.service ?? "gmail"}', null, false, ${c.cap ?? 300}, '${NOW}')`,
        ),
      ) as Answer,
    settle: (id: string, key: string, status: string) =>
      held.run(`select public.invite_email_settle('${id}', '${key}', '${status}', ${status === "sent" ? "null" : "'network'"}) ->> 'settled'`),
  };
}

/** Starts the other call and resolves once the database says it waits for `pid`. */
async function race<T>(pid: number, call: () => Promise<T>): Promise<{ second: Promise<T> }> {
  const second = call();
  await expect
    .poll(() => sql(`select count(*) from pg_stat_activity where ${pid} = any (pg_blocking_pids(pid))`), { timeout: 15_000 })
    .toBe("1");
  return { second };
}

const emails = () =>
  sql(`select coalesce(string_agg(status || ':' || service, ',' order by mark), '') from public.sent_invites where wedding_id = '${w.weddingId}' and channel = 'email'`);

describe("two partners press at once (AC15)", () => {
  it("the same person: one reservation, the other is told that one is leaving", async () => {
    const card = { link: link.linkId, guest: ids["Anna"]!, hash: await hash() };
    const a = await partnerA();
    expect((await a.claim(card)).state).toBe("claimed");
    const { second } = await race(a.pid, () => claimB(card));
    await a.commit();
    expect((await second).state).toBe("busy");
    expect(emails()).toBe("claimed:gmail");
  });

  it("each with another service: still one", async () => {
    const card = { link: link.linkId, guest: ids["Anna"]!, hash: await hash() };
    const a = await partnerA();
    await a.claim(card);
    const { second } = await race(a.pid, () => claimB({ ...card, service: "resend", cap: 80 }));
    await a.commit();
    expect((await second).state).toBe("busy");
    expect(emails()).toBe("claimed:gmail");
  });

  it("the first one does not go through: the second one leaves", async () => {
    const card = { link: link.linkId, guest: ids["Anna"]!, hash: await hash() };
    const a = await partnerA();
    await a.claim(card);
    const { second } = await race(a.pid, () => claimB(card));
    await a.rollback();
    expect((await second).state).toBe("claimed");
    expect(emails()).toBe("claimed:gmail");
  });

  it("really together, ten times: always one", async () => {
    const card = { link: link.linkId, guest: ids["Luca"]!, hash: await hash() };
    const answers = await Promise.all(Array.from({ length: 10 }, () => claimB(card)));
    expect(answers.map((r) => r.state).sort()).toEqual([...Array.from({ length: 9 }, () => "busy"), "claimed"]);
    expect(emails()).toBe("claimed:gmail");
  });
});

describe("the limit of 24 hours (BR8)", () => {
  it.each(["commit", "rollback"] as const)("one place left, two links, the first %ss: never one more", async (end) => {
    const other = await family(["Marta"]);
    const mine = { link: link.linkId, guest: ids["Anna"]!, hash: await hash(), cap: 1 };
    const theirs = { link: other.link.linkId, guest: other.ids["Marta"]!, hash: await hash(other.link.linkId), cap: 1 };
    const a = await partnerA();
    await a.claim(mine);
    const { second } = await race(a.pid, () => claimB(theirs));
    await a[end]();
    expect((await second).state).toBe(end === "commit" ? "limit" : "claimed");
    expect(emails()).toBe("claimed:gmail");
    // refused = nothing written: the page of that link is the one of before
    expect((await pageOf(other.link.hash))["invitation"] === null).toBe(end === "commit");
  });
});

describe("who can write the outcome (SEC4-1)", () => {
  it("the same partner without the key, a moment before the route: refused, and the true outcome is written", async () => {
    const card = { link: link.linkId, guest: ids["Anna"]!, hash: await hash() };
    const route = await partnerA();
    const { send_id, key } = await route.claim(card);
    await route.commit();
    const browser = await partnerA();
    expect(await browser.settle(send_id!, "0".repeat(64), "failed")).toBe("false");
    const { second } = await race(browser.pid, async () =>
      w.founderClient.rpc("invite_email_settle", { p_send_id: send_id!, p_key: key!, p_status: "sent" }),
    );
    await browser.commit();
    expect((await second).data).toMatchObject({ settled: true, status: "sent" });
    expect(emails()).toBe("sent:gmail");
  });
});

describe("Elimina definitivamente while an e-mail leaves (BR12)", () => {
  const anna = () =>
    sql(`select count(*) from public.sent_invite_people where wedding_id = '${w.weddingId}' and (first_name = 'Anna' or address like 'anna.%' or guest_id = '${ids["Anna"]}')`);

  it("the deletion is running: the reservation waits, and is refused", async () => {
    const card = { link: link.linkId, guest: ids["Anna"]!, hash: await hash() };
    const a = await partnerA();
    await a.run("reset role");
    await a.run(`update public.guests set deleted_at = now() where id = '${ids["Anna"]}'`);
    await a.run(`delete from public.guests where id = '${ids["Anna"]}'`);
    const { second } = await race(a.pid, () => claimB(card));
    await a.commit();
    expect((await second).state).toBe("changed");
    expect(emails()).toBe("");
  });

  it("the outcome is being written: the deletion waits, then empties the copy; no deadlock", async () => {
    const card = { link: link.linkId, guest: ids["Anna"]!, hash: await hash() };
    const first = await partnerA();
    const { send_id, key } = await first.claim(card);
    await first.commit();
    await softDeletePerson(w, ids["Anna"]!);
    const a = await partnerA();
    expect(await a.settle(send_id!, key!, "sent")).toBe("true");
    const { second } = await race(a.pid, async () => b.from("guests").delete().eq("id", ids["Anna"]!).select("id"));
    await a.commit();
    expect((await second).data).toHaveLength(1);
    expect(emails()).toBe("sent:gmail");
    expect(anna()).toBe("0");
  });

  it("the last person goes while the other partner reserves: the place of her e-mail stays taken (SEC4-4)", async () => {
    const alone = await family(["Marta"]);
    const first = await claimB({ link: alone.link.linkId, guest: alone.ids["Marta"]!, hash: await hash(alone.link.linkId) });
    expect(first.state).toBe("claimed");
    await softDeletePerson(w, alone.ids["Marta"]!);
    const next = { link: link.linkId, guest: ids["Anna"]!, hash: await hash(), cap: 1 };
    const a = await partnerA();
    await a.run(`delete from public.guests where id = '${alone.ids["Marta"]}'`);
    const second = claimB(next);
    await a.commit();
    expect((await second).state).toBe("limit");
    expect(emails()).toBe("");
    expect((await claimB(next)).state).toBe("limit");
  });

  it("the deletion is running, the outcome waits: it is written, and the name does not come back", async () => {
    const card = { link: link.linkId, guest: ids["Anna"]!, hash: await hash() };
    const { send_id, key } = await claimB(card);
    await softDeletePerson(w, ids["Anna"]!);
    const a = await partnerA();
    await a.run(`delete from public.guests where id = '${ids["Anna"]}'`);
    const { second } = await race(a.pid, async () => b.rpc("invite_email_settle", { p_send_id: send_id!, p_key: key!, p_status: "sent" }));
    await a.commit();
    expect((await second).data).toMatchObject({ settled: true, status: "sent" });
    expect(anna()).toBe("0");
  });
});
