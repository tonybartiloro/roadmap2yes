import { beforeEach, describe, expect, it, vi } from "vitest";
import { APPROVED_THEME_IDS } from "@/themes/approved";

class Redirect extends Error {
  constructor(public to: string) {
    super("NEXT_REDIRECT");
  }
}

const redirect = vi.fn((to: string) => {
  throw new Redirect(to);
});
const deleted: string[] = [];
const cookieStore = {
  getAll: () => [{ name: "sb-127-auth-token" }, { name: "sb-127-auth-token.0" }, { name: "theme" }],
  delete: (name: string) => deleted.push(name),
};
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({
  cookies: async () => cookieStore,
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
}));

const auth = {
  getClaims: vi.fn(),
  signOut: vi.fn(),
  signInWithPassword: vi.fn(),
  refreshSession: vi.fn(),
  verifyOtp: vi.fn(),
};
const db = { auth, rpc: vi.fn(), from: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));

const verifyCurrentCode = vi.fn();
vi.mock("./login", () => ({
  verifyCurrentCode,
  limitedPasswordLogin: vi.fn(),
  createThrowawayClient: vi.fn(),
}));
const changeOwnCode = vi.fn();
const changeOwnEmail = vi.fn();
vi.mock("@/features/accounts/admin-ops", () => ({ changeOwnCode, changeOwnEmail }));
vi.mock("./bootstrap", () => ({ ensureBootstrapUser: vi.fn(), isBootstrapEmail: () => false }));
const emailState = vi.fn((): "on" | "off" | "unknown" => "off");
const send = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/email", () => ({
  loadEmailService: async () => ({ state: emailState(), sender: { send } }),
}));
const getActiveThemeId = vi.fn(async () => "giardino");
vi.mock("@/themes/server", () => ({ getActiveThemeId }));

// `after` stores the callback and never runs it: the test decides when (QA-11).
const afterCallbacks: Array<() => unknown> = [];
const after = vi.fn((callback: () => unknown) => {
  afterCallbacks.push(callback);
});
vi.mock("next/server", () => ({ after }));
const sendRecovery = vi.fn(async (input: { email: string; ip: string | null }) => {
  void input;
});
vi.mock("./recovery", () => ({ sendRecovery }));

const {
  signOutAction,
  changeCodeAction,
  changeEmailAction,
  requestRecoveryAction,
  confirmRecoveryAction,
} = await import("./actions");

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};
const IDLE = { status: "idle" } as const;

beforeEach(() => {
  deleted.length = 0;
  afterCallbacks.length = 0;
  vi.clearAllMocks();
  emailState.mockReturnValue("off");
  after.mockImplementation((callback) => {
    afterCallbacks.push(callback);
  });
  sendRecovery.mockImplementation(async () => undefined);
  auth.getClaims.mockResolvedValue({ data: { claims: { sub: "u1", email: "a@example.test" } } });
  auth.signOut.mockResolvedValue({ error: null });
  auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  db.from.mockReturnValue({
    select: () => ({ eq: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }) }),
  });
});

describe("signOutAction (AC62, REV-3, REV-12)", () => {
  it("signs out this device only, clears the sb-* cookies and goes to the login", async () => {
    await expect(signOutAction()).rejects.toMatchObject({ to: "/accesso" });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(deleted).toEqual(["sb-127-auth-token", "sb-127-auth-token.0"]);
  });

  it("clears the cookies even when signOut RETURNS an error (backend unreachable)", async () => {
    auth.signOut.mockResolvedValue({ error: { status: 0, message: "fetch failed" } });
    await expect(signOutAction()).rejects.toMatchObject({ to: "/accesso" });
    expect(deleted).toHaveLength(2);
  });

  it("clears the cookies even when signOut throws", async () => {
    auth.signOut.mockRejectedValue(new TypeError("fetch failed"));
    await expect(signOutAction()).rejects.toMatchObject({ to: "/accesso" });
    expect(deleted).toHaveLength(2);
  });
});

describe("requestRecoveryAction (AC13, ADR-0009, D-1)", () => {
  const APPROVED =
    "Se questo indirizzo può entrare, ti scriviamo a breve un link per scegliere un nuovo codice. Può metterci qualche minuto: guarda anche tra la posta indesiderata.";
  const ask = (email: string) => requestRecoveryAction(IDLE, form({ email }));

  it("registers the work once, does not run it, and answers the approved text", async () => {
    emailState.mockReturnValue("on");
    let order = "";
    after.mockImplementation((callback) => {
      order += "registered;";
      afterCallbacks.push(callback);
    });
    const state = await ask("someone@example.test");
    order += "answered;";
    expect(order).toBe("registered;answered;");
    expect(after).toHaveBeenCalledTimes(1);
    expect(sendRecovery).not.toHaveBeenCalled(); // not before the action returned
    expect(state).toEqual({ status: "success", message: APPROVED });

    await afterCallbacks[0]!();
    // The sender read by the action goes along: `sendRecovery` does not read the service again.
    expect(sendRecovery).toHaveBeenCalledWith({
      email: "someone@example.test",
      ip: "203.0.113.7",
      sender: { send },
    });
  });

  it("answers the same for existing, unknown, error and limit: the outcome is invisible to it", async () => {
    emailState.mockReturnValue("on");
    const answers = [];
    for (const outcome of ["resolves", "rejects", "throws"] as const) {
      sendRecovery.mockImplementationOnce(async () => {
        if (outcome === "rejects") throw new Error("boom");
        if (outcome === "throws") throw new TypeError("limit");
      });
      answers.push(await ask("x@example.test"));
      await Promise.resolve(afterCallbacks.at(-1)!()).catch(() => undefined);
    }
    answers.push(await ask("not an address"));
    for (const answer of answers) expect(answer).toEqual({ status: "success", message: APPROVED });
  });

  it("a malformed address answers the same and registers nothing", async () => {
    emailState.mockReturnValue("on");
    const state = await ask("not an address");
    expect(state).toEqual({ status: "success", message: APPROVED });
    expect(after).not.toHaveBeenCalled();
  });

  it("answers even when the stored work never finishes", async () => {
    emailState.mockReturnValue("on");
    sendRecovery.mockImplementation(() => new Promise<undefined>(() => undefined));
    const state = await ask("x@example.test");
    void afterCallbacks[0]!(); // started and left hanging, like a send that never ends
    expect(state.status).toBe("success");
  });

  it("answers even when `after` is unavailable", async () => {
    emailState.mockReturnValue("on");
    after.mockImplementationOnce(() => {
      throw new Error("outside a request");
    });
    expect(await ask("x@example.test")).toEqual({ status: "success", message: APPROVED });
  });

  it("with emails off: the old failure, `after` not registered", async () => {
    emailState.mockReturnValue("off");
    const state = await ask("x@example.test");
    expect(state).toMatchObject({ status: "error" });
    expect(after).not.toHaveBeenCalled();
  });

  it("with the service unknown: asks to try again (never 'off'), registers nothing", async () => {
    emailState.mockReturnValue("unknown");
    const state = await ask("x@example.test");
    expect(state).toEqual({
      status: "error",
      message: "Adesso non riesco a collegarmi. Riprova tra poco.",
    });
    expect(after).not.toHaveBeenCalled();
    expect(sendRecovery).not.toHaveBeenCalled();
  });

  it("confirming with the service unknown asks to try again and spends no token", async () => {
    emailState.mockReturnValue("unknown");
    const state = await confirmRecoveryAction(
      IDLE,
      form({ tokenHash: "t".repeat(20), newCode: "x" }),
    );
    expect(state).toEqual({
      status: "error",
      message: "Adesso non riesco a collegarmi. Riprova tra poco.",
    });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });
});

describe("a new code stops the phone alerts of the other devices (FEAT-2026-039)", () => {
  const push = "https://push.example.test/this-device";
  const NEW = "Brand-new-code-31";
  const kept = (answer: unknown) =>
    db.rpc.mockReturnValue({ abortSignal: () => Promise.resolve(answer) });
  beforeEach(() => {
    emailState.mockReturnValue("on");
    changeOwnCode.mockResolvedValue({ ok: true });
    verifyCurrentCode.mockResolvedValue({ status: "ok" });
    auth.verifyOtp.mockResolvedValue({
      data: { user: { id: "u1", email: "a@example.test" } },
      error: null,
    });
    kept({ error: null });
  });
  const recover = (fields: Record<string, string> = {}) =>
    confirmRecoveryAction(IDLE, form({ tokenHash: "t".repeat(20), newCode: NEW, ...fields }));

  it("the recovery link keeps the device in use only, after the code is changed", async () => {
    await expect(recover({ push })).rejects.toBeInstanceOf(Redirect);
    expect(db.rpc).toHaveBeenCalledWith("push_keep_only", { p_endpoint: push });
    expect(changeOwnCode.mock.invocationCallOrder[0]!).toBeLessThan(
      db.rpc.mock.invocationCallOrder.at(-1)!,
    );
  });

  it("without the address of this device none is kept", async () => {
    await expect(recover()).rejects.toBeInstanceOf(Redirect);
    expect(db.rpc).toHaveBeenCalledWith("push_keep_only", {});
  });

  it("a code that is not changed leaves the alerts as they are", async () => {
    changeOwnCode.mockResolvedValue({ ok: false, error: "unavailable" });
    expect(await recover({ push })).toMatchObject({ status: "error" });
    expect(db.rpc).not.toHaveBeenCalledWith("push_keep_only", expect.anything());
  });

  it("a failure is noted without the address and never stops who is coming back in", async () => {
    const noted = vi.spyOn(console, "error").mockImplementation(() => undefined);
    kept({ error: { message: `down ${push}` } });
    await expect(recover({ push })).rejects.toBeInstanceOf(Redirect);
    expect(auth.signInWithPassword).toHaveBeenCalled();
    expect(noted.mock.calls.flat().join(" ")).toContain("[push] keep:failed");
    expect(noted.mock.calls.flat().join(" ")).not.toContain(push);
    noted.mockRestore();
  });
});

describe("changeCodeAction (AC56): the current code is required", () => {
  const fields = { currentCode: "Current-code-77", newCode: "Brand-new-code-31" };

  it("a wrong current code never reaches changeOwnCode and is reported on its field", async () => {
    verifyCurrentCode.mockResolvedValue({ status: "invalid" });
    const state = await changeCodeAction(IDLE, form(fields));
    expect(changeOwnCode).not.toHaveBeenCalled();
    expect(state).toMatchObject({ status: "error", field: { name: "currentCode" } });
    expect(verifyCurrentCode).toHaveBeenCalledWith({
      email: "a@example.test",
      code: "Current-code-77",
      ip: "203.0.113.7",
    });
  });

  it("a blocked email gets the same 'troppi tentativi' text and nothing changes", async () => {
    verifyCurrentCode.mockResolvedValue({ status: "blocked" });
    const state = await changeCodeAction(IDLE, form(fields));
    expect(state).toMatchObject({
      status: "error",
      message: expect.stringContaining("Troppi tentativi"),
    });
    expect(changeOwnCode).not.toHaveBeenCalled();
  });

  it("a weak new code is refused before the current code is even checked", async () => {
    const state = await changeCodeAction(IDLE, form({ ...fields, newCode: "short1" }));
    expect(state).toMatchObject({ status: "error", field: { name: "newCode" } });
    expect(verifyCurrentCode).not.toHaveBeenCalled();
    expect(changeOwnCode).not.toHaveBeenCalled();
  });

  it("without a session nothing is checked or changed", async () => {
    auth.getClaims.mockResolvedValue({ data: null });
    const state = await changeCodeAction(IDLE, form(fields));
    expect(state.status).toBe("error");
    expect(verifyCurrentCode).not.toHaveBeenCalled();
    expect(changeOwnCode).not.toHaveBeenCalled();
  });

  it("a verified code changes it on the caller's own id, then signs in again", async () => {
    verifyCurrentCode.mockResolvedValue({ status: "ok" });
    changeOwnCode.mockResolvedValue({ ok: true, userId: "u1" });
    const state = await changeCodeAction(IDLE, form(fields));
    expect(changeOwnCode).toHaveBeenCalledWith(db, "u1", "Brand-new-code-31");
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "a@example.test",
      password: "Brand-new-code-31",
    });
    expect(state.status).toBe("success");
  });
});

describe("changeEmailAction (AC58): twice, plus the current code", () => {
  const fields = {
    newEmail: "new@example.test",
    newEmailConfirm: "new@example.test",
    currentCode: "Current-code-77",
  };

  it("a wrong current code never reaches changeOwnEmail", async () => {
    verifyCurrentCode.mockResolvedValue({ status: "invalid" });
    const state = await changeEmailAction(IDLE, form(fields));
    expect(changeOwnEmail).not.toHaveBeenCalled();
    expect(state).toMatchObject({ status: "error", field: { name: "currentCode" } });
  });

  it("two different emails stop before the current code is checked", async () => {
    const state = await changeEmailAction(
      IDLE,
      form({ ...fields, newEmailConfirm: "x@example.test" }),
    );
    expect(state).toMatchObject({ status: "error", field: { name: "newEmailConfirm" } });
    expect(verifyCurrentCode).not.toHaveBeenCalled();
    expect(changeOwnEmail).not.toHaveBeenCalled();
  });

  it("a blocked email changes nothing", async () => {
    verifyCurrentCode.mockResolvedValue({ status: "blocked" });
    await changeEmailAction(IDLE, form(fields));
    expect(changeOwnEmail).not.toHaveBeenCalled();
  });

  it("a verified code changes the email on the caller's own id", async () => {
    verifyCurrentCode.mockResolvedValue({ status: "ok" });
    changeOwnEmail.mockResolvedValue({
      ok: true,
      userId: "u1",
      oldEmail: "a@example.test",
      newEmail: "new@example.test",
    });
    db.rpc.mockResolvedValue({ data: null, error: null });
    auth.refreshSession.mockResolvedValue({});
    const state = await changeEmailAction(IDLE, form(fields));
    expect(changeOwnEmail).toHaveBeenCalledWith(db, "u1", "new@example.test");
    expect(db.rpc).toHaveBeenCalledWith("sync_my_email");
    expect(state.status).toBe("success");
  });

  it("the notice to the old address carries the logo of the wedding's theme", async () => {
    const theme = APPROVED_THEME_IDS.find((t) => t !== "giardino")!;
    emailState.mockReturnValue("on");
    getActiveThemeId.mockResolvedValue(theme);
    verifyCurrentCode.mockResolvedValue({ status: "ok" });
    changeOwnEmail.mockResolvedValue({
      ok: true,
      userId: "u1",
      oldEmail: "a@example.test",
      newEmail: "new@example.test",
    });
    db.rpc.mockResolvedValue({ data: null, error: null });
    auth.refreshSession.mockResolvedValue({});
    await changeEmailAction(IDLE, form(fields));
    expect(send).toHaveBeenCalledTimes(1);
    const html = (send.mock.calls[0] as unknown as [{ html: string }])[0].html;
    expect(html).toContain(`/brand/email/logo-${theme}.png`);
    emailState.mockReturnValue("off");
  });
});
