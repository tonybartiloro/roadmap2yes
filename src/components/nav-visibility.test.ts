import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { navVisibility } from "./nav-visibility";

type Reply = { data: unknown; error: unknown };
type Answer = () => Promise<Reply>;

/** A query builder double: `.abortSignal()` returns itself, awaiting it gives the reply. */
function builder(reply: Answer) {
  const b: Record<string, unknown> = {};
  b["select"] = () => b;
  b["limit"] = () => b;
  b["abortSignal"] = () => b;
  b["maybeSingle"] = () => reply();
  b["then"] = (resolve: (r: Reply) => unknown, reject: (e: unknown) => unknown) =>
    reply().then(resolve, reject);
  return b;
}

/** `permissions` maps an area to its answer; the wedding read has its own. */
function fakeDb(wedding: Answer, permissions: Record<string, Answer>) {
  return {
    from: () => builder(wedding),
    rpc: (_fn: string, args: { p_area: string }) => builder(permissions[args.p_area]!),
  } as unknown as SupabaseClient<Database>;
}

const ok = (data: unknown): Answer => async () => ({ data, error: null });
const fail: Answer = async () => ({ data: null, error: { message: "boom" } });
const both = (a: Answer, b: Answer = a) => ({ guests: a, gifts: b });
const W = ok({ id: "w" });

/** Never answers; rejects only when the signal passed to `abortSignal` fires. */
function hanging(): Record<string, unknown> {
  let signal: AbortSignal | undefined;
  const b: Record<string, unknown> = {};
  const wait = () =>
    new Promise<Reply>((_, reject) => {
      signal?.addEventListener("abort", () => reject(signal?.reason));
    });
  b["select"] = () => b;
  b["limit"] = () => b;
  b["abortSignal"] = (s: AbortSignal) => {
    signal = s;
    return b;
  };
  b["maybeSingle"] = wait;
  b["then"] = (resolve: (r: Reply) => unknown, reject: (e: unknown) => unknown) =>
    wait().then(resolve, reject);
  return b;
}

describe("navVisibility", () => {
  it("follows has_permission for each area on its own", async () => {
    expect(await navVisibility(fakeDb(W, both(ok(true))))).toEqual({ guests: true, gifts: true });
    expect(await navVisibility(fakeDb(W, both(ok(false))))).toEqual({
      guests: false,
      gifts: false,
    });
    expect(await navVisibility(fakeDb(W, both(ok(true), ok(false))))).toEqual({
      guests: true,
      gifts: false,
    });
    expect(await navVisibility(fakeDb(W, both(ok(false), ok(true))))).toEqual({
      guests: false,
      gifts: true,
    });
  });

  it("a slow permission keeps its own item and does not hide the other one", async () => {
    const db = {
      from: () => builder(W),
      rpc: (_fn: string, args: { p_area: string }) =>
        args.p_area === "gifts" ? hanging() : builder(ok(false)),
    } as unknown as SupabaseClient<Database>;
    expect(await navVisibility(db, 5)).toEqual({ guests: false, gifts: true });
  });

  it("a slow database (aborted by the timeout) keeps both items", async () => {
    const db = { from: hanging, rpc: hanging } as unknown as SupabaseClient<Database>;
    expect(await navVisibility(db, 1)).toEqual({ guests: true, gifts: true });
  });

  it("is fail-open: errors, a thrown query and no visible wedding keep the items", async () => {
    const open = { guests: true, gifts: true };
    expect(await navVisibility(fakeDb(fail, both(ok(false))))).toEqual(open);
    expect(await navVisibility(fakeDb(ok(null), both(ok(false))))).toEqual(open);
    expect(await navVisibility(fakeDb(W, both(fail)))).toEqual(open);
    const throwing: Answer = async () => {
      throw new Error("network");
    };
    expect(await navVisibility(fakeDb(W, both(throwing)))).toEqual(open);
    // An error on one area does not touch the other's explicit "no".
    expect(await navVisibility(fakeDb(W, both(ok(false), fail)))).toEqual({
      guests: false,
      gifts: true,
    });
  });
});
