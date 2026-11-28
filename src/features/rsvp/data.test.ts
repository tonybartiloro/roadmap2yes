import { describe, expect, it } from "vitest";
import type { Db } from "@/features/guests/data";
import { LINK_ERROR } from "./constants";
import {
  CREATE_BATCH,
  createLinks,
  dismissDateNotice,
  loadRsvp,
  markPresence,
  markShared,
  revokeLink,
  rotateLink,
  setDeadline,
  setResponse,
  unmarkShared,
} from "./data";

type RpcReply = { data: unknown; error: { code?: string; message?: string } | null };

/** A `Db` whose `rpc` answers from a queue (or a function) and records every call. */
function fakeDb(reply: (name: string, args: Record<string, unknown>) => RpcReply) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const db = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return reply(name, args);
    },
  } as unknown as Db;
  return { db, calls };
}

const SECRET = "local-fake-rsvp-secret-0123456789abcdef";
const NOW = new Date("2027-01-10T10:00:00Z");
const LINK = "00000000-0000-4000-8000-0000000000a1";
const error = (code: string, message: string): RpcReply => ({
  data: null,
  error: { code, message },
});

describe("createLinks batching", () => {
  it(`sends ${CREATE_BATCH} items per call and adds up what was created`, async () => {
    const { db, calls } = fakeDb((_n, args) => ({
      data: { created: (args["p_items"] as unknown[]).map((_, i) => `id${i}`) },
      error: null,
    }));
    const targets = Array.from({ length: 1001 }, (_, i) => ({
      guestId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    }));
    const result = await createLinks(db, { secret: SECRET, now: NOW, targets });
    expect(result).toEqual({ ok: true, data: { created: 1001 } });
    expect(calls.map((c) => (c.args["p_items"] as unknown[]).length)).toEqual([1000, 1]);
    const first = (calls[0]!.args["p_items"] as Record<string, string>[])[0]!;
    expect(first["token_hash"]).toMatch(/^\\x[0-9a-f]{64}$/);
    expect(first).not.toHaveProperty("token");
  });

  it("stops at the first failing batch and reports it", async () => {
    let n = 0;
    const { db, calls } = fakeDb(() =>
      ++n === 1 ? { data: { created: [] }, error: null } : error("P0001", "link_expired"),
    );
    const targets = Array.from({ length: 1001 }, () => ({ groupId: LINK }));
    expect(await createLinks(db, { secret: SECRET, now: NOW, targets })).toMatchObject({
      ok: false,
      code: "link_expired",
    });
    expect(calls).toHaveLength(2);
  });
});

describe("error mapping (AC12): fixed texts by code, never the database message", () => {
  const leaky = "boom Zedmario zed@example.test";
  const run = (e: RpcReply) =>
    rotateLink(fakeDb(() => e).db, { secret: SECRET, now: NOW, linkId: LINK });

  it("link_expired and link_not_found keep their own code and Italian text", async () => {
    expect(await run(error("P0001", "link_expired"))).toMatchObject({
      ok: false,
      code: "link_expired",
      message: expect.stringContaining("scaduti"),
    });
    expect(await run(error("P0001", "link_not_found"))).toMatchObject({
      code: "link_not_found",
    });
  });
  it("invalid_* and unknown errors become the generic message, 42501 is forbidden", async () => {
    for (const message of ["invalid_link", "invalid_items", "too_many_items", leaky]) {
      const result = await run(error("P0001", message));
      expect(result).toMatchObject({ ok: false, code: "unknown", message: LINK_ERROR });
      expect(JSON.stringify(result)).not.toContain("Zedmario");
    }
    expect(await run(error("42501", leaky))).toMatchObject({ ok: false, code: "forbidden" });
  });
  it("a missing function (code before the migration) is not_migrated", async () => {
    expect(await run(error("PGRST202", "not found"))).toMatchObject({
      ok: false,
      code: "not_migrated",
    });
  });
  it("a business code raised under another SQLSTATE is not trusted", async () => {
    expect(await run(error("XX000", "link_expired"))).toMatchObject({ code: "unknown" });
  });
  it("revoke and mark map their codes too", async () => {
    const { db } = fakeDb(() => error("P0001", "link_not_working"));
    expect(await markShared(db, { linkId: LINK, now: NOW })).toMatchObject({
      ok: false,
      code: "link_not_working",
    });
    expect(await revokeLink(db, { linkId: LINK })).toMatchObject({
      ok: false,
      code: "link_not_working",
    });
  });
});

const G = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
const ROW = {
  status: "yes",
  diet: ["vegan"],
  diet_note: null,
  source: "couple",
  answered_at: "2027-01-01T10:00:00.123456+00:00",
  updated_at: "2027-01-01T10:00:00.654321+00:00",
};

/** `rpc` plus a paged `from("rsvp_responses")` for `loadRsvp`. */
function loadDb(status: unknown, rows: unknown[] = []) {
  return {
    rpc: async () => ({ data: status, error: null }),
    from: () => {
      const b: Record<string, unknown> = {};
      for (const n of ["select", "order"]) b[n] = () => b;
      b["range"] = async () => ({ data: rows, error: null });
      return b;
    },
  } as unknown as Db;
}

describe("loadRsvp (P6, P12, QA-30)", () => {
  const base = { expires_on: null, links: [], resend_guest_ids: [] };
  it("writesReady=false on an old schema: no deadline, nothing to write", async () => {
    const snap = await loadRsvp(loadDb({ ...base, weddingDate: "x" }), NOW);
    expect(snap).toMatchObject({
      writesReady: false,
      responsesUntil: null,
      deadlineClosed: false,
      deadlineVersion: 0,
      weddingDate: null,
      dateChosenAt: null,
      dateNoticeDismissedFor: null,
    });
  });
  it("reads the new keys and keeps updated_at as the opaque string, microseconds included", async () => {
    const snap = await loadRsvp(
      loadDb(
        {
          ...base,
          responses_until: "2027-06-12",
          deadline_closed: true,
          deadline_version: 3,
          wedding_date: "2027-09-03",
          date_chosen_at: "2027-03-01T10:00:00.5+00:00",
          date_notice_dismissed_for: null,
        },
        [
          {
            id: G(1),
            status: "yes",
            diet: [],
            diet_note: null,
            answered_at: ROW.answered_at,
            source: "guest",
            updated_at: ROW.updated_at,
          },
        ],
      ),
      NOW,
    );
    expect(snap).toMatchObject({
      writesReady: true,
      responsesUntil: "2027-06-12",
      deadlineClosed: true,
      weddingDate: "2027-09-03",
      deadlineVersion: 3,
    });
    expect(snap!.responses[0]).toMatchObject({
      source: "guest",
      updatedAt: "2027-01-01T10:00:00.654321+00:00",
    });
  });
});

describe("setResponse", () => {
  const input = {
    guestId: G(1),
    status: "yes" as const,
    diet: ["vegan"],
    dietNote: null,
    expected: "2027-01-01T10:00:00.654321+00:00",
  };
  it("passes the token untouched and returns both rows", async () => {
    const { db, calls } = fakeDb(() => ({
      data: { ok: true, changed: true, previous: null, response: ROW },
      error: null,
    }));
    expect(await setResponse(db, input)).toEqual({
      ok: true,
      data: { changed: true, previous: null, response: ROW },
    });
    expect(calls[0]!.args["p_expected"]).toBe("2027-01-01T10:00:00.654321+00:00");
  });
  it("a conflict carries the current row, or null when it is gone", async () => {
    const r = (current: unknown) =>
      setResponse(
        fakeDb(() => ({ data: { ok: false, conflict: true, current }, error: null })).db,
        input,
      );
    expect(await r(ROW)).toMatchObject({ ok: false, code: "conflict", current: ROW });
    expect(await r(null)).toMatchObject({ ok: false, code: "conflict", current: null });
  });
  it("maps the business codes to fixed texts and a malformed body to a failure", async () => {
    const run = (e: RpcReply) => setResponse(fakeDb(() => e).db, input);
    expect(await run(error("P0001", "guest_deleted"))).toMatchObject({ code: "guest_deleted" });
    expect(await run(error("P0001", "invalid_response"))).toMatchObject({
      code: "invalid_response",
    });
    expect(await run(error("42501", "forbidden"))).toMatchObject({ code: "forbidden" });
    expect(
      await run({
        data: { ok: true, changed: true, previous: null, response: { status: "maybe" } },
        error: null,
      }),
    ).toMatchObject({ ok: false });
  });
});

describe("markPresence batches (AC7)", () => {
  const ids = Array.from({ length: 2500 }, (_, i) => G(i));
  const changedOf = (args: Record<string, unknown>) =>
    (args["p_ids"] as string[]).map((id) => ({ id, previous: null, token: ROW.updated_at }));
  it("runs 1000/1000/500 and adds up", async () => {
    const { db, calls } = fakeDb((_n, args) => ({
      data: { changed: changedOf(args), unchanged: 0, skipped: 1 },
      error: null,
    }));
    const result = await markPresence(db, { ids: [...ids, ids[0]!], status: "yes" });
    expect(calls.map((c) => (c.args["p_ids"] as string[]).length)).toEqual([1000, 1000, 500]);
    expect(result).toMatchObject({ ok: true, data: { unchanged: 0, skipped: 3 } });
    expect(result.ok && result.data.changed).toHaveLength(2500);
  });
  it("a failing second batch rolls the first back with restore; all restored = plain failure", async () => {
    let n = 0;
    const { db, calls } = fakeDb((name, args) => {
      if (name === "rsvp_restore_responses")
        return { data: { restored: (args["p_items"] as unknown[]).length, left: 0 }, error: null };
      return ++n === 2
        ? error("XX000", "boom")
        : { data: { changed: changedOf(args), unchanged: 0, skipped: 0 }, error: null };
    });
    expect(await markPresence(db, { ids, status: "no" })).toMatchObject({
      ok: false,
      code: "unknown",
    });
    expect(calls.map((c) => c.name)).toEqual([
      "rsvp_mark_presence",
      "rsvp_mark_presence",
      "rsvp_restore_responses",
    ]);
    expect((calls[2]!.args["p_items"] as unknown[]).length).toBe(1000);
  });
  it("a rollback that restores fewer is 'partial'", async () => {
    let n = 0;
    const { db } = fakeDb((name, args) => {
      if (name === "rsvp_restore_responses")
        return { data: { restored: 10, left: 990 }, error: null };
      return ++n === 2
        ? error("XX000", "boom")
        : { data: { changed: changedOf(args), unchanged: 0, skipped: 0 }, error: null };
    });
    expect(await markPresence(db, { ids, status: "no" })).toMatchObject({
      ok: false,
      code: "partial",
    });
  });
});

describe("deadline and date notice", () => {
  it("setDeadline sends the day, the version and the server clock; maps its codes", async () => {
    const { db, calls } = fakeDb(() => ({
      data: { version: 2, responses_until: "2027-06-12" },
      error: null,
    }));
    expect(await setDeadline(db, { until: "2027-06-12", expectedVersion: 1, now: NOW })).toEqual({
      ok: true,
      data: { version: 2, responsesUntil: "2027-06-12" },
    });
    expect(calls[0]!.args).toEqual({
      p_until: "2027-06-12",
      p_expected_version: 1,
      p_now: NOW.toISOString(),
    });
    for (const code of ["deadline_past", "deadline_changed"]) {
      expect(
        await setDeadline(fakeDb(() => error("P0001", code)).db, {
          until: null,
          expectedVersion: 0,
          now: NOW,
        }),
      ).toMatchObject({ code });
    }
  });
  it("setDeadline refuses a non date or one more than 3 years ahead, without calling the database", async () => {
    const { db, calls } = fakeDb(() => ({
      data: { version: 1, responses_until: null },
      error: null,
    }));
    for (const until of ["2031-01-10", "9999-12-31", "not-a-date", "2027-02-30"]) {
      expect(await setDeadline(db, { until, expectedVersion: 0, now: NOW })).toMatchObject({
        ok: false,
        code: "deadline_invalid",
      });
    }
    expect(calls).toHaveLength(0);
    // 2027-01-10 + 1096 days = 2030-01-10: the last accepted day
    expect(
      await setDeadline(db, { until: "2030-01-10", expectedVersion: 0, now: NOW }),
    ).toMatchObject({ ok: true });
  });
  it("dismissDateNotice maps date_changed", async () => {
    expect(
      await dismissDateNotice(fakeDb(() => error("P0001", "date_changed")).db, {
        chosenAt: "2027-03-01T10:00:00+00:00",
      }),
    ).toMatchObject({ code: "date_changed" });
  });
});

describe("unmarkShared", () => {
  it("hands the previous snapshot over unchanged", async () => {
    const previous = {
      shared_at: "2027-01-05T09:00:00Z",
      shared_by: "00000000-0000-4000-8000-0000000000b1",
      people: ["00000000-0000-4000-8000-0000000000c1"],
    };
    const { db, calls } = fakeDb(() => ({ data: { link_id: LINK }, error: null }));
    expect(await unmarkShared(db, { linkId: LINK, previous })).toEqual({
      ok: true,
      data: { linkId: LINK },
    });
    expect(calls[0]).toEqual({
      name: "rsvp_unmark_shared",
      args: { p_link_id: LINK, p_previous: previous },
    });
  });
});
