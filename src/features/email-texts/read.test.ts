import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { readStoredTexts, type TextsClient } from "./read";

type Result = { data: unknown; error: { code?: string; message?: string } | null };

/** A fake client: records the filters and answers with `result` (or throws). */
function fake(result: Result | (() => never)) {
  const calls: unknown[][] = [];
  const chain = {
    select: (...a: unknown[]) => (calls.push(["select", ...a]), chain),
    eq: (...a: unknown[]) => (calls.push(["eq", ...a]), chain),
    in: (...a: unknown[]) => (calls.push(["in", ...a]), typeof result === "function" ? result() : Promise.resolve(result)),
  };
  const client = { from: (table: string) => (calls.push(["from", table]), chain) } as unknown as TextsClient;
  return { client, calls };
}

describe("readStoredTexts", () => {
  let error: MockInstance;
  beforeEach(() => {
    error = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  const logged = () => error.mock.calls.map((c) => String(c[0]));

  it("returns the saved rows by kind and asks for this wedding and these kinds only", async () => {
    const { client, calls } = fake({
      data: [
        { kind: "invite", subject: " Ciao {partner} ", greeting: null, body: "Testo" },
        { kind: "digest", subject: null, greeting: null, body: null },
      ],
      error: null,
    });
    const out = await readStoredTexts(client, "w1", ["invite", "digest", "recovery"]);
    expect(out).toEqual({
      invite: { subject: "Ciao {partner}", greeting: null, body: "Testo" },
      digest: { subject: null, greeting: null, body: null },
      recovery: null,
    });
    expect(calls).toContainEqual(["eq", "wedding_id", "w1"]);
    expect(calls).toContainEqual(["in", "kind", ["invite", "digest", "recovery"]]);
    expect(logged()).toEqual([]);
  });

  it("a missing table gives null for every kind and a code-only log", async () => {
    const { client } = fake({ data: null, error: { code: "PGRST205", message: "Could not find the table SECRET" } });
    const out = await readStoredTexts(client, "w1", ["invite", "reminder"]);
    expect(out).toEqual({ invite: null, reminder: null });
    expect(logged()).toEqual(["[email-texts] read:PGRST205"]);
  });

  it("an error without a safe code logs 'unknown'", async () => {
    const { client } = fake({ data: null, error: { code: "weird code with the text inside", message: "x" } });
    await readStoredTexts(client, "w1", ["invite"]);
    expect(logged()).toEqual(["[email-texts] read:unknown"]);
  });

  it("an invalid field becomes null alone and the log has field and reason, never the text", async () => {
    const secret = "TESTO-SEGRETO http://x";
    const { client } = fake({
      data: [{ kind: "digest", subject: secret, greeting: "Ciao {nome},", body: "{link}" }],
      error: null,
    });
    const out = await readStoredTexts(client, "w1", ["digest"]);
    expect(out.digest).toEqual({ subject: null, greeting: "Ciao {nome},", body: null });
    expect(logged()).toEqual([
      "[email-texts] invalid:digest.subject:web_address",
      "[email-texts] invalid:digest.body:unknown_placeholder",
    ]);
    expect(logged().join("")).not.toContain("SEGRETO");
  });

  it("a stored reminder subject is invalid (not editable)", async () => {
    const { client } = fake({ data: [{ kind: "reminder", subject: "x", greeting: null, body: null }], error: null });
    const out = await readStoredTexts(client, "w1", ["reminder"]);
    expect(out.reminder).toEqual({ subject: null, greeting: null, body: null });
    expect(logged()).toEqual(["[email-texts] invalid:reminder.subject:not_editable"]);
  });

  it("never throws: a client that throws gives null and a code", async () => {
    const { client } = fake(() => {
      throw new Error("boom TESTO");
    });
    await expect(readStoredTexts(client, "w1", ["invite"])).resolves.toEqual({ invite: null });
    expect(logged()).toEqual(["[email-texts] read:exception"]);
  });

  it("no wedding (a member-less sender) or no kinds: null, no query", async () => {
    const { client, calls } = fake({ data: [], error: null });
    expect(await readStoredTexts(client, null, ["recovery"])).toEqual({ recovery: null });
    expect(await readStoredTexts(client, "w1", [])).toEqual({});
    expect(calls).toEqual([]);
  });

  it("ignores rows of kinds that were not asked for and tolerates data: null", async () => {
    const stray = fake({ data: [{ kind: "recovery", subject: "x", greeting: null, body: null }], error: null });
    expect(await readStoredTexts(stray.client, "w1", ["invite"])).toEqual({ invite: null });
    const empty = fake({ data: null, error: null });
    expect(await readStoredTexts(empty.client, "w1", ["invite"])).toEqual({ invite: null });
  });
});
