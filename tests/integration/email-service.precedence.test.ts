import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "../acceptance/support/sql";
import { createWedding, serviceClient, stackEnv, type TestWedding } from "../support/supabase";
import { loadServicePage, type Db } from "@/features/email-service/data";
import { RECOVERY_TIMEOUT_MS, sendRecovery } from "@/features/auth/recovery";
import { loadEmailServiceWith, loadEmailStateWith } from "@/lib/email/service";
import { FAKE_RSVP_LINK_SECRET } from "@/lib/app-config";
import { sealSecret } from "@/lib/email/secret-box";
import type { EmailMessage, EmailSendResult } from "@/lib/email/types";
import { GET } from "@/app/api/cron/daily/route";

/**
 * FEAT-2026-026 / E6 (QA), AC20, BR17, BR19, plan rows "Servizio email / Integration" and "Unit": the precedence of
 * EMAIL_TRANSPORT, the `unknown` state, a rotated or missing site secret, a refused access reported from a send, and
 * the recovery e-mail and the daily job running on the service chosen in the app. The real stored service, the real
 * database functions and the real secret box; Gmail is a fake (the module is replaced) and Resend is a fake `fetch`.
 * Every negative case sits next to a positive one. All data is FAKE.
 */

const SPY = "qzxj kvbs pyse cret"; // typed with spaces, like Google shows it
const SPY_COMPACT = "qzxjkvbspysecret";
const SPY_KEY = "re_spia_".padEnd(28, "zq");
const SITE_SECRET = "local-fake-rsvp-secret-0123456789abcdef";
const OTHER_SECRET = "another-site-secret-0123456789abcdefgh";
const CRON = "integration-cron-secret-0123456789";

const gmail = vi.hoisted(() => ({
  configs: [] as Array<{ user: string; appPassword: string; from: string; replyTo?: string }>,
  sent: [] as EmailMessage[],
  outcome: { ok: true } as EmailSendResult,
}));
vi.mock("@/lib/email/gmail", () => ({
  createGmailSender: (config: (typeof gmail.configs)[number]) => {
    gmail.configs.push(config);
    return {
      transport: "gmail" as const,
      async send(message: EmailMessage) {
        gmail.sent.push(message);
        return gmail.outcome;
      },
    };
  },
}));

type ResendCall = { url: string; auth: string | null; body: Record<string, unknown> };
const resend = { calls: [] as ResendCall[], status: 200 };
const realFetch = globalThis.fetch;

let w: TestWedding;
const noRead = () => {
  throw new Error("the stored service must not even be read");
};

async function seed(service: "gmail" | "resend", secret: string, fields: Record<string, unknown>) {
  const box = `\\x${sealSecret(secret, { weddingId: w.weddingId, service }).toString("hex")}`;
  // Save is the secret key's alone now: the server checks the code and runs the test, the database runs as the actor.
  const saved = await serviceClient().rpc("email_service_save", {
    p_actor: w.founder.id,
    p_service: service,
    p_expected_version: null as never,
    p_fields: fields as never,
    p_secret: box,
    p_tested: true,
  });
  expect(saved.error).toBeNull();
}
async function switchOn(service: "gmail" | "resend" | null, expected: "gmail" | "resend" | null) {
  const done = await w.founderClient.rpc("email_service_activate", {
    p_service: service as never,
    p_expected_active: expected as never,
  });
  expect(done.error).toBeNull();
}
const env = (extra: Record<string, string | undefined> = {}) => ({
  RSVP_LINK_SECRET: SITE_SECRET,
  ...extra,
});
const failedCode = async () =>
  (
    await w.founderClient
      .from("email_services")
      .select("failed_code")
      .eq("service", "gmail")
      .single()
  ).data?.failed_code;

beforeAll(() => {
  const stack = stackEnv();
  process.env["NEXT_PUBLIC_SUPABASE_URL"] = stack.url;
  process.env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"] = stack.publishableKey;
  process.env["SUPABASE_SECRET_KEY"] = stack.secretKey;
  process.env["RSVP_LINK_SECRET"] = SITE_SECRET;
  sql("delete from public.email_services");
});
afterAll(() => {
  sql("delete from public.email_services");
});

beforeEach(async () => {
  sql("delete from public.email_services");
  w = await createWedding();
  gmail.configs.length = 0;
  gmail.sent.length = 0;
  gmail.outcome = { ok: true };
  resend.calls.length = 0;
  resend.status = 200;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://api.resend.com/")) return realFetch(input, init);
    const headers = new Headers(init?.headers);
    resend.calls.push({
      url,
      auth: headers.get("authorization"),
      body: JSON.parse(String(init?.body ?? "{}")),
    });
    return new Response(JSON.stringify({ id: "fake-id" }), { status: resend.status });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("precedence: EMAIL_TRANSPORT wins over the app, and the app is not even asked", () => {
  it("with a service ON in the app, `none` is off, `smtp` is the local catcher, and the stored service is never read", async () => {
    await seed("gmail", SPY, { address: "qa.coppia@example.test", sender_name: "Anna e Luca" });
    await switchOn("gmail", null);
    // control: with no EMAIL_TRANSPORT the same stored service is on
    expect(await loadEmailServiceWith({ env: env() })).toMatchObject({
      state: "on",
      source: "app",
      service: "gmail",
    });
    gmail.configs.length = 0; // the control built the app's Gmail sender; from here on nothing may

    for (const value of ["none", "NONE", " none "]) {
      const info = await loadEmailServiceWith({
        env: env({ EMAIL_TRANSPORT: value }),
        read: noRead,
      });
      expect(info, value).toMatchObject({
        state: "off",
        source: "env",
        service: null,
        problem: null,
      });
      expect(
        await info.sender.send({ to: "x@example.test", subject: "s", text: "t", html: "<p>t</p>" }),
      ).toMatchObject({ ok: false, error: "email_disabled" });
    }
    for (const value of ["smtp", "SMTP", "  smtp  "]) {
      const info = await loadEmailServiceWith({
        env: env({ EMAIL_TRANSPORT: value, SMTP_HOST: "127.0.0.1", SMTP_PORT: "54425" }),
        read: noRead,
      });
      expect(info, value).toMatchObject({ state: "on", source: "env", service: "smtp" });
    }
    expect(gmail.configs).toEqual([]); // the app's Gmail was never even built
  });

  it("`smtp` without a host, with a bad port, or on Vercel production is off with a fixed reason; `none` stays off there too", async () => {
    const cases: Array<[Record<string, string>, string | null]> = [
      [{ EMAIL_TRANSPORT: "smtp" }, "not_configured"],
      [{ EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1", SMTP_PORT: "abc" }, "not_configured"],
      [{ EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1", SMTP_PORT: "70000" }, "not_configured"],
      [{ EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1", SMTP_PORT: "0" }, "not_configured"],
      [
        { EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1", VERCEL_ENV: "production" },
        "smtp_production",
      ],
      [{ EMAIL_TRANSPORT: "none", VERCEL_ENV: "production" }, null],
    ];
    for (const [vars, problem] of cases) {
      const info = await loadEmailServiceWith({ env: env(vars), read: noRead });
      expect(info, JSON.stringify(vars)).toMatchObject({ state: "off", source: "env", problem });
    }
  });

  it("any other value (empty, a service name, a typo) falls to the app: the stored service is asked, once", async () => {
    for (const value of [undefined, "", "gmail", "resend", "true", "smtpp"]) {
      const read = vi.fn(async () => null);
      const info = await loadEmailServiceWith({
        env: env(value === undefined ? {} : { EMAIL_TRANSPORT: value }),
        read,
      });
      expect(read, String(value)).toHaveBeenCalledTimes(1);
      expect(info, String(value)).toMatchObject({
        state: "off",
        source: "app",
        problem: "not_configured",
      });
    }
  });
});

describe("what a stored service gives the senders", () => {
  it("Gmail: the opened password (spaces removed), the address, the name and the reply-to reach the sender; caps are 300 and the job's own", async () => {
    await seed("gmail", SPY, {
      address: "qa.coppia@example.test",
      sender_name: "Anna e Luca",
      reply_to: "risposte@example.test",
    });
    await switchOn("gmail", null);
    const info = await loadEmailServiceWith({ env: env({ EMAIL_DAILY_CAP: "50" }) });
    expect(info).toMatchObject({
      state: "on",
      source: "app",
      service: "gmail",
      guestDailyCap: 300,
      jobDailyCap: 50,
      fromAddress: "qa.coppia@example.test",
      replyTo: "risposte@example.test",
    });
    expect(gmail.configs).toEqual([
      {
        user: "qa.coppia@example.test",
        appPassword: SPY_COMPACT,
        from: '"Anna e Luca" <qa.coppia@example.test>',
        replyTo: "risposte@example.test",
      },
    ]);
    const sent = await info.sender.send({
      to: "ospite@example.test",
      subject: "s",
      text: "t",
      html: "<p>t</p>",
    });
    expect(sent).toEqual({ ok: true });
    expect(gmail.sent.map((m) => m.to)).toEqual(["ospite@example.test"]);
  });

  it("Resend: the key goes in the Authorization header only, the reply-to in the body, the daily job is capped at 20 and the guests at 80", async () => {
    await seed("resend", SPY_KEY, {
      address: "info@example.test",
      reply_to: "coppia@example.test",
      sender_name: "Anna e Luca",
    });
    await switchOn("resend", null);
    const info = await loadEmailServiceWith({ env: env({ EMAIL_DAILY_CAP: "50" }) });
    expect(info).toMatchObject({
      state: "on",
      source: "app",
      service: "resend",
      guestDailyCap: 80,
      jobDailyCap: 20,
      replyTo: "coppia@example.test",
    });
    expect(
      await info.sender.send({
        to: "ospite@example.test",
        subject: "s",
        text: "t",
        html: "<p>t</p>",
      }),
    ).toMatchObject({ ok: true });
    expect(resend.calls).toHaveLength(1);
    expect(resend.calls[0]).toMatchObject({
      url: "https://api.resend.com/emails",
      auth: `Bearer ${SPY_KEY}`,
    });
    expect(resend.calls[0]!.body).toMatchObject({
      from: '"Anna e Luca" <info@example.test>',
      to: ["ospite@example.test"],
      reply_to: "coppia@example.test",
    });
    expect(JSON.stringify(resend.calls[0]!.body)).not.toContain(SPY_KEY);
  });

  it("a cap set in the page is used; the job cap with Resend never goes over 20 even when the env asks for more", async () => {
    await seed("resend", SPY_KEY, {
      address: "info@example.test",
      reply_to: "coppia@example.test",
      guest_daily_cap: 1000,
    });
    await switchOn("resend", null);
    expect(await loadEmailServiceWith({ env: env({ EMAIL_DAILY_CAP: "200" }) })).toMatchObject({
      guestDailyCap: 1000,
      jobDailyCap: 20,
    });
    expect(await loadEmailServiceWith({ env: env({ EMAIL_DAILY_CAP: "5" }) })).toMatchObject({
      jobDailyCap: 5,
    });
  });

  it("switched off, or never configured: off from the app, nothing is built", async () => {
    expect(await loadEmailServiceWith({ env: env() })).toMatchObject({
      state: "off",
      source: "app",
      problem: "not_configured",
    });
    await seed("gmail", SPY, { address: "qa.coppia@example.test" });
    expect(await loadEmailServiceWith({ env: env() })).toMatchObject({
      state: "off",
      source: "app",
      service: null,
    }); // saved, not on
    expect(gmail.configs).toEqual([]);
  });
});

describe("unknown is not off: a slow or failed database never says 'the emails are off'", () => {
  it("a read that hangs, throws, or aborts ends as `unknown` within the limit and never throws", async () => {
    const started = Date.now();
    const hangs = await loadEmailServiceWith({
      env: env(),
      limitMs: 80,
      read: () => new Promise(() => undefined),
    });
    expect(hangs).toMatchObject({
      state: "unknown",
      source: "app",
      problem: "database",
      service: null,
    });
    expect(Date.now() - started).toBeLessThan(1500);
    const throws = await loadEmailServiceWith({
      env: env(),
      read: async () => Promise.reject(new Error("boom qa.coppia@example.test")),
    });
    expect(throws).toMatchObject({ state: "unknown", problem: "database" });
    expect(JSON.stringify(throws)).not.toContain("boom");
    const aborts = await loadEmailServiceWith({
      env: env(),
      limitMs: 50,
      read: ({ signal } = {}) =>
        new Promise((_resolve, reject) =>
          signal?.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
    });
    expect(aborts.state).toBe("unknown");
    expect(
      await throws.sender.send({ to: "x@example.test", subject: "s", text: "t", html: "<p>t</p>" }),
    ).toMatchObject({ ok: false, error: "email_disabled" });
  });

  it("with the real database unreachable it is `unknown` (not `off`), and the same call works again once it is back", async () => {
    await seed("gmail", SPY, { address: "qa.coppia@example.test" });
    await switchOn("gmail", null);
    const url = process.env["NEXT_PUBLIC_SUPABASE_URL"];
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54499");
    const down = await loadEmailServiceWith({ env: env(), limitMs: 400 });
    expect(down).toMatchObject({ state: "unknown", problem: "database" });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
    expect(await loadEmailServiceWith({ env: env() })).toMatchObject({
      state: "on",
      service: "gmail",
    }); // control
  });

  it("the page of the service says 'Non riesco a leggere le impostazioni', not 'spente', when the state is unknown", async () => {
    const unknown = await loadEmailServiceWith({
      env: env(),
      read: async () => Promise.reject(new Error("x")),
    });
    const snapshot = await loadServicePage(w.founderClient as unknown as Db, {
      info: unknown,
      email: w.founder.email,
      now: new Date(),
    });
    expect(snapshot).toEqual({ kind: "unknown" });
    const managed = await loadEmailServiceWith({ env: env({ EMAIL_TRANSPORT: "none" }) });
    expect(
      await loadServicePage(w.founderClient as unknown as Db, {
        info: managed,
        email: null,
        now: new Date(),
      }),
    ).toEqual({ kind: "managed" });
  });
});

describe("BR19: a secret that does not open stops the emails and the app says why", () => {
  beforeEach(async () => {
    await seed("gmail", SPY, { address: "qa.coppia@example.test" });
    await switchOn("gmail", null);
  });

  it("a rotated site secret (or the database copied elsewhere) cannot send anything", async () => {
    const info = await loadEmailServiceWith({ env: { RSVP_LINK_SECRET: OTHER_SECRET } });
    expect(info).toMatchObject({
      state: "off",
      source: "app",
      problem: "secret_unreadable",
      service: "gmail",
    });
    expect(
      await info.sender.send({ to: "x@example.test", subject: "s", text: "t", html: "<p>t</p>" }),
    ).toMatchObject({ ok: false, error: "email_disabled" });
    expect(gmail.configs).toEqual([]);
    const snapshot = await loadServicePage(w.founderClient as unknown as Db, {
      info,
      email: w.founder.email,
      now: new Date(),
    });
    expect(snapshot).toMatchObject({ kind: "app", active: "gmail", problem: "unreadable" });
  });

  it("on Vercel the public fake site secret is refused, so the box cannot be opened with the value everybody knows", async () => {
    const info = await loadEmailServiceWith({
      env: { RSVP_LINK_SECRET: FAKE_RSVP_LINK_SECRET, VERCEL_ENV: "preview" },
    });
    expect(info).toMatchObject({ state: "off", problem: "secret_key_missing" });
    expect(gmail.configs).toEqual([]);
  });

  it("a damaged box, or a box moved to another service, is unreadable (nothing is sent with half a password)", async () => {
    sql(
      `update public.email_services set secret_box = overlay(secret_box placing '\\x00'::bytea from 20 for 1) where wedding_id = '${w.weddingId}'`,
    );
    expect(await loadEmailServiceWith({ env: env() })).toMatchObject({
      state: "off",
      problem: "secret_unreadable",
    });
    expect(gmail.configs).toEqual([]);

    // a valid box of the SAME wedding but written for resend, copied into the gmail row
    const wrong = sealSecret(SPY_KEY, { weddingId: w.weddingId, service: "resend" }).toString(
      "hex",
    );
    sql(
      `update public.email_services set secret_box = decode('${wrong}', 'hex') where wedding_id = '${w.weddingId}'`,
    );
    expect(await loadEmailServiceWith({ env: env() })).toMatchObject({
      state: "off",
      problem: "secret_unreadable",
    });
    expect(gmail.configs).toEqual([]);
  });

  it("an unreadable service is not 'accesso rifiutato': it is marked with its own code, never a provider one", async () => {
    await loadEmailServiceWith({ env: { RSVP_LINK_SECRET: OTHER_SECRET } });
    expect(await failedCode()).toBe("secret_unreadable");
    // and the light state (pages, layout) says unreadable, not refused
    expect(await loadEmailStateWith({ env: env() })).toMatchObject({
      state: "off",
      problem: "secret_unreadable",
    });
  });

  it("a missing site secret is a problem of this deployment: it is not written on the row", async () => {
    await loadEmailServiceWith({
      env: { RSVP_LINK_SECRET: FAKE_RSVP_LINK_SECRET, VERCEL_ENV: "preview" },
    });
    expect(await failedCode()).toBeNull();
  });
});

describe("BR19: a refused access seen in any send is recorded, and shown in Home and in the page", () => {
  beforeEach(async () => {
    await seed("gmail", SPY, { address: "qa.coppia@example.test" });
    await switchOn("gmail", null);
  });
  const message = { to: "x@example.test", subject: "s", text: "t", html: "<p>t</p>" };

  it("gmail_auth_failed marks the failure; the service stays on and the page says so; a new accepted test clears it", async () => {
    gmail.outcome = { ok: false, error: "gmail_auth_failed", retryable: false };
    const info = await loadEmailServiceWith({ env: env() });
    expect(info).toMatchObject({ state: "on", problem: null });
    expect(await info.sender.send(message)).toMatchObject({
      ok: false,
      error: "gmail_auth_failed",
    });
    expect(await failedCode()).toBe("gmail_auth_failed");

    const next = await loadEmailServiceWith({ env: env() });
    // a refused access now stops the emails (off), it is not a warning on a service that stays on
    expect(next).toMatchObject({ state: "off", problem: "access_refused" });
    expect(await next.sender.send(message)).toMatchObject({ ok: false, error: "email_disabled" });
    expect(await loadEmailStateWith({ env: env() })).toMatchObject({
      state: "off",
      problem: "access_refused",
    });
    const snapshot = await loadServicePage(w.founderClient as unknown as Db, {
      info: next,
      email: w.founder.email,
      now: new Date(),
    });
    expect(snapshot).toMatchObject({ kind: "app", active: "gmail", problem: "refused" });

    // a late failure of the same (now old) version is not recorded twice
    const version = (await w.founderClient.from("email_services").select("version").single()).data!
      .version;
    await info.sender.send(message);
    expect(
      (await w.founderClient.from("email_services").select("version").single()).data!.version,
    ).toBe(version);

    // an accepted test clears it (the access works again)
    const retest = await serviceClient().rpc("email_service_save", {
      p_actor: w.founder.id,
      p_service: "gmail",
      p_expected_version: version,
      p_fields: {},
      p_secret: null as never,
      p_tested: true,
    });
    expect(retest.error).toBeNull();
    expect(await failedCode()).toBeNull();
  });

  it("Resend 401 and 403 mark the failure (ADR-0010 §9); 429, 5xx, a network error and an uncertain outcome do not", async () => {
    sql("delete from public.email_services");
    await seed("resend", SPY_KEY, {
      address: "info@example.test",
      reply_to: "coppia@example.test",
    });
    await switchOn("resend", null);
    const failure = async () =>
      (
        await w.founderClient
          .from("email_services")
          .select("failed_code")
          .eq("service", "resend")
          .single()
      ).data?.failed_code;
    for (const status of [429, 500, 503]) {
      resend.status = status;
      const info = await loadEmailServiceWith({ env: env() });
      await info.sender.send(message);
      expect(await failure(), String(status)).toBeNull();
    }
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith("https://api.resend.com/")) throw new Error("network down");
      return realFetch(input, init);
    });
    await (await loadEmailServiceWith({ env: env() })).sender.send(message);
    expect(await failure()).toBeNull();
    for (const [status, name, code] of [
      [403, "validation_error", "resend_http_403"], // the domain is not verified
      [403, "suspended_api_key", "resend_http_401"],
      [401, "validation_error", "resend_http_401"],
    ] as const) {
      vi.unstubAllGlobals();
      vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
        String(input).startsWith("https://api.resend.com/")
          ? new Response(JSON.stringify({ name }), { status })
          : realFetch(input, init),
      );
      const info = await loadEmailServiceWith({ env: env() });
      expect(info.state, name).toBe("on");
      await info.sender.send(message);
      expect(await failure(), `${status} ${name}`).toBe(code);
      // the emails stop, and pages (Home) can say it
      expect(await loadEmailStateWith({ env: env() })).toMatchObject({
        state: "off",
        problem: "access_refused",
      });
      sql(
        `update public.email_services set failed_code = null, failed_at = null where wedding_id = '${w.weddingId}'`,
      );
    }
  });

  it("every other Gmail answer (network, 550, doubtful outcome, a bad recipient) leaves the service alone", async () => {
    for (const outcome of [
      { ok: false, error: "gmail_network_error", retryable: true },
      { ok: false, error: "gmail_smtp_550", retryable: false },
      { ok: false, error: "gmail_outcome_unknown", retryable: false, uncertain: true },
      { ok: false, error: "invalid_recipient", retryable: false },
    ] as EmailSendResult[]) {
      gmail.outcome = outcome;
      await (await loadEmailServiceWith({ env: env() })).sender.send(message);
    }
    expect(await failedCode()).toBeNull();
  });
});

describe("the recovery e-mail and the daily job run on the service chosen in the app (AC20)", () => {
  beforeEach(async () => {
    await seed("gmail", SPY, { address: "qa.coppia@example.test", sender_name: "Anna e Luca" });
    await switchOn("gmail", null);
    vi.stubEnv("CRON_SECRET", CRON);
    vi.stubEnv("EMAIL_TRANSPORT", "");
    vi.stubEnv("EMAIL_LINK_SECRET", "integration-test-link-secret-0123456789");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("'Hai dimenticato il codice?' reaches the partner through the stored Gmail, and only him", async () => {
    const info = await loadEmailServiceWith({ env: env() });
    await sendRecovery(
      { email: w.founder.email, ip: "198.51.100.9" },
      {
        client: serviceClient(),
        secret: stackEnv().secretKey,
        sender: info.sender,
        siteUrl: "https://app.example.test",
        timeoutMs: RECOVERY_TIMEOUT_MS,
      },
    );
    expect(gmail.sent.map((m) => m.to)).toEqual([w.founder.email]);
    expect(gmail.sent[0]!.text).toMatch(/token_hash=[^&\s]+&type=recovery/);
    expect(gmail.configs[0]!.appPassword).toBe(SPY_COMPACT);
  });

  it("an address that is not a member gets nothing through the service (no oracle for the 'who can enter')", async () => {
    const info = await loadEmailServiceWith({ env: env() });
    await sendRecovery(
      { email: "nessuno.qa@example.test", ip: "198.51.100.10" },
      {
        client: serviceClient(),
        secret: stackEnv().secretKey,
        sender: info.sender,
        siteUrl: "https://app.example.test",
        timeoutMs: RECOVERY_TIMEOUT_MS,
      },
    );
    expect(gmail.sent).toEqual([]);
  });

  it("the daily job sees the emails ON with the app's service, and OFF once it is switched off", async () => {
    gmail.outcome = { ok: false, error: "gmail_network_error", retryable: true }; // sends fail softly: no reminder is consumed
    const request = () =>
      new Request("http://localhost/api/cron/daily", {
        headers: { authorization: `Bearer ${CRON}` },
      });
    const on = (await (await GET(request())).json()) as { emailEnabled: boolean };
    expect(on.emailEnabled).toBe(true);
    await switchOn(null, "gmail");
    const off = (await (await GET(request())).json()) as { emailEnabled: boolean };
    expect(off.emailEnabled).toBe(false);
  });
});
