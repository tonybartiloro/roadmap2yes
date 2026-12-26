import { existsSync } from "node:fs";
import { createServer, type AddressInfo, type Server } from "node:net";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { emailMark, emailSeen, recipientMark, type CurrentPerson } from "@/domain/invites/sent";
import type { Db } from "@/features/guests/data";
import { MAX_EMAIL_BODY_BYTES, type EmailAnswer } from "@/features/invites/email/answer";
import { seenMark } from "@/features/invites/email/seen";
import { loadLatestSent, loadSentInvites } from "@/features/invites/sent-data";
import { linkFor, makeGroup, NOW, pageOf, setCouple } from "../acceptance/support/invites";
import { newWedding, revoke, startApp, type AppServer, type TestLink } from "../acceptance/support/rsvp";
import { sql } from "../acceptance/support/sql";
import { makeInviteGif } from "../support/invite-gif";
import { addPartnerB, createUser, serviceClient, signInAs, stackEnv, type TestClient, type TestWedding } from "../support/supabase";

/**
 * FEAT-2026-026 T28 (AC13-AC16, BR5, BR8, BR11, BR16): the route and the preview against the local database and the
 * local Mailpit, or a fake server that misbehaves. No email can leave this machine. Fake names only.
 */
const state = vi.hoisted(() => ({ client: null as unknown, kept: [] as Promise<unknown>[] }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date(NOW) }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (work: Promise<unknown>) => void state.kept.push(work),
}));

import { POST } from "@/app/api/inviti/email/route";
import { previewInviteEmailAction } from "@/features/invites/email/preview-action";

const MAILPIT = process.env["MAILPIT_API_URL"] ?? "http://127.0.0.1:54426";
const SITE = "https://r2y.example.test";
const GIF = makeInviteGif();
const logs = (["log", "info", "warn", "error", "debug"] as const).map((l) => vi.spyOn(console, l));

let w: TestWedding;
let b: TestClient;
let link: TestLink;
let ids: Record<string, string>;
let count = 0;
const servers: Server[] = [];
/** Weddings of this file: their sends, texts and links go away at the end. */
const made: string[] = [];
const wedding = async (options?: { date: string }): Promise<TestWedding> => {
  const created = await newWedding(options);
  made.push(created.weddingId);
  setCouple(created.weddingId);
  return created;
};

const mailTo = (name: string) => `${name.toLowerCase()}.${count}.${w.weddingId.slice(0, 8)}@example.test`;

beforeAll(async () => {
  w = await wedding({ date: "2098-06-12" });
  b = (await addPartnerB(w)).client;
  setCouple(w.weddingId);
}, 60_000);
beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE);
  vi.stubEnv("EMAIL_TRANSPORT", "smtp");
  vi.stubEnv("SMTP_HOST", "127.0.0.1");
  vi.stubEnv("SMTP_PORT", process.env["SMTP_PORT"] ?? "54425");
  state.client = w.founderClient;
  sql(`delete from public.sent_invites where wedding_id = '${w.weddingId}'`);
  sql(`delete from private.invite_email_slots where wedding_id = '${w.weddingId}'`);
  sql(`delete from public.invite_texts where wedding_id = '${w.weddingId}'`);
  await family(["Anna", "Luca"]);
});
afterEach(async () => {
  await Promise.all(state.kept.splice(0));
  vi.unstubAllEnvs();
  for (const server of servers.splice(0)) server.close();
});
afterAll(() => {
  // Only what this file made: the local database may be in use by someone else. The weddings stay, as in every other file.
  if (made.length > 0) {
    const list = made.map((id) => `'${id}'`).join(",");
    for (const table of ["public.sent_invites", "private.invite_email_slots", "public.invite_texts", "public.rsvp_links"]) {
      sql(`delete from ${table} where wedding_id in (${list})`);
    }
  }
  for (const log of logs) {
    for (const call of log.mock.calls) expect(JSON.stringify(call)).not.toMatch(/Anna|Luca|Jolanda|@example|\/rsvp\//);
  }
});

async function family(names: Parameters<typeof makeGroup>[2]): Promise<void> {
  const made = await makeGroup(w, `Gruppo Rotta ${++count}`, names);
  ids = made.ids;
  for (const [name, id] of Object.entries(ids)) sql(`update public.guests set email = '${mailTo(name)}' where id = '${id}'`);
  link = await linkFor(w, { groupId: made.group });
}

type Event = "wedding" | "party";
async function card(name = "Anna", event: Event = "wedding") {
  const r = await w.founderClient.rpc("invite_prepare", { p_link_id: link.linkId, p_now: NOW });
  if (r.error) throw new Error(r.error.message);
  const { hash } = (r.data as Record<Event, { hash: string }>)[event];
  return { linkId: link.linkId, event, guestId: ids[name]!, hash };
}

/** What the screen shows now: the mark the browser sends with every email (REV4-6). */
function seenNow(guestId: string, event = "wedding"): string {
  const one = (query: string) => sql(`select coalesce((${query}), '')`);
  const text = (field: string) => one(`select value from public.invite_texts where wedding_id = '${w.weddingId}' and event = '${event}' and field = '${field}'`);
  return seenMark(
    {
      subject: text("subject"),
      email: text("email"),
      responsesUntil: one(`select responses_until::text from public.rsvp_settings where wedding_id = '${w.weddingId}'`),
    },
    one(`select email::text from public.guests where id = '${guestId}'`),
  );
}

function request(fields: Record<string, string>, init: { origin?: string | null; gif?: Uint8Array<ArrayBuffer>; signal?: AbortSignal } = {}) {
  const body = new FormData();
  const seen = fields["seen"] ?? seenNow(fields["guestId"]!, fields["event"]);
  for (const [name, value] of Object.entries({ ...fields, seen })) body.set(name, value);
  body.set("gif", new Blob([init.gif ?? GIF]), "invito.gif");
  const headers = new Headers({ host: "r2y.example.test" });
  if (init.origin !== null) headers.set("origin", init.origin ?? SITE);
  return new Request(`${SITE}/api/inviti/email`, { method: "POST", body, headers, ...(init.signal ? { signal: init.signal } : {}) });
}
async function post(fields: Record<string, string>, init?: Parameters<typeof request>[1]) {
  const response = await POST(request({ after: "", ...fields }, init));
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const text = await response.text();
  expect(text).not.toMatch(/Anna|Luca|Jolanda|@|\/rsvp\//);
  return { status: response.status, answer: JSON.parse(text) as EmailAnswer };
}
const send = async (name?: string, extra: Record<string, string> = {}) => (await post({ ...(await card(name)), ...extra })).answer;
const idOf = (answer: EmailAnswer): string => {
  if (!("sendId" in answer)) throw new Error(JSON.stringify(answer));
  return answer.sendId;
};

const rows = () =>
  sql(`select coalesce(string_agg(status || ':' || coalesce(reason, '-'), ',' order by mark), '') from public.sent_invites where wedding_id = '${w.weddingId}' and channel = 'email'`);
const opens = async () => (await pageOf(link.hash))["invitation"] !== null;

type Mail = { ID: string; Subject: string; HTML: string; Text: string; From: { Name: string }; To: { Address: string }[]; Inline: { ContentID: string; PartID: string }[] };
async function mails(address: string): Promise<Mail[]> {
  const found = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`)).json()) as { messages: { ID: string }[] };
  return Promise.all(found.messages.map(async (m) => (await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as Mail));
}

/** A mail server that takes the message, and then answers after `ms`, refuses the person, or says nothing more. */
async function badServer(behaviour: { ms?: number; rcpt?: string; silent?: boolean }): Promise<{ received: () => number; port: number }> {
  let received = 0;
  const server = createServer((socket) => {
    socket.on("error", () => undefined);
    socket.write("220 finto\r\n");
    let text = false;
    let tail = "";
    socket.on("data", (chunk) => {
      const line = chunk.toString("latin1");
      if (text) {
        tail = (tail + line).slice(-5);
        if (tail !== "\r\n.\r\n") return;
        text = false;
        received += 1;
        if (!behaviour.silent) setTimeout(() => socket.write("250 ok\r\n"), behaviour.ms ?? 0);
      } else if (/^DATA/i.test(line)) {
        text = true;
        socket.write("354 go\r\n");
      } else if (/^RCPT/i.test(line)) socket.write(`${behaviour.rcpt ?? "250 ok"}\r\n`);
      else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
      else socket.write("250 ok\r\n");
    });
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const { port } = server.address() as AddressInfo;
  vi.stubEnv("SMTP_PORT", String(port));
  return { received: () => received, port };
}

describe("one email", () => {
  it("leaves with the animation, the texts and the personal link, and is the one of the preview", async () => {
    const before = await previewInviteEmailAction(await card());
    if (!before.ok) throw new Error(JSON.stringify(before.answer));
    expect(rows()).toBe(""); // looking reserves nothing
    expect(await opens()).toBe(false);

    expect(await send()).toMatchObject({ kind: "sent", used: 1, cap: 300 });
    expect(rows()).toBe("sent:-");
    expect(await opens()).toBe(true);
    const [mail, ...more] = await mails(mailTo("Anna"));
    expect(more).toEqual([]);
    expect(mail!.To.map((t) => t.Address)).toEqual([mailTo("Anna")]);
    expect(mail!.From.Name).toBe("Jolanda e Tito");
    expect(mail!.Subject).toBe("Jolanda e Tito si sposano: l'invito per Anna e Luca");
    expect(mail!.Text).toContain(`${SITE}/rsvp/${link.token}`);
    expect(mail!.Inline).toHaveLength(1);
    const image = await (await fetch(`${MAILPIT}/api/v1/message/${mail!.ID}/part/${mail!.Inline[0]!.PartID}`)).arrayBuffer();
    expect(new Uint8Array(image)).toEqual(GIF);

    expect(before.data).toMatchObject({ to: mailTo("Anna"), fromName: "Jolanda e Tito", subject: mail!.Subject });
    expect(mail!.HTML.replaceAll("\r\n", "\n").trim()).toBe(before.data.html);
    expect(before.data.html).toContain('src="cid:invito"');
  });

  it("the party's card goes to who is only at the party", async () => {
    await family(["Anna", "Nina"]);
    sql(`update public.guests set party_only = true where id = '${ids["Nina"]}'`);
    expect((await post(await card("Nina", "party"))).answer.kind).toBe("sent");
    const [mail] = await mails(mailTo("Nina"));
    expect(mail!.Subject).toBe("Party di Jolanda e Tito: l'invito per Nina");
    expect(mail!.Text).toContain("?invito=party");
    // the wedding's card is not hers
    expect((await post({ ...(await card("Anna")), guestId: ids["Nina"]! })).answer).toEqual({ kind: "skip", why: "changed" });
  });

  it("data changed: the old animation stays, a new one leaves as Aggiornato, in the preview too", async () => {
    const first = idOf(await send());
    const old = await card();
    sql(`update public.guests set first_name = 'Gianluca' where id = '${ids["Luca"]}'`);
    expect((await post({ ...old, after: first })).answer).toEqual({ kind: "skip", why: "changed" });
    expect(await previewInviteEmailAction(old)).toEqual({ ok: false, answer: { kind: "skip", why: "changed" } });
    const preview = await previewInviteEmailAction(await card());
    expect(await send("Anna", { after: first })).toMatchObject({ kind: "sent" });
    const subject = "Aggiornato: Jolanda e Tito si sposano: l'invito per Anna e Gianluca";
    expect((await mails(mailTo("Anna"))).map((m) => m.Subject)).toContain(subject);
    expect(preview.ok && preview.data.subject).toBe(subject);
  });
});

describe("never twice without knowing", () => {
  it("two partners at once: one email", async () => {
    const same = await card();
    state.client = w.founderClient;
    const first = post(same);
    state.client = b;
    const second = post(same);
    const kinds = (await Promise.all([first, second])).map((r) => ("why" in r.answer ? r.answer.why : r.answer.kind));
    expect(kinds.filter((k) => k === "sent")).toHaveLength(1);
    expect(["busy", "already"]).toContain(kinds.find((k) => k !== "sent"));
    expect(await mails(mailTo("Anna"))).toHaveLength(1);
  });

  it("the same one again: refused, unless the yes names it", async () => {
    const first = idOf(await send());
    expect(await send()).toMatchObject({ kind: "skip", why: "already", sendId: first });
    expect(await send("Anna", { after: first })).toMatchObject({ kind: "skip", why: "already" });
    expect(await send("Anna", { after: first, confirmed: "true" })).toEqual({ kind: "stop", why: "bad_request" });
    expect(await mails(mailTo("Anna"))).toHaveLength(1);
    expect(await send("Anna", { after: first, confirmed: first })).toMatchObject({ kind: "sent" });
    expect(await mails(mailTo("Anna"))).toHaveLength(2);
  });

  it("an address shared with someone added later: the email seen is the one to that address", async () => {
    const first = idOf(await send());
    sql(`update public.guests set email = '${mailTo("Anna")}' where id = '${ids["Luca"]}'`);
    const latest = await loadLatestSent(w.founderClient as unknown as Db);
    if (!latest.ok) throw new Error(latest.code);
    const people: CurrentPerson[] = ["Anna", "Luca"].map((n) => ({ id: ids[n]!, firstName: n, email: mailTo("Anna") }));
    const seen = emailSeen(people[1]!, people, latest);
    expect(seen).toBe(first);
    expect(await send("Luca", { after: "" })).toMatchObject({ why: "already", sendId: first });
    expect(await send("Luca", { after: seen!, confirmed: seen! })).toMatchObject({ kind: "sent" });
  });
});

describe("the service misbehaves", () => {
  it("silent after taking the message: uncertain, not sent again by itself, and the link stays open", async () => {
    const { received } = await badServer({ silent: true });
    const answer = await send();
    expect(answer.kind).toBe("uncertain");
    expect(received()).toBe(1);
    expect(rows()).toBe("uncertain:smtp_outcome_unknown");
    expect(await opens()).toBe(true);
    expect(await send("Anna", { after: idOf(answer) })).toMatchObject({ kind: "skip", why: "uncertain" });
    expect(received()).toBe(1);
  });

  it("refuses the address: only she is Non partita, the link is as before, and she can be tried again", async () => {
    await badServer({ rcpt: "550 5.1.1 no such user" });
    const answer = await send();
    expect(answer).toMatchObject({ kind: "failed", reason: "address" });
    expect(rows()).toBe("failed:address");
    expect(await opens()).toBe(false);

    const db = w.founderClient as unknown as Db;
    const latest = await loadLatestSent(db);
    const page = await loadSentInvites(db, { guestIds: [ids["Anna"]!] });
    if (!latest.ok || !page.ok) throw new Error("reads");
    const people = [{ id: ids["Anna"]!, firstName: "Anna", email: mailTo("Anna") }];
    expect(recipientMark({ link: { kind: "to_share" }, reasons: [], email: emailMark({ people, latest, linkId: link.linkId }) })).toEqual({
      kind: "email_failed",
      reason: "L'indirizzo non esiste o non riceve email",
    });
    expect(page.items[0]).toMatchObject({ channel: "email", email: { status: "failed", reason: "address" } });
    vi.stubEnv("SMTP_PORT", "54425");
    expect(await send("Anna", { after: idOf(answer) })).toMatchObject({ kind: "sent" });
  });

  it("the browser goes away while it leaves: the outcome is written all the same", async () => {
    const { received } = await badServer({ ms: 800 });
    const gone = new AbortController();
    const answer = POST(request({ ...(await card()), after: "" }, { signal: gone.signal }));
    await expect.poll(received, { timeout: 5_000 }).toBe(1);
    gone.abort();
    expect(rows()).toBe("claimed:-");
    await Promise.all(state.kept);
    expect(rows()).toBe("sent:-");
    await answer;
  });
});

describe("only the route writes the outcome (SEC4-1)", () => {
  it("the browser's session says failed while the email leaves: refused, and the email counts", async () => {
    const { received } = await badServer({ ms: 1_500 });
    const answer = POST(request({ ...(await card()), after: "" }));
    await expect.poll(received, { timeout: 5_000 }).toBe(1);
    const found = await w.founderClient.from("sent_invites").select("*").eq("wedding_id", w.weddingId);
    const id = found.data![0]!.id;
    const forged = [{}, { p_key: "" }, { p_key: "0".repeat(64) }, { p_key: id }].map((key) =>
      w.founderClient.rpc("invite_email_settle", { p_send_id: id, p_status: "failed", p_reason: "refused", ...key } as never),
    );
    for (const r of await Promise.all(forged)) expect((r.data as { settled: boolean } | null)?.settled ?? false).toBe(false);
    expect(rows()).toBe("claimed:-");
    const text = await (await answer).text();
    expect(rows()).toBe("sent:-");
    expect(JSON.parse(text)).toEqual({ kind: "sent", sendId: id, used: 1, cap: 300 }); // and nothing else: no key
  });
});

describe("what leaves is what was on screen (REV4-6)", () => {
  const text = (field: string, value: string) =>
    sql(`insert into public.invite_texts (wedding_id, event, field, value) values ('${w.weddingId}', 'wedding', '${field}', '${value}')`);
  afterEach(() => void sql(`delete from public.rsvp_settings where wedding_id = '${w.weddingId}'`));

  it.each([
    ["subject", () => text("subject", "Un altro oggetto")],
    ["email", () => text("email", "Altre parole per {nomi}")],
    ["deadline", () => sql(`insert into public.rsvp_settings (wedding_id, responses_until) values ('${w.weddingId}', '2098-05-01')`)],
    ["address", () => sql(`update public.guests set email = 'altra.${mailTo("Anna")}' where id = '${ids["Anna"]}'`)],
  ])("the partner changes %s after the preview: nothing is reserved, and it says what", async (what, change) => {
    const mine = await card();
    const preview = await previewInviteEmailAction(mine);
    if (!preview.ok) throw new Error("preview");
    change();
    const { answer } = await post({ ...mine, seen: preview.data.seen });
    expect(answer).toEqual({ kind: "skip", why: "changed", what });
    expect(rows()).toBe("");
    const again = await previewInviteEmailAction(mine);
    if (!again.ok) throw new Error("preview");
    expect((await post({ ...mine, seen: again.data.seen })).answer.kind).toBe("sent");
  });
});

describe("nothing is reserved", () => {
  const nothing = async (answer: unknown, expected: object) => {
    expect(answer).toMatchObject(expected);
    expect(rows()).toBe("");
    expect(await opens()).toBe(false);
  };

  it("another site, or none", async () => {
    for (const origin of ["https://other.example.test", "null", null]) {
      await nothing(await post(await card(), { origin }), { status: 403, answer: { kind: "stop", why: "forbidden" } });
    }
  });

  it("no session, a person who can only read, another couple with these ids", async () => {
    const mine = await card();
    state.client = { auth: { getClaims: async () => ({ data: null }) } };
    await nothing(await post(mine), { status: 401, answer: { why: "session" } });
    const family = await createUser();
    await serviceClient().from("memberships").insert({ wedding_id: w.weddingId, user_id: family.id, role: "family" });
    state.client = await signInAs(family);
    await nothing(await post(mine), { status: 403, answer: { why: "forbidden" } });
    expect(await previewInviteEmailAction(mine)).toMatchObject({ ok: false, answer: { why: "forbidden" } });
    const other = await wedding({ date: "2098-06-12" });
    state.client = other.founderClient;
    await nothing((await post(mine)).answer, { kind: "skip", why: "link" });
    expect(await previewInviteEmailAction(mine)).toMatchObject({ ok: false, answer: { why: "link" } });
  });

  it("emails off", async () => {
    vi.stubEnv("EMAIL_TRANSPORT", "none");
    await nothing(await send(), { kind: "stop", why: "off" });
    expect((await previewInviteEmailAction(await card())).ok).toBe(true);
  });

  it("a GIF that lies about itself, a body too long", async () => {
    await nothing(await post(await card(), { gif: makeInviteGif({ repeat: 0 }) }), { status: 400, answer: { why: "bad_gif" } });
    await nothing(await post(await card(), { gif: new Uint8Array(MAX_EMAIL_BODY_BYTES + 1) }), { status: 413, answer: { why: "too_big" } });
  });

  it("a text that needs a missing time (BR5), and one with a link inside", async () => {
    const text = (field: string, value: string) =>
      sql(`insert into public.invite_texts (wedding_id, event, field, value) values ('${w.weddingId}', 'wedding', '${field}', '${value}')`);
    text("email", "Ci vediamo alle {ora}");
    const missing = { kind: "stop", why: "text", event: "wedding", field: "email", missing: ["{ora}"], invalid: null };
    await nothing(await send(), missing);
    expect(await previewInviteEmailAction(await card())).toEqual({ ok: false, answer: missing });
    sql(`delete from public.invite_texts where wedding_id = '${w.weddingId}'`);
    text("phrase", "Venite a {luogo}");
    await nothing(await send(), { ...missing, field: "phrase", missing: ["{luogo}"] });
    sql(`delete from public.invite_texts where wedding_id = '${w.weddingId}'`);
    text("email", "Ciao https://x.example.test/rsvp/abcdefghijk");
    await nothing(await send(), { ...missing, missing: [], invalid: "has_link" });
  });

  it("no date, no address, link revoked", async () => {
    const good = await card();
    sql(`update public.guests set email = null where id = '${ids["Anna"]}'`);
    await nothing((await post(good)).answer, { kind: "skip", why: "no_address" });
    const before = await previewInviteEmailAction(good);
    expect(before.ok && before.data.to).toBeNull();
    await revoke(w, link.linkId);
    expect((await post(good)).answer).toEqual({ kind: "skip", why: "link" });

    const undated = await wedding();
    const main = w;
    w = undated;
    try {
      state.client = undated.founderClient;
      await family(["Anna"]);
      await nothing(await send(), { kind: "stop", why: "no_date" });
    } finally {
      w = main;
    }
  });

  it("the limit of 24 hours says when", async () => {
    await send();
    sql(
      `insert into private.invite_email_slots (send_id, wedding_id, service, at)
       select gen_random_uuid(), t.wedding_id, t.service, t.at - n * interval '1 second'
       from private.invite_email_slots t, generate_series(1, 299) n where t.wedding_id = '${w.weddingId}'`,
    );
    const answer = await send("Luca");
    expect(answer).toMatchObject({ kind: "stop", why: "limit", used: 300, cap: 300 });
    if (answer.kind !== "stop" || answer.why !== "limit") throw new Error("limit");
    expect(Date.parse(answer.resumeAt)).toBeGreaterThan(Date.now() + 23 * 3_600_000);
    expect(await mails(mailTo("Luca"))).toEqual([]);
  });
});

const BUILT = existsSync(resolve(__dirname, "../../.next/server/app/api/inviti/email/route.js"));

describe.skipIf(!BUILT)("the built app, over HTTP", () => {
  let app: AppServer;
  let cookie: string;
  let server: Awaited<ReturnType<typeof badServer>>;

  beforeAll(async () => {
    vi.stubEnv("EMAIL_TRANSPORT", "smtp");
    vi.stubEnv("SMTP_HOST", "127.0.0.1");
    server = await badServer({ ms: 1_500 });
    const own = servers.pop()!; // lives as long as the app
    app = await startApp(Number(process.env["INVITE_EMAIL_QA_PORT"] ?? 3312));
    const { data } = await w.founderClient.auth.getSession();
    const value = `base64-${Buffer.from(JSON.stringify(data.session)).toString("base64url")}`;
    const name = `sb-${new URL(stackEnv().url).hostname.split(".")[0]}-auth-token`;
    const chunks = value.match(/.{1,3180}/g)!;
    cookie = chunks.length === 1 ? `${name}=${value}` : chunks.map((c, i) => `${name}.${i}=${c}`).join("; ");
    return () => {
      app.stop();
      own.close();
    };
  }, 100_000);

  const call = async (init: { gif?: Uint8Array<ArrayBuffer>; signal?: AbortSignal; headers?: Record<string, string> } = {}) => {
    const body = new FormData();
    for (const [k, v] of Object.entries({ ...(await card()), after: "", seen: seenNow(ids["Anna"]!) })) body.set(k, v);
    body.set("gif", new Blob([init.gif ?? GIF]), "invito.gif");
    return fetch(`${app.base}/api/inviti/email`, {
      method: "POST",
      body,
      headers: { origin: app.base, cookie, ...init.headers },
      ...(init.signal ? { signal: init.signal } : {}),
    });
  };

  it("the connection drops while the email leaves: sent, and written", async () => {
    const gone = new AbortController();
    const lost = call({ signal: gone.signal }).catch(() => "lost");
    await expect.poll(server.received, { timeout: 10_000 }).toBe(1);
    gone.abort();
    expect(await lost).toBe("lost");
    expect(rows()).toBe("claimed:-");
    await expect.poll(rows, { timeout: 10_000 }).toBe("sent:-");
  });

  it("no session, another site, too long; and nothing personal in the output", async () => {
    expect((await call({ headers: { cookie: "" } })).status).toBe(401);
    expect((await call({ headers: { origin: "https://other.example.test" } })).status).toBe(403);
    expect((await call({ gif: new Uint8Array(MAX_EMAIL_BODY_BYTES + 1) })).status).toBe(413);
    expect(rows()).toBe("");
    expect(app.output()).not.toMatch(/Anna|Jolanda|@example|\/rsvp\//);
  });
});
