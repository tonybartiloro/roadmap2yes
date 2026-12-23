import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPROVED_THEME_IDS } from "@/themes/approved";

vi.mock("server-only", () => ({}));
const createAdminClient = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
const loadEmailService = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email", () => ({ loadEmailService }));

const { sendRecovery, RECOVERY_TIMEOUT_MS } = await import("./recovery");
const { recoveryEmailKey, recoveryIpKey } = await import("./limiter-keys");

const SECRET = "unit-secret-not-real";
const EMAIL = "marta.unit@example.test";
const IP = "203.0.113.50";
const TOKEN = "tokenhash0123456789abcdef";
const SITE = "https://app.example.test";
const THEME = APPROVED_THEME_IDS.find((t) => t !== "giardino")!;

type Opts = {
  take?: { data?: unknown; error?: { code?: string } | null } | "throw";
  generate?: { data?: unknown; error?: { code?: string } | null } | "throw";
  partner?: { data: unknown[] | null; error?: unknown } | "throw";
  theme?: string | null | "throw";
  texts?: { data: unknown[] | null; error?: { code?: string } | null };
  send?: (m: { to: string }) => Promise<unknown>;
};

function setup(o: Opts = {}) {
  const rpc = vi.fn(async (...args: unknown[]) => {
    void args;
    if (o.take === "throw") throw new Error(`down ${EMAIL}`);
    return o.take ?? { data: { allowed: true }, error: null };
  });
  const generateLink = vi.fn(async (...args: unknown[]) => {
    void args;
    if (o.generate === "throw") throw new Error(`down ${TOKEN}`);
    return (
      o.generate ?? {
        data: {
          properties: { hashed_token: TOKEN, action_link: `${SITE}/x?token=${TOKEN}`, email_otp: "123456" },
          user: { id: "user-1", email: EMAIL },
        },
        error: null,
      }
    );
  });
  // Every filter the code applies is recorded, so a missing or swapped `.eq` makes a test fail (SR-1).
  const eqs: Array<[string, string, unknown]> = [];
  const eqOf =
    <T extends object>(table: string, next: T) =>
    (column: string, value: unknown): T => {
      eqs.push([table, column, value]);
      return next;
    };
  const from = vi.fn((table: string) => {
    if (table === "wedding_partners") {
      const result = async () => {
        if (o.partner === "throw") throw new Error("down");
        return (
          o.partner ?? {
            data: [{ wedding_id: "w1", first_name: "Marta", label: null }],
            error: null,
          }
        );
      };
      return { select: () => ({ eq: eqOf(table, { limit: result }) }) };
    }
    if (table === "weddings") {
      const result = async () => {
        if (o.theme === "throw") throw new Error("down");
        return { data: { theme_id: o.theme === undefined ? THEME : o.theme }, error: null };
      };
      return { select: () => ({ eq: eqOf(table, { maybeSingle: result }) }) };
    }
    const result = async () => o.texts ?? { data: [], error: null };
    return { select: () => ({ eq: eqOf(table, { in: result }) }) };
  });
  const sent: Array<{ to: string; subject: string; html: string; text: string }> = [];
  const sender = {
    transport: "smtp" as const,
    send: vi.fn(async (m: { to: string; subject: string; html: string; text: string }) => {
      sent.push(m);
      return o.send ? o.send(m) : { ok: true };
    }),
  };
  const client = { rpc, from, auth: { admin: { generateLink } } };
  const deps = {
    client: client as never,
    secret: SECRET,
    sender: sender as never,
    siteUrl: SITE,
    timeoutMs: RECOVERY_TIMEOUT_MS,
  };
  return { deps, rpc, from, generateLink, sender, sent, eqs };
}

let logged: string[];
beforeEach(() => {
  logged = [];
  const capture = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
  vi.spyOn(console, "error").mockImplementation(capture);
  vi.spyOn(console, "log").mockImplementation(capture);
  vi.spyOn(console, "warn").mockImplementation(capture);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const run = (deps: ReturnType<typeof setup>["deps"]) => sendRecovery({ email: EMAIL, ip: IP }, deps);
const noSecrets = () => {
  const output = logged.join("\n");
  for (const secret of [EMAIL, TOKEN, "123456", "action_link", "token_hash", SITE]) {
    expect(output).not.toContain(secret);
  }
};

describe("log capture control (QA-8)", () => {
  it("sees a marker, so the silent cases below mean something", () => {
    console.error("[recovery] marker");
    expect(logged).toEqual(["[recovery] marker"]);
  });
});

describe("sendRecovery: happy path", () => {
  it("takes the limit with prefixed keys, builds the link and sends one email", async () => {
    const s = setup();
    await run(s.deps);
    expect(s.rpc).toHaveBeenCalledWith("recovery_take", {
      p_email_key: recoveryEmailKey(SECRET, EMAIL),
      p_ip_key: recoveryIpKey(SECRET, IP),
    });
    expect(s.generateLink).toHaveBeenCalledWith({ type: "recovery", email: EMAIL });
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]!.to).toBe(EMAIL);
    expect(s.sent[0]!.text).toContain(`${SITE}/auth/conferma?token_hash=${TOKEN}&type=recovery`);
    expect(s.sent[0]!.html).toContain(`/brand/email/logo-${THEME}.png`);
    expect(logged).toEqual([]);
  });

  it("greets the member by name when the saved greeting asks for it", async () => {
    const s = setup({
      texts: { data: [{ kind: "recovery", subject: null, greeting: "Ciao {nome},", body: null }], error: null },
    });
    await run(s.deps);
    expect(s.sent[0]!.text).toContain("Ciao Marta,");
  });

  it("uses the saved texts of THAT wedding and the id Auth returned", async () => {
    const s = setup({
      texts: { data: [{ kind: "recovery", subject: "Oggetto nostro", greeting: null, body: null }], error: null },
    });
    await run(s.deps);
    expect(s.sent[0]!.subject).toBe("Oggetto nostro");
    // Only the user Auth returned, and only that wedding (ADR-0009 decision 3).
    expect(s.eqs).toEqual([
      ["wedding_partners", "user_id", "user-1"],
      ["weddings", "id", "w1"],
      ["email_texts", "wedding_id", "w1"],
    ]);
  });

  it("without an IP, only the email key is sent", async () => {
    const s = setup();
    await sendRecovery({ email: EMAIL, ip: null }, s.deps);
    expect(s.rpc).toHaveBeenCalledWith("recovery_take", {
      p_email_key: recoveryEmailKey(SECRET, EMAIL),
    });
  });

  it.each([
    ["not a member", { partner: { data: [], error: null } }],
    ["partner read fails", { partner: { data: null, error: { code: "42501" } } }],
    ["partner read throws", { partner: "throw" as const }],
    ["theme read throws", { theme: "throw" as const }],
  ])("%s: still one email, defaults where the data is missing, no log", async (_n, opts) => {
    const s = setup(opts as Opts);
    await run(s.deps);
    expect(s.sent).toHaveLength(1);
    expect(logged).toEqual([]);
    if (_n === "not a member") expect(s.sent[0]!.html).toContain("/brand/email/logo-giardino.png");
  });

  it("a hostile name cannot touch the recipient or the subject", async () => {
    const s = setup({
      partner: { data: [{ wedding_id: "w1", first_name: "A\r\nBcc: x@example.test", label: null }], error: null },
      texts: {
        data: [{ kind: "recovery", subject: "per {nome}", greeting: "Ciao {nome},", body: null }],
        error: null,
      },
    });
    await run(s.deps);
    expect(s.sent[0]!.text).toContain("Ciao A"); // control: the name is really placed
    expect(s.sent[0]!.to).toBe(EMAIL);
    expect(s.sent[0]!.subject).toMatch(/^per A/);
    expect(s.sent[0]!.subject).not.toMatch(/[\r\n]/);
  });
});

describe("sendRecovery: nothing is sent", () => {
  it("limit reached: no link, no send, no log", async () => {
    const s = setup({ take: { data: { allowed: false }, error: null } });
    await run(s.deps);
    expect(s.generateLink).not.toHaveBeenCalled();
    expect(s.sender.send).not.toHaveBeenCalled();
    expect(logged).toEqual([]);
  });

  it("missing function (PGRST202): fails closed with one code", async () => {
    const s = setup({ take: { data: null, error: { code: "PGRST202" } } });
    await run(s.deps);
    expect(s.generateLink).not.toHaveBeenCalled();
    expect(s.sender.send).not.toHaveBeenCalled();
    expect(logged).toEqual(["[recovery] limiter:PGRST202"]);
  });

  it("limiter that throws (does not answer): fails closed, no address in the log", async () => {
    const s = setup({ take: "throw" });
    await run(s.deps);
    expect(s.sender.send).not.toHaveBeenCalled();
    expect(logged).toEqual(["[recovery] unexpected"]);
    noSecrets();
  });

  it("limiter answer without `allowed: true`: nothing", async () => {
    const s = setup({ take: { data: null, error: null } });
    await run(s.deps);
    expect(s.generateLink).not.toHaveBeenCalled();
  });

  it("unknown address (user_not_found): nothing and no log", async () => {
    const s = setup({ generate: { data: null, error: { code: "user_not_found" } } });
    await run(s.deps);
    expect(s.sender.send).not.toHaveBeenCalled();
    expect(logged).toEqual([]);
  });

  it("generateLink error: one code", async () => {
    const s = setup({ generate: { data: null, error: { code: "unexpected_failure" } } });
    await run(s.deps);
    expect(s.sender.send).not.toHaveBeenCalled();
    expect(logged).toEqual(["[recovery] link:unexpected_failure"]);
  });

  it("generateLink with no usable token or user: one code", async () => {
    const s = setup({ generate: { data: { properties: {}, user: null }, error: null } });
    await run(s.deps);
    expect(logged).toEqual(["[recovery] link:no_token"]);
  });

  it("generateLink that throws: no exception, one code, nothing leaked", async () => {
    const s = setup({ generate: "throw" });
    await expect(run(s.deps)).resolves.toBeUndefined();
    expect(logged).toEqual(["[recovery] unexpected"]);
    noSecrets();
  });

  it("sender that reports a failure: one code, even if its text holds the address", async () => {
    const s = setup({ send: async () => ({ ok: false, error: `bounce ${EMAIL}`, retryable: true }) });
    await run(s.deps);
    expect(logged).toEqual(["[recovery] send:unknown"]);
    noSecrets();
  });

  it("sender with a code: the code is kept", async () => {
    const s = setup({ send: async () => ({ ok: false, error: "resend_429", retryable: true }) });
    await run(s.deps);
    expect(logged).toEqual(["[recovery] send:resend_429"]);
  });

  it("sender that throws: no exception, one code", async () => {
    const s = setup({
      send: async () => {
        throw new Error(`smtp ${EMAIL} ${TOKEN}`);
      },
    });
    await expect(run(s.deps)).resolves.toBeUndefined();
    expect(logged).toEqual(["[recovery] unexpected"]);
    noSecrets();
  });

  it("the default dependencies failing to build do not throw", async () => {
    loadEmailService.mockRejectedValue(new Error(`boom ${EMAIL}`));
    await expect(sendRecovery({ email: EMAIL, ip: IP })).resolves.toBeUndefined();
    expect(logged).toEqual(["[recovery] unexpected"]);
    noSecrets();
  });

  it("with the sender passed by the action, the service is not read again", async () => {
    loadEmailService.mockClear();
    createAdminClient.mockImplementation(() => {
      throw new Error("stop here");
    });
    await sendRecovery({ email: EMAIL, ip: IP, sender: { transport: "smtp", send: vi.fn() } });
    expect(loadEmailService).not.toHaveBeenCalled();
    expect(createAdminClient).toHaveBeenCalledTimes(1);
    createAdminClient.mockReset();
  });

  it.each(["unknown", "off"] as const)(
    "service %s: nothing is taken from the limits, nothing is sent, one code in the log",
    async (state) => {
      loadEmailService.mockResolvedValue({ state, sender: { send: vi.fn() } });
      createAdminClient.mockClear();
      await expect(sendRecovery({ email: EMAIL, ip: IP })).resolves.toBeUndefined();
      expect(createAdminClient).not.toHaveBeenCalled();
      expect(logged).toEqual([`[recovery] service:${state}`]);
      noSecrets();
    },
  );
});

describe("sendRecovery: 20 s overall limit", () => {
  it("a send that never ends is abandoned with one code; a late failure logs nothing", async () => {
    vi.useFakeTimers();
    let release: (value: unknown) => void = () => undefined;
    const s = setup({ send: () => new Promise((resolve) => (release = resolve)) });
    const done = run(s.deps);
    await vi.advanceTimersByTimeAsync(RECOVERY_TIMEOUT_MS - 1);
    expect(logged).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await expect(done).resolves.toBeUndefined();
    expect(logged).toEqual(["[recovery] timeout"]);
    release({ ok: false, error: "late", retryable: false });
    await vi.advanceTimersByTimeAsync(10);
    expect(logged).toEqual(["[recovery] timeout"]);
  });

  it("a limiter that never answers: timeout, nothing sent", async () => {
    vi.useFakeTimers();
    const s = setup();
    s.rpc.mockImplementation(() => new Promise(() => undefined));
    const done = run(s.deps);
    await vi.advanceTimersByTimeAsync(RECOVERY_TIMEOUT_MS);
    await done;
    expect(s.sender.send).not.toHaveBeenCalled();
    expect(logged).toEqual(["[recovery] timeout"]);
  });

  it("a slow step that finishes after the limit does not send", async () => {
    vi.useFakeTimers();
    const s = setup();
    let finish: (value: unknown) => void = () => undefined;
    s.generateLink.mockImplementation(
      () => new Promise<never>((resolve) => (finish = resolve as (value: unknown) => void)),
    );
    const done = run(s.deps);
    await vi.advanceTimersByTimeAsync(RECOVERY_TIMEOUT_MS);
    await done;
    finish({ data: { properties: { hashed_token: TOKEN }, user: { id: "u", email: EMAIL } }, error: null });
    await vi.advanceTimersByTimeAsync(10);
    expect(s.sender.send).not.toHaveBeenCalled();
  });
});
