import { randomInt } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "../acceptance/support/sql";
import { RECOVERY_TIMEOUT_MS, sendRecovery, type RecoveryDeps } from "@/features/auth/recovery";
import type { EmailMessage, EmailSender } from "@/lib/email";
import { createSmtpSender } from "@/lib/email/smtp";
import { APPROVED_THEME_IDS } from "@/themes/approved";
import {
  anonClient,
  createUser,
  createWedding,
  serviceClient,
  stackEnv,
  uniqueEmail,
} from "../support/supabase";

/**
 * FEAT-2026-020, T7 / ADR-0009, AC12 + AC13: `sendRecovery` against the local stack, called and
 * awaited directly (deterministic, no sleeps), with the REAL SMTP sender into the app Mailpit.
 * Every "nothing" is next to a positive case using the same query helper (QA-8), and everything
 * the process printed is captured (console and stdout/stderr) and searched for the address, the
 * token and the link, with a marker proving the capture works.
 */

const APP_CATCHER = process.env["MAILPIT_API_URL"] ?? "http://127.0.0.1:54426";
const AUTH_CATCHER = process.env["CLI_MAILPIT_API_URL"] ?? "http://127.0.0.1:54424";
const SITE = "https://app.example.test";
const THEME = APPROVED_THEME_IDS.find((t) => t !== "giardino")!;

const weddings: string[] = [];
const users: string[] = [];
let secret = "";

beforeAll(() => {
  const env = stackEnv();
  secret = env.secretKey;
  process.env["NEXT_PUBLIC_SUPABASE_URL"] = env.url;
  process.env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"] = env.publishableKey;
  process.env["SUPABASE_SECRET_KEY"] = env.secretKey;
});

afterAll(() => {
  if (weddings.length > 0) {
    const ids = weddings.map((id) => `'${id}'`).join(",");
    sql(`delete from public.email_texts where wedding_id in (${ids})`);
  }
});

const smtp = () =>
  createSmtpSender({ host: "127.0.0.1", port: 54425 }, "roadmap2yes <noreply@example.test>");

const uniqueIp = () => `198.51.${randomInt(1, 254)}.${randomInt(1, 254)}`;

function depsWith(sender: EmailSender = smtp(), timeoutMs = RECOVERY_TIMEOUT_MS): RecoveryDeps {
  return { client: serviceClient(), secret, sender, siteUrl: SITE, timeoutMs };
}

const call = (email: string, deps = depsWith()) => sendRecovery({ email, ip: uniqueIp() }, deps);

async function messagesTo(catcher: string, email: string) {
  const response = await fetch(`${catcher}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
  if (!response.ok) throw new Error(`Mailpit ${response.status}`);
  const json = (await response.json()) as { messages: { ID: string; Subject: string }[] };
  return json.messages;
}

async function fullMessage(id: string) {
  const response = await fetch(`${APP_CATCHER}/api/v1/message/${id}`);
  return (await response.json()) as {
    Subject: string;
    Text: string;
    HTML: string;
    To: { Address: string }[];
    Bcc: unknown[];
  };
}

function tokenOf(text: string): string {
  const match = /token_hash=([^&\s]+)&type=recovery/.exec(text);
  if (!match) throw new Error("no recovery link in the message");
  return decodeURIComponent(match[1]!);
}

async function verifies(tokenHash: string): Promise<boolean> {
  const { data, error } = await anonClient().auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
  return error === null && Boolean(data.session);
}

/** A member: founder of a wedding with a theme, a first name and (optionally) saved texts. */
async function member(opts: { texts?: Record<string, string | null> } = {}) {
  const w = await createWedding();
  weddings.push(w.weddingId);
  const db = serviceClient();
  const theme = await db.from("weddings").update({ theme_id: THEME }).eq("id", w.weddingId);
  expect(theme.error).toBeNull();
  const named = await db
    .from("wedding_partners")
    .update({ first_name: "Marta" })
    .eq("user_id", w.founder.id);
  expect(named.error).toBeNull();
  if (opts.texts) {
    // The secret key has no write grant on this table: the couple writes, as in the app.
    const saved = await w.founderClient
      .from("email_texts")
      .insert({ wedding_id: w.weddingId, kind: "recovery", ...opts.texts });
    expect(saved.error).toBeNull();
  }
  return w;
}

// ---- capture of everything the process prints
let output: string[];
let writes: Array<ReturnType<typeof vi.spyOn>>;
beforeEach(() => {
  output = [];
  const take = (...args: unknown[]) => void output.push(args.map(String).join(" "));
  writes = [
    vi.spyOn(console, "error").mockImplementation(take),
    vi.spyOn(console, "log").mockImplementation(take),
    vi.spyOn(console, "warn").mockImplementation(take),
    vi.spyOn(console, "info").mockImplementation(take),
    vi.spyOn(process.stderr, "write").mockImplementation(((chunk: unknown) => {
      output.push(String(chunk));
      return true;
    }) as never),
    vi.spyOn(process.stdout, "write").mockImplementation(((chunk: unknown) => {
      output.push(String(chunk));
      return true;
    }) as never),
  ];
});
afterEach(() => {
  for (const spy of writes) spy.mockRestore();
});

const printed = () => output.join("\n");

describe("capture control (QA-8)", () => {
  it("sees what the process prints, on console and on the streams", () => {
    console.error("[marker] one");
    process.stderr.write("[marker] two");
    expect(printed()).toContain("[marker] one");
    expect(printed()).toContain("[marker] two");
  });

  it("the catcher query finds a real message (control for every 'nothing' below)", async () => {
    const email = uniqueEmail("control");
    await smtp().send({ to: email, subject: "control", html: "<p>c</p>", text: "c" });
    await vi.waitFor(async () => expect(await messagesTo(APP_CATCHER, email)).toHaveLength(1));
  });
});

describe("a member asks for the link (AC12)", () => {
  it("sends one email with the couple's texts and theme, none from Auth, valid once", async () => {
    const w = await member({
      texts: { subject: "Per {nome}: il tuo accesso", greeting: "Ciao {nome},", body: "<b>Entra</b> qui." },
    });
    await call(w.founder.email);

    const found = await messagesTo(APP_CATCHER, w.founder.email);
    expect(found).toHaveLength(1);
    const mail = await fullMessage(found[0]!.ID);
    expect(mail.To.map((t) => t.Address)).toEqual([w.founder.email]);
    expect(mail.Subject).toBe("Per Marta: il tuo accesso");
    expect(mail.Text).toContain("Ciao Marta,");
    expect(mail.HTML).toContain(`/brand/email/logo-${THEME}.png`);
    expect(mail.HTML).toContain("&lt;b&gt;Entra&lt;/b&gt; qui."); // hostile markup is text
    expect(await messagesTo(AUTH_CATCHER, w.founder.email)).toHaveLength(0); // same helper, Auth's box

    const token = tokenOf(mail.Text);
    expect(mail.Text).toContain(`${SITE}/auth/conferma?token_hash=`);
    expect(await verifies(token)).toBe(true);
    expect(await verifies(token)).toBe(false); // once only
    expect(printed()).toBe("");
  });

  it("reads only the user Auth returned and only that wedding (SR-1): two weddings, both ways", async () => {
    const otherTheme = APPROVED_THEME_IDS.find((t) => t !== "giardino" && t !== THEME)!;
    const a = await member({ texts: { subject: "SOGGETTO-A {nome}", body: "CORPO-A" } });
    const b = await member({ texts: { subject: "SOGGETTO-B {nome}", body: "CORPO-B" } });
    const db = serviceClient();
    for (const [w, name, theme] of [
      [a, "Alessia", THEME],
      [b, "Barnaba", otherTheme],
    ] as const) {
      const done = await Promise.all([
        db.from("wedding_partners").update({ first_name: name }).eq("user_id", w.founder.id),
        db.from("weddings").update({ theme_id: theme }).eq("id", w.weddingId),
      ]);
      for (const r of done) expect(r.error).toBeNull();
    }

    const read = async (who: typeof a) => {
      await call(who.founder.email);
      const found = await messagesTo(APP_CATCHER, who.founder.email);
      expect(found).toHaveLength(1);
      return fullMessage(found[0]!.ID);
    };
    const mailA = await read(a);
    const mailB = await read(b);

    expect(mailA.Subject).toBe("SOGGETTO-A Alessia");
    expect(mailA.Text).toContain("CORPO-A");
    expect(mailA.HTML).toContain(`/brand/email/logo-${THEME}.png`);
    for (const foreign of ["Barnaba", "SOGGETTO-B", "CORPO-B", `logo-${otherTheme}.png`]) {
      expect(mailA.Subject + mailA.Text + mailA.HTML).not.toContain(foreign);
    }
    expect(mailB.Subject).toBe("SOGGETTO-B Barnaba");
    expect(mailB.Text).toContain("CORPO-B");
    expect(mailB.HTML).toContain(`/brand/email/logo-${otherTheme}.png`);
    for (const foreign of ["Alessia", "SOGGETTO-A", "CORPO-A", `logo-${THEME}.png`]) {
      expect(mailB.Subject + mailB.Text + mailB.HTML).not.toContain(foreign);
    }
  });

  it("a new request cancels the previous link", async () => {
    const w = await member();
    await call(w.founder.email);
    await call(w.founder.email);
    const found = await messagesTo(APP_CATCHER, w.founder.email);
    expect(found).toHaveLength(2);
    const tokens = await Promise.all(found.map(async (m) => tokenOf((await fullMessage(m.ID)).Text)));
    const results = await Promise.all(tokens.map(verifies));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("a name with CRLF and a header cannot touch subject, recipient or headers", async () => {
    const w = await member({ texts: { subject: "Ciao {nome}" } });
    const named = await serviceClient()
      .from("wedding_partners")
      .update({ first_name: "Marta\r\nBcc: evil@example.test" })
      .eq("user_id", w.founder.id);
    expect(named.error).toBeNull();
    await call(w.founder.email);
    const found = await messagesTo(APP_CATCHER, w.founder.email);
    expect(found).toHaveLength(1);
    const mail = await fullMessage(found[0]!.ID);
    expect(mail.Subject).not.toMatch(/[\r\n]/);
    expect(mail.To.map((t) => t.Address)).toEqual([w.founder.email]);
    expect(mail.Bcc ?? []).toHaveLength(0);
    expect(await messagesTo(APP_CATCHER, "evil@example.test")).toHaveLength(0);
  });

  it("not a member: default texts and the Giardino logo", async () => {
    const user = await createUser();
    users.push(user.id);
    await call(user.email);
    const found = await messagesTo(APP_CATCHER, user.email);
    expect(found).toHaveLength(1);
    const mail = await fullMessage(found[0]!.ID);
    expect(mail.Subject).toBe("Il tuo accesso a roadmap2yes");
    expect(mail.HTML).toContain("/brand/email/logo-giardino.png");
    expect(await verifies(tokenOf(mail.Text))).toBe(true);
  });

  it("a saved field that is not valid falls back to the default; its text is in no log", async () => {
    const w = await member();
    const bad = "TESTO-NON-VALIDO-SENTINELLA";
    sql(
      `begin; alter table public.email_texts disable trigger email_texts_0_check;` +
        ` insert into public.email_texts (wedding_id, kind, subject, greeting) values ('${w.weddingId}', 'recovery', '${bad}' || E'\\n' || 'x', 'Ciao {nome},');` +
        ` alter table public.email_texts enable trigger email_texts_0_check; commit;`,
    );
    await call(w.founder.email);
    const found = await messagesTo(APP_CATCHER, w.founder.email);
    expect(found).toHaveLength(1);
    const mail = await fullMessage(found[0]!.ID);
    expect(mail.Subject).toBe("Il tuo accesso a roadmap2yes"); // default, field by field
    expect(mail.Text).toContain("Ciao Marta,"); // the valid field is kept
    expect(printed()).not.toContain(bad);
    expect(printed()).toContain("[email-texts] invalid:recovery.subject"); // a code, proving the capture
  });
});

describe("nothing is sent (AC13)", () => {
  it("unknown address: nothing, no user created, no log (a member in the same run gets one)", async () => {
    const w = await member();
    const unknown = uniqueEmail("sconosciuto");
    await call(unknown);
    await call(w.founder.email);
    expect(await messagesTo(APP_CATCHER, w.founder.email)).toHaveLength(1);
    expect(await messagesTo(APP_CATCHER, unknown)).toHaveLength(0);
    expect(await messagesTo(AUTH_CATCHER, unknown)).toHaveLength(0);
    const { data } = await serviceClient().auth.admin.listUsers({ perPage: 1000 });
    expect(data.users.filter((u) => u.email === unknown)).toHaveLength(0);
    expect(printed()).toBe("");
  });

  it("the 6th request for the same address sends nothing (5 per 15 minutes)", async () => {
    const w = await member();
    for (let i = 0; i < 5; i++) await call(w.founder.email);
    expect(await messagesTo(APP_CATCHER, w.founder.email)).toHaveLength(5);
    await call(w.founder.email);
    expect(await messagesTo(APP_CATCHER, w.founder.email)).toHaveLength(5);
    expect(printed()).toBe("");
  });

  it("a send that fails leaves one code, and no address, link or token anywhere", async () => {
    const w = await member();
    const seen: EmailMessage[] = [];
    const failing: EmailSender = {
      transport: "smtp",
      async send(message) {
        seen.push(message);
        return { ok: false, error: `refused ${message.to}`, retryable: true };
      },
    };
    await call(w.founder.email, depsWith(failing));
    expect(seen).toHaveLength(1);
    expect(printed().trim()).toBe("[recovery] send:unknown");
    const token = tokenOf(seen[0]!.text);
    for (const secretValue of [w.founder.email, token, "action_link", "email_otp", "token_hash", SITE]) {
      expect(printed()).not.toContain(secretValue);
    }
  });

  it("a sender that never ends: the 20 s limit is applied (shortened here) with one code", async () => {
    const w = await member();
    const hanging: EmailSender = { transport: "smtp", send: () => new Promise(() => undefined) };
    await call(w.founder.email, depsWith(hanging, 1_500));
    expect(printed().trim()).toBe("[recovery] timeout");
  });
});
