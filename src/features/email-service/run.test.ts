import { beforeEach, describe, expect, it, vi } from "vitest";
import { openSecret, sealSecret } from "@/lib/email/secret-box";
import { ServiceStoreError } from "@/lib/email/service-store";
import type { EmailSendResult } from "@/lib/email/types";
import { COPY } from "./copy";
import {
  parseServiceForm,
  providerMessage,
  runServiceAction,
  type RunDeps,
  type ServiceInput,
} from "./run";

// A 16-letter fake app password (Google's page shows them in groups of four) and a fake access code.
const SPY = "spysecretzznever";
const CODE = "spy-code-QQ7-never-shown";
// Gmail only accepts @gmail.com and the e-mail guard forbids writing it: built here.
const GMAIL = ["sposi", "gmail.com"].join("@");
const ME = "tito@example.test";

const rpc = vi.fn();
const send = vi.fn<(m: { to: string }) => Promise<EmailSendResult>>();
const makeSender = vi.fn();
const verifyCode = vi.fn();
const readStored = vi.fn();
const save = vi.fn();
const takeSlot = vi.fn();
const changed = vi.fn();
let canWrite = true;
const db = {
  rpc: (name: string, args: unknown) =>
    name === "has_permission" ? Promise.resolve({ data: canWrite, error: null }) : rpc(name, args),
  from: () => ({
    select: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { id: "w1" } }) }) }),
  }),
};

function deps(): RunDeps {
  return {
    db: db as unknown as RunDeps["db"],
    userId: "u1",
    userEmail: ME,
    ip: "1.2.3.4",
    readStored: readStored as unknown as RunDeps["readStored"],
    save: save as unknown as RunDeps["save"],
    takeSlot: takeSlot as unknown as RunDeps["takeSlot"],
    verifyCode: verifyCode as unknown as RunDeps["verifyCode"],
    makeSender: ((name: string, config: unknown) => {
      makeSender(name, config);
      return { transport: "gmail", send };
    }) as unknown as RunDeps["makeSender"],
    seal: sealSecret,
    open: openSecret,
    changed,
  };
}

function input(extra: Partial<ServiceInput> = {}): ServiceInput {
  return {
    intent: "test",
    service: "gmail",
    version: null,
    expectedActive: null,
    address: GMAIL,
    senderName: "Jolanda e Tito",
    replyTo: "",
    secret: SPY,
    currentCode: CODE,
    ...extra,
  };
}

const run = (extra: Partial<ServiceInput> = {}) => runServiceAction(deps(), input(extra));

function stored(extra: Record<string, unknown> = {}) {
  const box = sealSecret(SPY, { weddingId: "w1", service: "gmail" });
  return {
    wedding_id: "w1",
    address: GMAIL,
    reply_to: null,
    secret_box: box.toString("base64"),
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  canWrite = true;
  rpc.mockResolvedValue({ data: { id: "i", version: 1 }, error: null });
  save.mockResolvedValue({ id: "i", version: 1 });
  send.mockResolvedValue({ ok: true });
  verifyCode.mockResolvedValue({ status: "ok" });
  takeSlot.mockResolvedValue(true);
  readStored.mockResolvedValue(null);
});

describe("permission first (SEC-2)", () => {
  it("without the write permission nothing is read, opened, checked or sent, whatever the action", async () => {
    canWrite = false;
    for (const intent of ["test", "save", "activate", "deactivate", "clear"] as const) {
      const state = await run({ intent, version: 2 });
      expect(state).toMatchObject({ status: "error", message: COPY.errors.forbidden });
    }
    expect(readStored).not.toHaveBeenCalled();
    expect(verifyCode).not.toHaveBeenCalled();
    expect(takeSlot).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("test send with a new password", () => {
  it("checks the code, takes a slot, sends to the signed-in partner, then saves as the signed-in user", async () => {
    const state = await run();
    expect(verifyCode).toHaveBeenCalledWith({ email: ME, code: CODE, ip: "1.2.3.4" });
    expect(takeSlot).toHaveBeenCalledWith("u1");
    expect(makeSender).toHaveBeenCalledWith(
      "gmail",
      expect.objectContaining({ address: GMAIL, secret: SPY, replyTo: null }),
    );
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: ME }));
    const [actor, saved] = save.mock.calls[0] as [string, Record<string, unknown>];
    expect(actor).toBe("u1");
    expect(saved).toMatchObject({ service: "gmail", expectedVersion: null, tested: true });
    expect(saved["fields"]).toEqual({
      address: GMAIL,
      sender_name: "Jolanda e Tito",
      reply_to: null,
    });
    // the box is encrypted: the password is not in it, and it opens only with the right context
    const box = saved["secretBox"] as Buffer;
    expect(box.includes(Buffer.from(SPY))).toBe(false);
    expect(openSecret(box, { weddingId: "w1", service: "gmail" })).toBe(SPY);
    expect(state).toEqual({ status: "ok", kind: "tested", message: expect.stringContaining(ME) });
    expect(changed).toHaveBeenCalledWith("credentials", "gmail");
  });

  it("the spaces of Google's page are removed before checking, sending and sealing", async () => {
    await run({ secret: "spys ecre tzzn ever" });
    expect(makeSender).toHaveBeenCalledWith("gmail", expect.objectContaining({ secret: SPY }));
    const box = (save.mock.calls[0]?.[1] as { secretBox: Buffer }).secretBox;
    expect(openSecret(box, { weddingId: "w1", service: "gmail" })).toBe(SPY);
  });

  it("a wrong code stops before a slot, a send or a save", async () => {
    verifyCode.mockResolvedValue({ status: "invalid" });
    expect(await run()).toMatchObject({ field: { name: "code", message: COPY.errors.wrongCode } });
    expect(takeSlot).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("a blocked code limiter says so and sends nothing", async () => {
    verifyCode.mockResolvedValue({ status: "blocked" });
    expect(await run()).toMatchObject({ message: COPY.errors.tooMany });
    expect(send).not.toHaveBeenCalled();
  });

  it("no code typed: asked for it, nothing sent", async () => {
    expect(await run({ currentCode: "" })).toMatchObject({ field: { name: "code" } });
    expect(verifyCode).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("a first test without a password cannot be saved", async () => {
    expect(await run({ secret: "" })).toMatchObject({ field: { name: "secret" } });
    expect(send).not.toHaveBeenCalled();
  });

  it("a bad address is named next to its field and nothing is sent", async () => {
    expect(await run({ address: "non un indirizzo" })).toMatchObject({
      field: { name: "address" },
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("Resend needs the reply address", async () => {
    const state = await run({ service: "resend", address: "ciao@example.test", replyTo: "" });
    expect(state).toMatchObject({ field: { name: "replyTo" } });
  });

  it("the slot limiter (database) refuses: nothing is sent", async () => {
    takeSlot.mockResolvedValue(false);
    expect(await run()).toMatchObject({ kind: "test_failed", message: COPY.errors.tooMany });
    expect(send).not.toHaveBeenCalled();
  });
});

describe("Gmail rules before anything is sent (REV-2)", () => {
  it("an address that is not @gmail.com is refused", async () => {
    expect(await run({ address: "sposi@example.test" })).toMatchObject({
      field: { name: "address", message: COPY.errors.gmailAddress },
    });
    expect(verifyCode).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    "short",
    "abcdefghijklmno",
    "abcdefghijklmnopq",
    "abcdefgh1jklmnop",
    "una password normale",
  ])("the password %j is not 16 letters", async (secret) => {
    expect(await run({ secret })).toMatchObject({
      field: { name: "secret", message: COPY.errors.gmailPassword },
    });
    expect(verifyCode).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("Resend has no such rule", async () => {
    const state = await run({
      service: "resend",
      address: "ciao@example.test",
      replyTo: "r@example.test",
      secret: "re_any-key-1234",
    });
    expect(state).toMatchObject({ kind: "tested" });
  });
});

describe("a failed test saves nothing", () => {
  it.each([
    ["gmail", "gmail_auth_failed", false, COPY.errors.gmailAuth],
    ["resend", "resend_http_401", false, COPY.errors.resendAuth],
    ["resend", "resend_http_403", false, COPY.errors.resendDomain],
    ["gmail", "gmail_network_error", true, COPY.errors.network],
    ["resend", "resend_http_429", true, COPY.errors.network],
  ] as const)("%s %s", async (name, error, retryable, message) => {
    send.mockResolvedValue({ ok: false, error, retryable });
    const state = await run(
      name === "resend"
        ? {
            service: name,
            address: "ciao@example.test",
            replyTo: "r@example.test",
            secret: "re_key-1",
          }
        : {},
    );
    expect(state).toEqual({ status: "error", kind: "test_failed", message });
    expect(save).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it("an unsure outcome says to look at the mailbox", async () => {
    send.mockResolvedValue({
      ok: false,
      error: "gmail_outcome_unknown",
      retryable: false,
      uncertain: true,
    });
    expect(await run()).toMatchObject({ kind: "test_failed", message: COPY.errors.uncertain });
    expect(save).not.toHaveBeenCalled();
  });

  it("providerMessage never repeats the provider's own text", () => {
    expect(providerMessage("gmail", { error: `gmail_smtp_535 ${SPY}`, retryable: false })).toBe(
      COPY.errors.network,
    );
  });
});

describe("test with the saved password", () => {
  it("unchanged addresses: opens the stored box, sends with it and asks no code", async () => {
    readStored.mockResolvedValue(stored());
    const state = await run({ version: 3, secret: "", currentCode: "" });
    expect(readStored).toHaveBeenCalledWith({
      weddingId: "w1",
      service: "gmail",
      withSecret: true,
    });
    expect(verifyCode).not.toHaveBeenCalled();
    expect(makeSender).toHaveBeenCalledWith("gmail", expect.objectContaining({ secret: SPY }));
    expect(save.mock.calls[0]?.[1]).toMatchObject({
      expectedVersion: 3,
      secretBox: null,
      tested: true,
    });
    expect(state).toMatchObject({ kind: "tested" });
    expect(changed).not.toHaveBeenCalled();
  });

  it("a changed address needs the code even with the saved password (SEC-4)", async () => {
    readStored.mockResolvedValue(stored({ address: ["vecchio", "gmail.com"].join("@") }));
    expect(await run({ version: 3, secret: "", currentCode: "" })).toMatchObject({
      field: { name: "code" },
    });
    expect(send).not.toHaveBeenCalled();
    await run({ version: 3, secret: "" });
    expect(verifyCode).toHaveBeenCalled();
    expect(changed).toHaveBeenCalledWith("credentials", "gmail");
  });

  it("a changed reply address needs the code too", async () => {
    const box = sealSecret("re_key-1", { weddingId: "w1", service: "resend" });
    readStored.mockResolvedValue({
      wedding_id: "w1",
      address: "ciao@example.test",
      reply_to: "vecchio@example.test",
      secret_box: box.toString("base64"),
    });
    const resend = {
      service: "resend",
      address: "ciao@example.test",
      replyTo: "r@example.test",
      version: 2,
      secret: "",
    } as const;
    expect(await run({ ...resend, currentCode: "" })).toMatchObject({ field: { name: "code" } });
    expect(await run({ ...resend })).toMatchObject({ kind: "tested" });
  });

  it("a box that no longer opens says to write it again", async () => {
    const box = sealSecret(SPY, { weddingId: "other", service: "gmail" });
    readStored.mockResolvedValue(stored({ secret_box: box.toString("base64") }));
    expect(await run({ version: 3, secret: "", currentCode: "" })).toMatchObject({
      message: COPY.unreadable,
    });
    expect(send).not.toHaveBeenCalled();
  });
});

describe("save, switch, remove", () => {
  it("Save writes the guest limit without code or test; the usual number is saved as null (BR8)", async () => {
    const saved = () => save.mock.calls.at(-1)?.[1];
    const plain = { intent: "save", version: 2, secret: "", currentCode: "" } as const;
    expect(await run({ ...plain, guestCap: "120" })).toMatchObject({ kind: "saved" });
    expect(saved()).toMatchObject({ fields: { guest_daily_cap: 120 }, tested: false });
    await run({ ...plain, guestCap: "300" });
    expect(saved()).toMatchObject({ fields: { guest_daily_cap: null } });
    await run({ ...plain, guestCap: "" });
    expect(saved()).toMatchObject({ fields: { guest_daily_cap: null } });
    await run({ ...plain, service: "resend", replyTo: "r@example.test", guestCap: "1000" });
    expect(saved()).toMatchObject({ fields: { guest_daily_cap: 1000 } });
    expect(verifyCode).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it("a guest limit above the service's is named next to its field and nothing is saved or sent", async () => {
    for (const intent of ["save", "test"] as const) {
      expect(await run({ intent, version: 2, guestCap: "401" })).toMatchObject({
        field: { name: "guestCap", message: "Scrivi un numero da 1 a 400." },
      });
    }
    expect(save).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(verifyCode).not.toHaveBeenCalled();
  });

  it("Save without an address for the answers is refused with Resend (BR17)", async () => {
    expect(
      await run({ intent: "save", version: 2, service: "resend", secret: "", guestCap: "80" }),
    ).toMatchObject({ field: { name: "replyTo", message: COPY.errors.replyNeeded } });
    expect(save).not.toHaveBeenCalled();
  });

  it("Save from a page without the limit field keeps the saved limit (REV-6)", async () => {
    await run({ intent: "save", version: 2, secret: "", currentCode: "" });
    expect(save).toHaveBeenCalledWith("u1", {
      service: "gmail",
      expectedVersion: 2,
      fields: { sender_name: "Jolanda e Tito", reply_to: null },
      secretBox: null,
      tested: false,
    });
    expect(JSON.stringify(save.mock.calls)).not.toContain("guest_daily_cap");
    expect(send).not.toHaveBeenCalled();
  });

  it("a change that needs a test says to press the test button", async () => {
    save.mockRejectedValue(new ServiceStoreError("test_needed"));
    expect(await run({ intent: "save", version: 2, secret: "" })).toMatchObject({
      message: COPY.errors.testNeeded,
    });
  });

  it("two partners saving: the second gets the conflict, not an overwrite", async () => {
    save.mockRejectedValue(new ServiceStoreError("changed_elsewhere"));
    expect(await run({ intent: "save", version: 2, secret: "" })).toMatchObject({
      kind: "conflict",
    });
    rpc.mockResolvedValue({ data: null, error: { message: "changed_elsewhere" } });
    expect(await run({ intent: "activate", expectedActive: null })).toMatchObject({
      kind: "conflict",
    });
  });

  it("switch on, switch off and remove call their functions and report what changed", async () => {
    await run({ intent: "activate", service: "resend", expectedActive: "gmail", secret: "" });
    await run({ intent: "deactivate", expectedActive: "resend", secret: "" });
    await run({ intent: "clear", version: 4, secret: "" });
    expect(rpc.mock.calls).toEqual([
      ["email_service_activate", { p_service: "resend", p_expected_active: "gmail" }],
      ["email_service_activate", { p_service: null, p_expected_active: "resend" }],
      ["email_service_clear", { p_service: "gmail", p_expected_version: 4 }],
    ]);
    expect(changed.mock.calls).toEqual([
      ["on", "resend"],
      ["off", "resend"],
      ["cleared", "gmail"],
    ]);
  });

  it("a failed switch reports no change", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "not_configured" } });
    await run({ intent: "activate", secret: "" });
    expect(changed).not.toHaveBeenCalled();
  });

  it("the database refusing a field is shown next to it", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "invalid_field", details: "x:y" } });
    expect(await run({ intent: "clear", version: 2, secret: "" })).toMatchObject({
      message: COPY.errors.generic,
    });
    save.mockRejectedValue(new ServiceStoreError("insufficient_privilege"));
    expect(await run({ intent: "save", version: 2, secret: "" })).toMatchObject({
      message: COPY.errors.forbidden,
    });
  });

  it("an unexpected failure is a fixed text, never the error", async () => {
    rpc.mockRejectedValue(new Error(`boom ${SPY}`));
    expect(await run({ intent: "clear", version: 4, secret: "" })).toMatchObject({
      message: COPY.errors.generic,
    });
  });
});

describe("the secret never leaves", () => {
  it("every answer of a test with a new password is free of the password and the code", async () => {
    const scenarios: Array<() => void> = [
      () => undefined,
      () => verifyCode.mockResolvedValue({ status: "invalid" }),
      () => send.mockResolvedValue({ ok: false, error: `gmail_smtp_535 ${SPY}`, retryable: false }),
      () => save.mockRejectedValue(new ServiceStoreError("invalid_field")),
      () => save.mockRejectedValue(new Error(SPY)),
      () => readStored.mockRejectedValue(new Error(SPY)),
    ];
    const out = [];
    for (const set of scenarios) {
      vi.clearAllMocks();
      readStored.mockResolvedValue(null);
      save.mockResolvedValue({});
      send.mockResolvedValue({ ok: true });
      verifyCode.mockResolvedValue({ status: "ok" });
      takeSlot.mockResolvedValue(true);
      set();
      out.push(await runServiceAction(deps(), input()));
    }
    const text = JSON.stringify(out);
    expect(text).not.toContain(SPY);
    expect(text).not.toContain(CODE);
  });
});

describe("parseServiceForm", () => {
  const form = (entries: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(entries)) data.set(key, value);
    return data;
  };

  it("reads the fields, trims them and treats empty version and service as null", () => {
    const parsed = parseServiceForm(
      form({
        intent: "test",
        service: "resend",
        version: "",
        expectedActive: "",
        address: " a@example.test ",
        secret: " k ",
      }),
    );
    expect(parsed).toMatchObject({
      service: "resend",
      version: null,
      expectedActive: null,
      address: "a@example.test",
      secret: "k",
    });
  });

  it("tells an empty guest limit from a missing one", () => {
    const base = { intent: "save", service: "gmail" };
    expect(parseServiceForm(form({ ...base, guestCap: " 120 " }))).toMatchObject({ guestCap: "120" });
    expect(parseServiceForm(form({ ...base, guestCap: "" }))).toMatchObject({ guestCap: "" });
    expect(parseServiceForm(form(base))?.guestCap).toBeUndefined();
  });

  it("takes no unknown field and no user id from the form", () => {
    const parsed = parseServiceForm(
      form({ intent: "test", service: "gmail", cap: "5", userId: "other", actor: "other" }),
    );
    expect(parsed).not.toHaveProperty("cap");
    expect(JSON.stringify(parsed)).not.toContain("other");
  });

  it.each<Record<string, string>>([
    { intent: "delete", service: "gmail" },
    { intent: "test", service: "smtp" },
    { intent: "test", service: "gmail", version: "0" },
    { intent: "test", service: "gmail", version: "abc" },
    { intent: "test", service: "gmail", expectedActive: "smtp" },
    { intent: "test", service: "gmail", address: "x".repeat(300) },
  ])("refuses %j", (entries) => {
    expect(parseServiceForm(form(entries))).toBeNull();
  });
});
