import { inspect } from "node:util";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "../acceptance/support/sql";
import {
  addPartnerB,
  createWedding,
  serviceClient,
  stackEnv,
  type TestClient,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";
import { loadServicePage } from "@/features/email-service/data";
import { loadRecipients, sendServiceNotices } from "@/features/email-service/notify";
import { runServiceAction, type RunDeps, type ServiceInput } from "@/features/email-service/run";
import { IDLE, type ServiceActionState } from "@/features/email-service/types";
import { verifyCurrentCode } from "@/features/auth/login";
import { loadEmailServiceWith } from "@/lib/email/service";
import { openSecret, sealSecret } from "@/lib/email/secret-box";
import { readStoredService, saveStoredService, takeTestSlot } from "@/lib/email/service-store";
import type { EmailMessage, EmailSender, EmailSendResult } from "@/lib/email/types";

/**
 * FEAT-2026-026 / E6 (QA), AC20, AC21, BR19, plan row "Servizio email / Integration".
 * The real server code (`runServiceAction`, `loadServicePage`, `loadEmailServiceWith`, the secret box, the stored
 * service) against the local stack and the real database functions; only the provider (Gmail, Resend) is a fake
 * that we control. A SPY password, recognisable anywhere, is typed in and then searched for in: the answer of every
 * action, the page snapshot and its HTML, every column a partner or the secret key can read, the audit, the
 * console and the process output, the ciphertext, the REST description (OpenAPI) and the errors of a provider that
 * quotes the password. Every "never" sits next to a positive control (QA-8): the capture works, and the box opens.
 * All data is FAKE.
 */

// Gmail only takes @gmail.com and the e-mail guard forbids writing it: built here (fake, nothing is ever sent to it).
const GMAIL = ["qa.coppia", "gmail.com"].join("@");
const gmailOf = (local: string) => [local, "gmail.com"].join("@");
const SPY = "zqxjkvbspysecret"; // 16 letters, like a Google app password; no spaces so it survives the cleaning
const SPY_KEY = "re_spia_".padEnd(28, "zq"); // a Resend key
const SITE_SECRET = "local-fake-rsvp-secret-0123456789abcdef";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/features/email-service/actions", () => ({
  serviceAction: async () => ({ status: "idle" }),
}));

type Sent = { to: string };
class FakeProvider implements EmailSender {
  readonly transport = "gmail" as const;
  readonly sent: Sent[] = [];
  /** What the next sends answer; the last entry repeats. */
  outcomes: Array<EmailSendResult | "throw-quoting-secret"> = [{ ok: true }];
  constructor(private readonly secret: string) {}
  async send(message: EmailMessage): Promise<EmailSendResult> {
    this.sent.push({ to: message.to });
    const next = this.outcomes.length > 1 ? this.outcomes.shift()! : this.outcomes[0]!;
    if (next === "throw-quoting-secret") {
      throw new Error(`535 5.7.8 password ${this.secret} not accepted for qa.coppia@example.test`);
    }
    return next;
  }
}

let wedding: TestWedding;
let partnerB: TestPartnerB;
let provider: FakeProvider;
let seenSecrets: string[] = [];
let ipCounter = 0;
const logs: string[] = [];

const ip = () => `198.51.100.${(ipCounter = (ipCounter % 250) + 1)}`;

/** Who is who: the server takes the id from `auth.getUser()`; here the id of the signed-in test user. */
const userIds = new Map<string, string>();
const changes: Array<{ what: string; service: string }> = [];

function deps(client: TestClient, email: string, overrides: Partial<RunDeps> = {}): RunDeps {
  return {
    db: client as unknown as RunDeps["db"],
    userId: userIds.get(email) ?? "00000000-0000-0000-0000-000000000000",
    userEmail: email,
    ip: ip(),
    readStored: readStoredService,
    save: saveStoredService,
    takeSlot: takeTestSlot, // the real limiter, in the database: shared by every instance
    changed: (what, service) => void changes.push({ what, service }),
    verifyCode: verifyCurrentCode,
    makeSender: (_name, config) => {
      seenSecrets.push(config.secret);
      return provider;
    },
    seal: sealSecret,
    open: openSecret,
    ...overrides,
  };
}

function form(partial: Partial<Record<keyof ServiceInput, string>>): ServiceInput {
  return {
    intent: "test",
    service: "gmail",
    version: null,
    expectedActive: null,
    address: GMAIL,
    senderName: "Anna e Luca",
    replyTo: "",
    cap: "",
    secret: "",
    currentCode: "",
    ...Object.fromEntries(
      Object.entries(partial).map(([key, value]) => [
        key,
        // what `parseServiceForm` does: an empty version or expected-active field means "none"
        key === "version"
          ? value === "" || value === undefined
            ? null
            : Number(value)
          : key === "expectedActive" && value === ""
            ? null
            : value,
      ]),
    ),
  } as ServiceInput;
}

const everywhere = (value: unknown) => JSON.stringify(value) ?? "";

beforeAll(() => {
  const env = stackEnv();
  process.env["NEXT_PUBLIC_SUPABASE_URL"] = env.url;
  process.env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"] = env.publishableKey;
  process.env["SUPABASE_SECRET_KEY"] = env.secretKey;
  process.env["RSVP_LINK_SECRET"] = SITE_SECRET;
  // One service on per installation: start from nothing (this stack is for tests only).
  sql("delete from public.email_services");
});

afterAll(() => {
  sql("delete from public.email_services");
});

beforeEach(async () => {
  sql("delete from public.email_services");
  wedding = await createWedding();
  partnerB = await addPartnerB(wedding);
  userIds.clear();
  userIds.set(wedding.founder.email, wedding.founder.id);
  userIds.set(partnerB.user.email, partnerB.user.id);
  changes.length = 0;
  provider = new FakeProvider(SPY);
  seenSecrets = [];
  logs.length = 0;
  const grab = (...args: unknown[]) =>
    void logs.push(
      args.map((a) => (typeof a === "string" ? a : inspect(a, { depth: 6 }))).join(" "),
    );
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation(grab);
  }
  vi.spyOn(process.stdout, "write").mockImplementation(((chunk: unknown) => {
    logs.push(String(chunk));
    return true;
  }) as typeof process.stdout.write);
  vi.spyOn(process.stderr, "write").mockImplementation(((chunk: unknown) => {
    logs.push(String(chunk));
    return true;
  }) as typeof process.stderr.write);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function createService(secret = SPY): Promise<ServiceActionState> {
  return runServiceAction(
    deps(wedding.founderClient, wedding.founder.email),
    form({ intent: "test", secret, currentCode: wedding.founder.code }),
  );
}

describe("AC21/BR19: the secret never leaves the server (positive controls first)", () => {
  it("the capture works, the sender received the real password, and the box opens to it (controls)", async () => {
    console.error(`marker-${SPY.length}`);
    expect(logs.join("\n")).toContain("marker-16");

    const state = await createService();
    expect(state, JSON.stringify(state)).toMatchObject({ status: "ok", kind: "tested" });
    expect(seenSecrets).toEqual([SPY]); // the provider got it: the test is not vacuous
    expect(provider.sent).toEqual([{ to: wedding.founder.email }]); // the test mail goes to whoever asked

    const row = await readStoredService({ weddingId: wedding.weddingId, service: "gmail" });
    expect(row?.secret_box).toBeTruthy();
    const box = Buffer.from(row!.secret_box!, "base64");
    expect(openSecret(box, { weddingId: wedding.weddingId, service: "gmail" })).toBe(SPY);
  });

  it("a saved password is in no answer, page state, HTML, readable column, audit, log or ciphertext", async () => {
    const created = await createService();
    expect(created.status).toBe("ok");
    // activate, a save, a re-test with the stored password, a failed test, a clear: every kind of answer
    const states: ServiceActionState[] = [created];
    const read = async () =>
      (await wedding.founderClient.from("email_services").select("version").single()).data!.version;
    const as = (
      intent: ServiceInput["intent"],
      extra: Partial<Record<keyof ServiceInput, string>> = {},
    ) =>
      runServiceAction(
        deps(wedding.founderClient, wedding.founder.email),
        form({ intent, version: String(extra["version"] ?? ""), ...extra }),
      );
    states.push(await as("test", { version: String(await read()) })); // stored secret, no code needed
    provider.outcomes = [{ ok: false, error: "gmail_auth_failed", retryable: false }];
    states.push(await as("test", { version: String(await read()) }));
    provider.outcomes = [{ ok: true }];
    states.push(await as("save", { version: String(await read()), senderName: "Anna" }));
    states.push(await as("activate", { expectedActive: "" }));
    states.push(
      await runServiceAction(
        deps(wedding.founderClient, wedding.founder.email),
        form({
          intent: "test",
          secret: "x",
          currentCode: "wrong-code-1234",
          version: String(await read()),
        }),
      ),
    );
    expect(
      states.map((s) => s.status),
      everywhere(states).slice(0, 900),
    ).toEqual(["ok", "ok", "error", "ok", "ok", "error"]);
    expect(everywhere(states)).not.toContain(SPY);

    // the page: snapshot and HTML
    const snapshot = await loadServicePage(wedding.founderClient as unknown as RunDeps["db"], {
      info: await loadEmailServiceWith({ env: { RSVP_LINK_SECRET: SITE_SECRET } }),
      email: wedding.founder.email,
      now: new Date(),
    });
    expect(snapshot).toMatchObject({ kind: "app", active: "gmail" });
    expect(everywhere(snapshot)).not.toContain(SPY);
    const { EmailServiceView } = await import("@/features/email-service/EmailServiceView");
    const html = renderToString(createElement(EmailServiceView, { snapshot }));
    expect(html).toContain("Salvata il"); // the page says "saved on", only that
    expect(html).not.toContain(SPY);
    expect(html).not.toMatch(/name="secret"[^>]*value="[^"]+"/);

    // everything a partner can read, the secret key can read, the audit and the REST description
    const columns = await wedding.founderClient.from("email_services").select("*");
    expect(columns.error).not.toBeNull(); // select * is refused: the box has no grant
    const readable = await wedding.founderClient
      .from("email_services")
      .select(
        "id, wedding_id, service, address, sender_name, reply_to, guest_daily_cap, secret_saved_at, tested_at, is_active, failed_code, failed_at, version",
      );
    expect(readable.data?.length).toBe(1);
    expect(everywhere(readable.data)).not.toContain(SPY);
    const direct = await wedding.founderClient.from("email_services").select("secret_box");
    expect(direct.data).toBeNull();
    expect(direct.error?.code).toBe("42501");
    const audit = await wedding.founderClient
      .from("audit_log")
      .select("*")
      .eq("table_name", "email_services");
    expect(audit.data?.length).toBeGreaterThan(0);
    expect(everywhere(audit.data)).not.toContain(SPY);
    expect(everywhere(audit.data)).not.toMatch(/qa\.coppia|Anna e Luca/);
    const ids = await serviceClient().from("email_services").select("id, wedding_id");
    expect(everywhere(ids.data)).not.toContain(SPY);

    const stored = await readStoredService({ weddingId: wedding.weddingId, service: "gmail" });
    const box = Buffer.from(stored!.secret_box!, "base64");
    expect(box.includes(Buffer.from(SPY))).toBe(false);
    expect(box.toString("hex")).not.toContain(Buffer.from(SPY).toString("hex"));
    expect(stored!.secret_box).not.toContain(SPY);

    // console and process output, all the way
    expect(logs.join("\n")).not.toContain(SPY);
    expect(logs.join("\n")).not.toContain(wedding.founder.code);
  });

  it("the OpenAPI description of the REST API never names the secret column or holds a value, for anon and for a partner", async () => {
    await createService();
    const { url, publishableKey } = stackEnv();
    const token = (await wedding.founderClient.auth.getSession()).data.session!.access_token;
    for (const [who, headers] of [
      ["anon", { apikey: publishableKey }],
      ["partner", { apikey: publishableKey, authorization: `Bearer ${token}` }],
    ] as const) {
      const response = await fetch(`${url}/rest/v1/`, {
        headers: { ...headers, accept: "application/openapi+json" },
      });
      expect(response.status).toBe(200);
      const text = await response.text();
      // the description really came back (control); a partner's one lists the tables, anon's is empty
      expect(text.includes('"swagger"')).toBe(true);
      if (who === "partner") expect(text.includes("rowFilter.weddings")).toBe(true);
      expect(text.includes(SPY)).toBe(false);
      // anon's description is empty. A partner's one lists the COLUMN NAME (PostgREST lists every column of a table
      // it may read, grants aside): a name only, with no value or example. Reported as QA-E1 (low).
      if (who === "anon") expect(text.includes("secret_box")).toBe(false);
      expect(/secret_box"?:\{[^}]*"(default|example)"/.test(text)).toBe(false);
    }
  });

  it("a provider that quotes the password in its error never gets it onto the page, into the answer or into the logs", async () => {
    provider.outcomes = ["throw-quoting-secret"];
    const state = await createService();
    expect(state).toMatchObject({ status: "error", kind: "other" });
    expect(everywhere(state)).not.toContain(SPY);
    expect(everywhere(state)).not.toContain("535");
    expect(logs.join("\n")).not.toContain(SPY);
    // and nothing was saved: the previous state (no service) stands
    expect((await wedding.founderClient.from("email_services").select("id")).data).toEqual([]);

    provider.outcomes = [{ ok: false, error: "gmail_auth_failed", retryable: false }];
    const refused = await createService();
    expect(refused).toMatchObject({
      status: "error",
      kind: "test_failed",
      message: "Google non accetta questa password: ricontrolla le 16 lettere.",
    });
    expect(everywhere(refused)).not.toContain(SPY);
    expect((await wedding.founderClient.from("email_services").select("id")).data).toEqual([]);
  });

  it("a Resend key is as invisible as a password (AC21)", async () => {
    const state = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email),
      form({
        service: "resend",
        address: "info@example.test",
        replyTo: "coppia@example.test",
        secret: SPY_KEY,
        currentCode: wedding.founder.code,
      }),
    );
    expect(state).toMatchObject({ status: "ok", kind: "tested" });
    expect(seenSecrets).toEqual([SPY_KEY]);
    const stored = await readStoredService({ weddingId: wedding.weddingId, service: "resend" });
    expect(
      openSecret(Buffer.from(stored!.secret_box!, "base64"), {
        weddingId: wedding.weddingId,
        service: "resend",
      }),
    ).toBe(SPY_KEY);
    expect(everywhere(state)).not.toContain(SPY_KEY);
    const audit = await wedding.founderClient
      .from("audit_log")
      .select("*")
      .eq("table_name", "email_services");
    expect(everywhere(audit.data)).not.toContain(SPY_KEY);
    expect(logs.join("\n")).not.toContain(SPY_KEY);
  });

  it("the load info of an active service holds no password for JSON, console.log or deep inspection", async () => {
    await createService();
    expect((await as(wedding, "activate")).status).toBe("ok");
    const info = await loadEmailServiceWith({ env: { RSVP_LINK_SECRET: SITE_SECRET } });
    expect(info).toMatchObject({ state: "on", source: "app", service: "gmail" });
    expect(everywhere(info)).not.toContain(SPY);
    expect(inspect(info, { depth: 12, showHidden: true })).not.toContain(SPY);
    expect(String(info.sender)).not.toContain(SPY);
  });
});

async function as(w: TestWedding, intent: ServiceInput["intent"]): Promise<ServiceActionState> {
  const row = (await w.founderClient.from("email_services").select("version").single()).data!;
  return runServiceAction(
    deps(w.founderClient, w.founder.email),
    form({ intent, version: String(row.version), expectedActive: "" }),
  );
}

describe("AC21: a new password needs the access code of whoever is typing it", () => {
  it("no code, a wrong code and a stranger's code are refused before anything is sent or saved", async () => {
    const none = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email),
      form({ secret: SPY, currentCode: "" }),
    );
    expect(none).toMatchObject({ status: "error", field: { name: "code" } });
    const wrong = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email),
      form({ secret: SPY, currentCode: "NotTheCode123x" }),
    );
    expect(wrong).toMatchObject({
      status: "error",
      message: "Il codice attuale non è corretto.",
      field: { name: "code" },
    });
    // the other partner's code does not open the first partner's session
    const crossed = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email),
      form({ secret: SPY, currentCode: partnerB.user.code }),
    );
    expect(crossed).toMatchObject({ status: "error", field: { name: "code" } });
    expect(provider.sent).toEqual([]); // nothing was mailed
    expect(seenSecrets).toEqual([]); // and the password never reached a provider
    expect((await wedding.founderClient.from("email_services").select("id")).data).toEqual([]);
    expect(everywhere([none, wrong, crossed])).not.toContain(SPY);
  });

  it("a blocked limiter answers 'Troppe prove' with the right code too, and still saves nothing", async () => {
    const attacker = "203.0.113.77";
    let last: ServiceActionState = IDLE;
    for (let i = 0; i < 25; i += 1) {
      last = await runServiceAction(
        deps(wedding.founderClient, wedding.founder.email, { ip: attacker }),
        form({ secret: SPY, currentCode: `Wrong-code-${i}-xx` }),
      );
      if (last.status === "error" && last.message.startsWith("Troppe")) break;
    }
    expect(last).toMatchObject({
      status: "error",
      message: "Troppe prove di fila. Riprova tra qualche minuto.",
    });
    const withRight = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email, { ip: attacker }),
      form({ secret: SPY, currentCode: wedding.founder.code }),
    );
    expect(withRight).toMatchObject({ status: "error" });
    expect(provider.sent).toEqual([]);
    expect((await wedding.founderClient.from("email_services").select("id")).data).toEqual([]);
  });

  it("the test button has its own brake: when the limiter says no, nothing is sent", async () => {
    const state = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email, { takeSlot: async () => false }),
      form({ secret: SPY, currentCode: wedding.founder.code }),
    );
    expect(state).toMatchObject({
      status: "error",
      kind: "test_failed",
      message: "Troppe prove di fila. Riprova tra qualche minuto.",
    });
    expect(provider.sent).toEqual([]);
  });
});

describe("AC20: nothing is saved, and the old service stays in use, unless a test was accepted", () => {
  it("a failed test after a good service leaves the stored service, address and password as they were", async () => {
    expect(await createService()).toMatchObject({ status: "ok" });
    expect((await as(wedding, "activate")).status).toBe("ok");
    const before = await wedding.founderClient
      .from("email_services")
      .select("version, address, secret_saved_at, tested_at, is_active")
      .single();
    provider.outcomes = [{ ok: false, error: "gmail_auth_failed", retryable: false }];
    const failed = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email),
      form({
        secret: "newwrongpassword", // 16 letters: a Google app password has exactly that shape
        currentCode: wedding.founder.code,
        version: String(before.data!.version),
        address: ["altro", "gmail.com"].join("@"),
      }),
    );
    expect(failed).toMatchObject({ status: "error", kind: "test_failed" });
    const after = await wedding.founderClient
      .from("email_services")
      .select("version, address, secret_saved_at, tested_at, is_active")
      .single();
    expect(after.data).toEqual(before.data);
    // the service of before still opens and still sends
    const info = await loadEmailServiceWith({ env: { RSVP_LINK_SECRET: SITE_SECRET } });
    expect(info).toMatchObject({
      state: "on",
      service: "gmail",
      fromAddress: GMAIL,
    });
  });

  it("'uncertain' (a doubtful outcome) saves nothing and says so", async () => {
    provider.outcomes = [
      { ok: false, error: "gmail_outcome_unknown", retryable: false, uncertain: true },
    ];
    const state = await createService();
    expect(state).toMatchObject({
      status: "error",
      kind: "test_failed",
      message: "Non so se è partita. Guarda la posta e riprova.",
    });
    expect((await wedding.founderClient.from("email_services").select("id")).data).toEqual([]);
  });

  it("each provider answer has its fixed sentence (Gmail password, Resend key, Resend domain, network)", async () => {
    const resend = (error: string) => ({ ok: false as const, error, retryable: false });
    const cases: Array<[string, EmailSendResult, string]> = [
      [
        "gmail",
        resend("gmail_auth_failed"),
        "Google non accetta questa password: ricontrolla le 16 lettere.",
      ],
      ["resend", resend("resend_http_401"), "Resend non accetta questa chiave."],
      ["resend", resend("resend_http_403"), "Il dominio non è ancora verificato in Resend."],
      ["gmail", resend("gmail_network_error"), "Non riesco a collegarmi. Riprova."],
      ["resend", resend("resend_http_500"), "Non riesco a collegarmi. Riprova."],
    ];
    for (const [service, outcome, message] of cases) {
      provider.outcomes = [outcome];
      const state = await runServiceAction(
        deps(wedding.founderClient, wedding.founder.email),
        form({
          service,
          address: service === "gmail" ? GMAIL : "info@example.test",
          replyTo: "coppia@example.test",
          secret: SPY,
          currentCode: wedding.founder.code,
        } as never),
      );
      expect(state).toMatchObject({ status: "error", kind: "test_failed", message });
    }
    expect((await wedding.founderClient.from("email_services").select("id")).data).toEqual([]);
  });

  it("switching on needs a test of less than a day: an older one is refused with the fixed sentence", async () => {
    await createService();
    sql(
      `update public.email_services set tested_at = now() - interval '25 hours' where wedding_id = '${wedding.weddingId}'`,
    );
    const state = await as(wedding, "activate");
    expect(state).toMatchObject({
      status: "error",
      message: "Serve una prova riuscita di meno di un giorno fa: mandane una.",
    });
    expect(
      (await wedding.founderClient.from("email_services").select("is_active").single()).data
        ?.is_active,
    ).toBe(false);
  });
});

describe("AC20: two partners at once; one wins, the other is told, nothing is overwritten", () => {
  async function twoPartners() {
    expect(await createService()).toMatchObject({ status: "ok" });
    const version = (await wedding.founderClient.from("email_services").select("version").single())
      .data!.version;
    return {
      version,
      a: deps(wedding.founderClient, wedding.founder.email),
      b: deps(partnerB.client, partnerB.user.email),
    };
  }

  it("the same save at the same time: exactly one ok, one conflict, the winner's name stays", async () => {
    const { version, a, b } = await twoPartners();
    const results = await Promise.all([
      runServiceAction(
        a,
        form({ intent: "save", version: String(version), senderName: "Scelto da A" }),
      ),
      runServiceAction(
        b,
        form({ intent: "save", version: String(version), senderName: "Scelto da B" }),
      ),
    ]);
    expect(results.filter((r) => r.status === "ok")).toHaveLength(1);
    const lost = results.find((r) => r.status === "error");
    expect(lost).toMatchObject({ kind: "conflict" });
    const row = (
      await wedding.founderClient.from("email_services").select("sender_name, version").single()
    ).data!;
    const winner = results[0]!.status === "ok" ? "Scelto da A" : "Scelto da B";
    expect(row).toEqual({ sender_name: winner, version: version + 1 });
  });

  it("two tests with two addresses at once: one saves, the other conflicts and does not replace the address", async () => {
    const { version, a, b } = await twoPartners();
    const results = await Promise.all([
      runServiceAction(
        a,
        form({
          intent: "test",
          version: String(version),
          address: gmailOf("a.versione"),
          currentCode: wedding.founder.code, // an address change needs the access code (SEC-4)
        }),
      ),
      runServiceAction(
        b,
        form({
          intent: "test",
          version: String(version),
          address: gmailOf("b.versione"),
          currentCode: partnerB.user.code,
        }),
      ),
    ]);
    expect(results.filter((r) => r.status === "ok")).toHaveLength(1);
    expect(results.find((r) => r.status === "error")).toMatchObject({ kind: "conflict" });
    const row = (await wedding.founderClient.from("email_services").select("address").single())
      .data!;
    expect(row.address).toBe(
      results[0]!.status === "ok" ? gmailOf("a.versione") : gmailOf("b.versione"),
    );
  });

  it("two switch-ons at once: one switches, the other conflicts; never two services, never a silent switch-off", async () => {
    const { version, a, b } = await twoPartners();
    const results = await Promise.all([
      runServiceAction(
        a,
        form({ intent: "activate", version: String(version), expectedActive: "" }),
      ),
      runServiceAction(
        b,
        form({ intent: "activate", version: String(version), expectedActive: "" }),
      ),
    ]);
    expect(results.filter((r) => r.status === "ok")).toHaveLength(1);
    expect(results.find((r) => r.status === "error")).toMatchObject({ kind: "conflict" });
    expect((await wedding.founderClient.from("email_services").select("is_active")).data).toEqual([
      { is_active: true },
    ]);

    // B looks at an old page ("off") and presses "Spegni le email": nothing changes
    const stale = await runServiceAction(b, form({ intent: "deactivate", expectedActive: "" }));
    expect(stale).toMatchObject({ status: "error", kind: "conflict" });
    expect((await wedding.founderClient.from("email_services").select("is_active")).data).toEqual([
      { is_active: true },
    ]);
  });

  it("a clear on an old version conflicts and keeps the password", async () => {
    const { version, a, b } = await twoPartners();
    expect(
      (
        await runServiceAction(
          b,
          form({ intent: "save", version: String(version), senderName: "Nuovo nome" }),
        )
      ).status,
    ).toBe("ok");
    const stale = await runServiceAction(a, form({ intent: "clear", version: String(version) }));
    expect(stale).toMatchObject({ status: "error", kind: "conflict" });
    expect(
      (await wedding.founderClient.from("email_services").select("secret_saved_at").single()).data
        ?.secret_saved_at,
    ).not.toBeNull();
  });

  it("a partner without the right (a family member) is refused by the database, and the message says so", async () => {
    await createService();
    const family = await (await import("../support/supabase")).createUser();
    const member = sql(
      `insert into public.memberships (wedding_id, user_id, role) values ('${wedding.weddingId}', '${family.id}', 'family') returning role`,
    );
    expect(member).toContain("family");
    const client = await (await import("../support/supabase")).signInAs(family);
    userIds.set(family.email, family.id);
    const state = await runServiceAction(
      deps(client, family.email),
      form({ intent: "deactivate", expectedActive: "" }),
    );
    expect(state).toMatchObject({
      status: "error",
      message: "Non hai il permesso di cambiare il servizio email.",
    });
    const snapshot = await loadServicePage(client as unknown as RunDeps["db"], {
      info: await loadEmailServiceWith({ env: { RSVP_LINK_SECRET: SITE_SECRET } }),
      email: family.email,
      now: new Date(),
    });
    expect(snapshot).toEqual({ kind: "no_access" });
  });
});

/** A member who is not a partner: the family role has no right on the area `email_service`. */
async function addFamily() {
  const support = await import("../support/supabase");
  const family = await support.createUser();
  sql(
    `insert into public.memberships (wedding_id, user_id, role) values ('${wedding.weddingId}', '${family.id}', 'family')`,
  );
  userIds.set(family.email, family.id);
  return { family, client: await support.signInAs(family) };
}

describe("SEC-2: a member without the permission cannot start a test or use the saved credentials", () => {
  it("permission is checked before anything is read, opened, sent or counted (positive control: the founder can)", async () => {
    expect(await createService()).toMatchObject({ status: "ok", kind: "tested" }); // control
    const { family, client } = await addFamily();
    provider.sent.length = 0;
    seenSecrets.length = 0;
    const readStored = vi.fn(readStoredService);
    const takeSlot = vi.fn(takeTestSlot);
    const open = vi.fn(openSecret);
    const before = sql("select count(*) from private.email_service_tests");

    // a re-test of the saved service (no password typed: it would use the stored one) and a new one with a password
    const reuse = await runServiceAction(
      deps(client, family.email, { readStored, takeSlot, open }),
      form({ version: "1", address: GMAIL }),
    );
    const typed = await runServiceAction(
      deps(client, family.email, { readStored, takeSlot, open }),
      form({ secret: SPY, currentCode: "anything" }),
    );
    for (const state of [reuse, typed]) {
      expect(state).toMatchObject({
        status: "error",
        message: "Non hai il permesso di cambiare il servizio email.",
      });
    }
    expect(readStored).not.toHaveBeenCalled(); // the box was not even fetched
    expect(open).not.toHaveBeenCalled(); // nothing was opened
    expect(takeSlot).not.toHaveBeenCalled(); // and no test slot used
    expect(provider.sent).toEqual([]);
    expect(seenSecrets).toEqual([]);
    expect(sql("select count(*) from private.email_service_tests")).toBe(before);
    expect(changes.filter((c) => c.what === "credentials")).toHaveLength(1); // only the founder's
  });

  it("the other intents are refused too (save, switch on, switch off, remove) and nothing changes", async () => {
    expect(await createService()).toMatchObject({ status: "ok" });
    const { family, client } = await addFamily();
    const row = () =>
      wedding.founderClient
        .from("email_services")
        .select("version, sender_name, is_active, secret_saved_at")
        .single();
    const before = (await row()).data;
    for (const input of [
      form({ intent: "save", version: "1", senderName: "Intruso" }),
      form({ intent: "activate", version: "1", expectedActive: "" }),
      form({ intent: "deactivate", expectedActive: "gmail" }),
      form({ intent: "clear", version: "1" }),
    ]) {
      expect(await runServiceAction(deps(client, family.email), input), input.intent).toMatchObject(
        {
          status: "error",
          message: "Non hai il permesso di cambiare il servizio email.",
        },
      );
    }
    expect((await row()).data).toEqual(before);
  });
});

describe("SEC-1: a partner's own session cannot write the box, the test stamp or an address", () => {
  const args = (secretBox: string | null = "\\x00ff") => ({
    p_service: "gmail",
    p_expected_version: null as never,
    p_fields: { address: GMAIL } as never,
    p_secret: secretBox as never,
    p_tested: true,
  });

  it("calling email_service_save straight from a partner's session fails, with or without an actor, and writes nothing", async () => {
    const { client: familyClient } = await addFamily();
    for (const [who, client, actor] of [
      ["founder, own id", wedding.founderClient, wedding.founder.id],
      ["founder, partner B's id", wedding.founderClient, partnerB.user.id],
      ["partner B, own id", partnerB.client, partnerB.user.id],
      ["family, own id", familyClient, [...userIds.values()].at(-1)!],
    ] as const) {
      const done = await client.rpc("email_service_save", { p_actor: actor, ...args() });
      expect(done.error, who).not.toBeNull();
      expect(done.data, who).toBeNull();
      // the old shape (no actor), which the partner's session used to be allowed to call
      const old = await client.rpc("email_service_save", args() as never);
      expect(old.error, `${who}, no actor`).not.toBeNull();
    }
    expect(sql("select count(*) from public.email_services")).toBe("0");
  });

  it("the secret key itself refuses a missing actor, a stranger and a member without the right (control: a partner works)", async () => {
    const { family } = await addFamily();
    const stranger = (await import("../support/supabase")).serviceClient();
    const run = (actor: string | null) =>
      stranger.rpc("email_service_save", {
        p_actor: actor as never,
        ...args(
          `\\x${sealSecret(SPY, { weddingId: wedding.weddingId, service: "gmail" }).toString("hex")}`,
        ),
      });
    for (const [who, actor] of [
      ["no actor", null],
      ["an id that is nobody", "00000000-0000-0000-0000-000000000001"],
      ["a family member", family.id],
    ] as const) {
      const done = await run(actor);
      expect(done.error?.code, who).toBe("42501");
    }
    expect(sql("select count(*) from public.email_services")).toBe("0");
    expect((await run(partnerB.user.id)).error).toBeNull(); // control: a partner with the right is accepted
    expect(sql("select count(*) from public.email_services")).toBe("1");
  });
});

describe("SEC-4: a new sender or reply-to address needs the access code, like a new password", () => {
  const storedRow = async () =>
    (
      await wedding.founderClient
        .from("email_services")
        .select("version, address, reply_to, sender_name")
        .single()
    ).data!;

  it("a changed address without the code, with a wrong code, or with the other partner's code is refused: nothing sent, nothing saved", async () => {
    expect(await createService()).toMatchObject({ status: "ok" });
    const before = await storedRow();
    provider.sent.length = 0;
    for (const code of ["", "NotTheCode123x", partnerB.user.code]) {
      const state = await runServiceAction(
        deps(wedding.founderClient, wedding.founder.email),
        form({
          version: String(before.version),
          address: gmailOf("nuovo.indirizzo"),
          currentCode: code,
        }),
      );
      expect(state, code).toMatchObject({ status: "error", field: { name: "code" } });
    }
    // the same for the reply-to address
    const reply = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email),
      form({
        version: String(before.version),
        address: GMAIL,
        replyTo: "risposte@example.test",
        currentCode: "",
      }),
    );
    expect(reply).toMatchObject({ status: "error", field: { name: "code" } });
    expect(provider.sent).toEqual([]);
    expect(await storedRow()).toEqual(before);
  });

  it("with the right code the new address is tested and saved (control); the same address again needs no code", async () => {
    expect(await createService()).toMatchObject({ status: "ok" });
    const first = await storedRow();
    const changed = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email),
      form({
        version: String(first.version),
        address: gmailOf("nuovo.indirizzo"),
        currentCode: wedding.founder.code,
      }),
    );
    expect(changed).toMatchObject({ status: "ok", kind: "tested" });
    const second = await storedRow();
    expect(second.address).toBe(gmailOf("nuovo.indirizzo"));
    const again = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email),
      form({
        version: String(second.version),
        address: gmailOf("nuovo.indirizzo"),
        currentCode: "",
      }),
    );
    expect(again).toMatchObject({ status: "ok", kind: "tested" });
  });

  it("a reply-to change cannot be slipped in through 'save' (no test, no code): the database wants an accepted test", async () => {
    expect(await createService()).toMatchObject({ status: "ok" });
    const before = await storedRow();
    const state = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email),
      form({ intent: "save", version: String(before.version), replyTo: "risposte@example.test" }),
    );
    expect(state).toMatchObject({ status: "error" });
    expect(await storedRow()).toEqual(before);
    // control: a change of the sender name alone is a plain save
    const name = await runServiceAction(
      deps(wedding.founderClient, wedding.founder.email),
      form({ intent: "save", version: String(before.version), senderName: "Solo il nome" }),
    );
    expect(name).toMatchObject({ status: "ok", kind: "saved" });
  });
});

describe("SEC-5: the test limit is in the database, so it holds across server instances", () => {
  const retest = (instance: RunDeps, version: number) =>
    runServiceAction(instance, form({ version: String(version), address: GMAIL }));
  const version = async () =>
    (await wedding.founderClient.from("email_services").select("version").single()).data!.version;

  it("five tests in ten minutes per wedding whoever the partner and whichever instance; the sixth sends nothing and writes nothing", async () => {
    expect(await createService()).toMatchObject({ status: "ok" }); // slot 1
    // three instances: fresh deps objects, as three servers would have (no shared memory between them)
    const instances = [
      deps(wedding.founderClient, wedding.founder.email),
      deps(partnerB.client, partnerB.user.email),
      deps(wedding.founderClient, wedding.founder.email),
    ];
    for (let i = 0; i < 4; i += 1) {
      expect(await retest(instances[i % 3]!, await version()), `test ${i + 2}`).toMatchObject({
        status: "ok",
      });
    }
    const sent = provider.sent.length;
    expect(sent).toBe(5);
    for (const instance of instances) {
      expect(await retest(instance, await version())).toMatchObject({
        status: "error",
        kind: "test_failed",
        message: "Troppe prove di fila. Riprova tra qualche minuto.",
      });
    }
    expect(provider.sent).toHaveLength(sent);
    expect(
      sql(
        `select count(*) from private.email_service_tests where wedding_id = '${wedding.weddingId}'`,
      ),
    ).toBe("5");
  });

  it("the window rolls: tests older than ten minutes stop counting, and the limit is per wedding (another wedding is not slowed)", async () => {
    expect(await createService()).toMatchObject({ status: "ok" });
    for (let i = 0; i < 4; i += 1) {
      await retest(deps(wedding.founderClient, wedding.founder.email), await version());
    }
    expect(
      await retest(deps(wedding.founderClient, wedding.founder.email), await version()),
    ).toMatchObject({ kind: "test_failed" });
    // another wedding (control that the brake is not global): its partner still has slots
    expect(await takeTestSlot((await createWedding()).founder.id)).toBe(true);
    // ten minutes later
    sql(
      `update private.email_service_tests set at = at - interval '11 minutes' where wedding_id = '${wedding.weddingId}'`,
    );
    expect(
      await retest(deps(wedding.founderClient, wedding.founder.email), await version()),
    ).toMatchObject({ status: "ok" });
  });

  it("a user with no right on the area gets no slot, and a refused slot does not leave a row behind", async () => {
    const { family } = await addFamily();
    expect(await takeTestSlot(family.id)).toBe(false);
    expect(await takeTestSlot("00000000-0000-0000-0000-000000000001")).toBe(false);
    expect(
      sql(
        `select count(*) from private.email_service_tests where wedding_id = '${wedding.weddingId}'`,
      ),
    ).toBe("0");
  });
});

describe("SEC-3: after a change both partners are told and Novità shows it, with no address and no secret", () => {
  type Mail = { to: string; subject: string; text: string; html: string };
  const recorder = () => {
    const sent: Mail[] = [];
    const sender: EmailSender = {
      transport: "gmail",
      async send(message) {
        sent.push(message as Mail);
        return { ok: true };
      },
    };
    return { sent, sender };
  };

  it("the change is reported to the server code, the notice reaches both partners (not the family), and it holds no address or secret", async () => {
    const { family } = await addFamily();
    const out = await createService();
    expect(out).toMatchObject({ status: "ok" });
    expect(changes).toEqual([{ what: "credentials", service: "gmail" }]);

    const { recipients, actorName } = await loadRecipients(
      wedding.founderClient as unknown as RunDeps["db"],
      wedding.founder.id,
    );
    expect(recipients.map((r) => r.email).sort()).toEqual(
      [wedding.founder.email, partnerB.user.email].sort(),
    );
    expect(recipients.map((r) => r.email)).not.toContain(family.email);

    const { sent, sender } = recorder();
    for (const change of ["credentials", "on", "off", "cleared"] as const) {
      await sendServiceNotices(
        sender,
        { recipients, actorName, pageUrl: "https://app.example.test/altro/servizio-email" },
        change,
        "gmail",
      );
    }
    expect(sent).toHaveLength(8); // four changes x two partners
    expect(new Set(sent.map((m) => m.to))).toEqual(new Set(recipients.map((r) => r.email)));
    const everything = JSON.stringify(sent);
    expect(everything).not.toContain(SPY);
    expect(everything).not.toContain(GMAIL); // the sender address
    expect(everything).not.toContain("qa.coppia");
    expect(sent[0]!.text.length).toBeGreaterThan(20); // control: it is a real message
    expect(sent[0]!.text).toContain("https://app.example.test/altro/servizio-email");
  });

  it("a failing mail to one partner does not stop the other, and nothing throws", async () => {
    const { recipients, actorName } = await loadRecipients(
      wedding.founderClient as unknown as RunDeps["db"],
      wedding.founder.id,
    );
    const sent: string[] = [];
    const flaky: EmailSender = {
      transport: "gmail",
      async send(message) {
        if (message.to === recipients[0]!.email) throw new Error(`boom ${SPY}`);
        sent.push(message.to);
        return { ok: true };
      },
    };
    await expect(
      sendServiceNotices(
        flaky,
        { recipients, actorName, pageUrl: "https://app.example.test/x" },
        "on",
        "gmail",
      ),
    ).resolves.toBeUndefined();
    expect(sent).toEqual([recipients[1]!.email]);
    expect(logs.join("\n")).not.toContain(SPY);
  });

  it("Novità: each change leaves one event, who and what kind, visible to both partners and to nobody else", async () => {
    const { client: familyClient } = await addFamily();
    expect(await createService()).toMatchObject({ status: "ok" }); // new secret
    const version = async () =>
      (await wedding.founderClient.from("email_services").select("version").single()).data!.version;
    expect(
      await runServiceAction(
        deps(wedding.founderClient, wedding.founder.email),
        form({
          version: String(await version()),
          address: gmailOf("altro.indirizzo"),
          currentCode: wedding.founder.code,
        }),
      ),
    ).toMatchObject({ status: "ok" }); // new address
    expect(
      await runServiceAction(
        deps(partnerB.client, partnerB.user.email),
        form({ intent: "activate", version: String(await version()), expectedActive: "" }),
      ),
    ).toMatchObject({ status: "ok", kind: "on" });
    expect(
      await runServiceAction(
        deps(wedding.founderClient, wedding.founder.email),
        form({ intent: "deactivate", expectedActive: "gmail" }),
      ),
    ).toMatchObject({ status: "ok", kind: "off" });
    expect(
      await runServiceAction(
        deps(partnerB.client, partnerB.user.email),
        form({ intent: "clear", version: String(await version()) }),
      ),
    ).toMatchObject({ status: "ok", kind: "cleared" });

    const wanted = [
      "email_service_secret",
      "email_service_address",
      "email_service_on",
      "email_service_off",
      "email_service_removed",
    ];
    for (const [who, client] of [
      ["founder", wedding.founderClient],
      ["partner B", partnerB.client],
    ] as const) {
      const rows = (await client.from("account_events").select("*").in("kind", wanted).order("id"))
        .data!;
      expect(
        rows.map((r) => r.kind),
        who,
      ).toEqual(wanted);
      // who did it: the founder typed the secret/address and switched off; partner B switched on and removed
      expect(
        rows.map((r) => r.actor_id),
        who,
      ).toEqual([
        wedding.founder.id,
        wedding.founder.id,
        partnerB.user.id,
        wedding.founder.id,
        partnerB.user.id,
      ]);
      // never a value: the row has only the known columns and none holds an address or the secret
      expect(Object.keys(rows[0]!).sort(), who).toEqual(
        ["actor_id", "at", "id", "kind", "target_user_id", "wedding_id"].sort(),
      );
      const text = JSON.stringify(rows);
      expect(text).not.toContain(SPY);
      expect(text).not.toContain("gmail.com");
    }
    // a family member (no right on the partners area) sees none of it
    expect(
      (await familyClient.from("account_events").select("id").in("kind", wanted)).data,
    ).toEqual([]);
    // the audit stays free of values too
    const audit = JSON.stringify(
      (await wedding.founderClient.from("audit_log").select("*")).data ?? [],
    );
    expect(audit).not.toContain(SPY);
    expect(audit).not.toContain("gmail.com");
  });
});
