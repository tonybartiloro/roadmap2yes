import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
const saveEmailText = vi.fn();
const previewEmailText = vi.fn();
let claims: { sub?: string } | null = { sub: "u1" };
const db = { auth: { getClaims: () => Promise.resolve({ data: claims ? { claims } : null }) } };

vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => Promise.resolve(db) }));
vi.mock("@/lib/clock", () => ({ getNow: () => Promise.resolve(new Date("2026-12-21T09:00:00Z")) }));
vi.mock("./data", () => ({ saveEmailText: (...a: unknown[]) => saveEmailText(...a) }));
vi.mock("./preview", () => ({ previewEmailText: (...a: unknown[]) => previewEmailText(...a) }));

import { previewEmailTextAction, saveEmailTextAction } from "./actions";

const valid = { kind: "invite", version: null, subject: "S", greeting: "G", body: "B" };

beforeEach(() => {
  vi.clearAllMocks();
  claims = { sub: "u1" };
});

describe("saveEmailTextAction", () => {
  it("without a session: code 'session', nothing is read or written", async () => {
    claims = null;
    expect(await saveEmailTextAction(valid)).toMatchObject({ ok: false, code: "session" });
    claims = {};
    expect(await saveEmailTextAction(valid)).toMatchObject({ ok: false, code: "session" });
    expect(saveEmailText).not.toHaveBeenCalled();
  });

  it.each([
    ["kind outside the enum", { ...valid, kind: "temp_code" }],
    ["version 0", { ...valid, version: 0 }],
    ["version 1.5", { ...valid, version: 1.5 }],
    ["version as a string", { ...valid, version: "1" }],
    ["a field of 20001 characters", { ...valid, body: "x".repeat(20_001) }],
    ["subject as a number", { ...valid, subject: 5 }],
    ["greeting null", { ...valid, greeting: null }],
    ["not an object", "invite"],
    ["a missing field", { kind: "invite", version: null, subject: null, greeting: "" }],
  ])("a bad payload (%s) is refused before any work", async (_name, payload) => {
    expect(await saveEmailTextAction(payload)).toMatchObject({ ok: false, code: "unknown" });
    expect(saveEmailText).not.toHaveBeenCalled();
  });

  it("a good payload reaches the data function with the session's user", async () => {
    saveEmailText.mockResolvedValue({ ok: true, data: { version: 1, written: true, texts: {} } });
    await saveEmailTextAction({ ...valid, version: 2, subject: null });
    expect(saveEmailText).toHaveBeenCalledWith(db, "u1", { kind: "invite", version: 2, subject: null, greeting: "G", body: "B" });
  });

  it("revalidates only when something was written", async () => {
    saveEmailText.mockResolvedValue({ ok: true, data: { version: 1, written: false, texts: {} } });
    await saveEmailTextAction(valid);
    saveEmailText.mockResolvedValue({ ok: false, code: "conflict", message: "x", conflict: {} });
    await saveEmailTextAction(valid);
    expect(revalidatePath).not.toHaveBeenCalled();
    saveEmailText.mockResolvedValue({ ok: true, data: { version: 2, written: true, texts: {} } });
    await saveEmailTextAction(valid);
    expect(revalidatePath).toHaveBeenCalledWith("/altro/testi-email");
    expect(revalidatePath).toHaveBeenCalledWith("/altro/testi-email/[email]", "page");
  });
});

describe("previewEmailTextAction", () => {
  it("a bad payload is 'error' and renders nothing", async () => {
    expect(await previewEmailTextAction({ kind: "nope" })).toEqual({ ok: false, reason: "error" });
    expect(await previewEmailTextAction({ kind: "invite", draft: { subject: 1, greeting: "", body: "" } })).toEqual({ ok: false, reason: "error" });
    expect(previewEmailText).not.toHaveBeenCalled();
  });

  it("passes kind, draft and the clock; the session is checked by the preview itself", async () => {
    previewEmailText.mockResolvedValue({ ok: false, reason: "session" });
    const draft = { subject: null, greeting: "G", body: "B" };
    expect(await previewEmailTextAction({ kind: "temp_code", draft })).toEqual({ ok: false, reason: "session" });
    expect(previewEmailText).toHaveBeenCalledWith(db, "temp_code", draft, new Date("2026-12-21T09:00:00Z"));
  });
});
