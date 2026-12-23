import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deriveRsvpToken, hashRsvpToken } from "@/features/rsvp/token";
import {
  cleanupAttempts,
  fakeIp,
  newGroup,
  newLink,
  newPerson,
  newWedding,
  RSVP_SECRET,
  type TestLink,
} from "../acceptance/support/rsvp";
import { sql } from "../acceptance/support/sql";
import { serviceClient, stackEnv } from "../support/supabase";

/**
 * QA T10 (QA-7): what the public RSVP server code logs and what the browser is told when the
 * database fails. FEAT-2026-004.
 *
 * AC map
 *  - AC14  a Postgres error that carries the token hash, a note and ids (in its message, details and
 *          hint) or a thrown error with the same text: `console` gets no token, hash, note, id or
 *          answer, and the browser-facing result holds only closed codes (`retry`, `error/save`)
 *  - REV-2 a NUL (\u0000) in a note, on the real database, is the generic `retry`: no message, no
 *          write, no log
 * The database is real except in the "fake failure" block, where only the admin client is replaced
 * by one that fails with an error stuffed with the secrets we then look for.
 */
const mode = vi.hoisted(() => ({
  kind: "real" as "real" | "error" | "p0001" | "throw" | "reject",
  real: null as unknown,
  leak: "",
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    if (mode.kind === "real") return mode.real;
    const failure = { code: "XX000", message: mode.leak, details: mode.leak, hint: mode.leak };
    const result =
      mode.kind === "p0001"
        ? {
            data: null,
            error: { ...failure, code: "P0001", message: `invalid_answers ${mode.leak}` },
          }
        : { data: null, error: failure };
    return {
      rpc: () => {
        if (mode.kind === "throw") throw new Error(mode.leak);
        const promise =
          mode.kind === "reject" ? Promise.reject(new Error(mode.leak)) : Promise.resolve(result);
        return Object.assign(promise, { abortSignal: () => promise });
      },
    };
  },
}));

const ip = fakeIp();
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": ip }),
  cookies: async () => ({ get: () => undefined }),
}));

import { rsvpGate, rsvpLoadPage, rsvpSubmit } from "@/features/rsvp/public-rpc";
import { restoreItemsOf, type MarkChanged } from "@/features/rsvp/view";
import { submitRsvp } from "@/features/rsvp/public-actions";

const NOTE = "nota-privata-QA-5521";
const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
  vi.spyOn(console, level).mockImplementation(() => undefined),
);
const logged = () =>
  // `inspect` shows objects and errors (message, stack, fields), not `[object Object]` (REV-130)
  spies
    .flatMap((s) => s.mock.calls.map((c) => c.map((a) => inspect(a, { depth: 4 })).join(" ")))
    .join("\n");

describe("public RSVP code: logs and browser-facing results (QA-7, AC14)", () => {
  const personId = randomUUID();
  const token = deriveRsvpToken(RSVP_SECRET, randomUUID());
  const hash = hashRsvpToken(token);
  const secrets = [token, hash, hash.slice(2), NOTE, personId, "LEAK-MARKER"];
  const answers = [
    { id: personId, status: "yes" as const, diet: ["vegan"], diet_note: NOTE, seen_at: null },
  ];
  const now = new Date();

  const expectSilent = (extra: readonly string[] = []) => {
    const out = logged();
    for (const secret of [...secrets, ...extra]) expect(out, secret).not.toContain(secret);
  };
  const form = () => {
    const f = new FormData();
    f.append("p", personId);
    f.set(`status:${personId}`, "yes");
    f.set(`note:${personId}`, NOTE);
    f.append(`diet:${personId}`, "vegan");
    return f;
  };

  beforeAll(() => {
    const env = stackEnv();
    process.env["NEXT_PUBLIC_SUPABASE_URL"] = env.url;
    process.env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"] = env.publishableKey;
    process.env["SUPABASE_SECRET_KEY"] = env.secretKey;
    mode.real = serviceClient();
  });
  beforeEach(() => {
    for (const spy of spies) spy.mockClear();
    mode.leak = `LEAK-MARKER hash=${hash} token=${token} note=${NOTE} id=${personId} status=yes diet=vegan`;
  });
  afterEach(() => {
    mode.kind = "real";
  });
  afterAll(() => {
    for (const spy of spies) spy.mockRestore();
    cleanupAttempts([ip]);
  });

  describe.each(["error", "throw", "reject"] as const)(
    "the database fails (%s) with the secrets in its text",
    (kind) => {
      beforeEach(() => {
        mode.kind = kind;
      });

      it("rsvpGate is `null` (fail-open) and logs nothing sensitive", async () => {
        expect(await rsvpGate({ token, ip, now, timeoutMs: 1000 })).toBeNull();
        expectSilent();
      });

      it("rsvpLoadPage is the generic `retry`, with or without a timeout", async () => {
        expect(await rsvpLoadPage({ token, ip, now })).toEqual({ state: "retry" });
        expect(await rsvpLoadPage({ token, ip, now, timeoutMs: 1000 })).toEqual({ state: "retry" });
        expectSilent();
      });

      it("rsvpSubmit is the generic `retry`: no message, no code, no id in the result", async () => {
        const result = await rsvpSubmit({ token, ip, answers, now });
        expect(result).toEqual({ state: "retry" });
        expect(JSON.stringify(result)).not.toContain("LEAK");
        expectSilent();
      });

      it("the server action answers the browser with codes only: error/save and the guest's own values", async () => {
        const state = await submitRsvp(token, { status: "idle" } as never, form());
        expect(state).toMatchObject({ status: "error", kind: "save" });
        expect(Object.keys(state).sort()).toEqual(["kind", "status", "values"]);
        const sent = JSON.stringify(state);
        for (const secret of [token, hash, hash.slice(2), "LEAK", "XX000", "hash="]) {
          expect(sent, secret).not.toContain(secret);
        }
        expectSilent();
      });
    },
  );

  it("a P0001 that is not exactly `invalid_answers` (extra text with the secrets) is `retry`, not `invalid`", async () => {
    mode.kind = "p0001";
    expect(await rsvpSubmit({ token, ip, answers, now })).toEqual({ state: "retry" });
    expectSilent();
  });

  it("`invalid_answers` exactly is the only database error forwarded, as the closed state `invalid`", async () => {
    const w = await newWedding();
    const group = await newGroup(w);
    const id = await newPerson(w, "Ida", group);
    const link = await newLink(w, { groupId: group });
    const mine = fakeIp();
    try {
      const result = await rsvpSubmit({
        token: link.token,
        ip: mine,
        answers: [{ id, status: "maybe" as never, diet: [], diet_note: null, seen_at: null }],
        now,
      });
      expect(result).toEqual({ state: "invalid" });
      expectSilent();
    } finally {
      cleanupAttempts([mine], [link.linkId]);
    }
  });

  describe("real database: a NUL in a note (REV-2)", () => {
    let w: Awaited<ReturnType<typeof newWedding>>;
    let link: TestLink;
    let id: string;
    const mine = fakeIp();
    beforeAll(async () => {
      w = await newWedding();
      const group = await newGroup(w);
      id = await newPerson(w, "Nora", group);
      link = await newLink(w, { groupId: group });
    });
    afterAll(() => cleanupAttempts([mine], [link.linkId]));

    const rowNotes = async () =>
      (await serviceClient().from("rsvp_responses").select("diet_note").eq("id", id)).data ?? [];

    it("rsvpSubmit answers the generic `retry`, writes nothing and logs nothing", async () => {
      const result = await rsvpSubmit({
        token: link.token,
        ip: mine,
        answers: [
          { id, status: "yes", diet: [], diet_note: "nota-nul-QA-8812\u0000fine", seen_at: null },
        ],
        now,
      });
      expect(result).toEqual({ state: "retry" });
      expect(await rowNotes()).toEqual([]);
      const out = logged();
      for (const s of [link.token, link.hash, link.hash.slice(2), "nota-nul-QA-8812", id])
        expect(out, s).not.toContain(s);
    });

    it("the same link takes a normal answer afterwards (the NUL did not poison anything), still silent", async () => {
      const result = await rsvpSubmit({
        token: link.token,
        ip: mine,
        answers: [{ id, status: "yes", diet: ["vegan"], diet_note: NOTE, seen_at: null }],
        now,
      });
      expect(result.state).toBe("ok");
      expect(await rowNotes()).toEqual([{ diet_note: NOTE }]);
      const out = logged();
      for (const s of [link.token, link.hash.slice(2), NOTE, id]) expect(out, s).not.toContain(s);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// FEAT-2026-005 PR2 (QA-32, T17): the couple's actions. A dietary note of the guests is health data of
// third parties: it must not reach the console, the audit, the "Novità" or the browser-facing result
// of a failure, on the real database and when the database fails with the note in its error text.
// (Network, storage and URLs are checked in the browser: e2e/rsvp.couple.spec.ts.)
// ---------------------------------------------------------------------------------------------
const coupleSession = vi.hoisted(() => ({
  client: null as unknown,
  failWith: "" as string,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    if (!coupleSession.failWith) return coupleSession.client;
    const leak = coupleSession.failWith;
    const failure = { code: "XX000", message: leak, details: leak, hint: leak };
    return {
      auth: {
        getClaims: async () => ({
          data: { claims: { sub: "00000000-0000-4000-8000-000000000001" } },
        }),
      },
      rpc: () => Promise.resolve({ data: null, error: failure }),
      from: () => {
        throw new Error(leak);
      },
    };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

describe("the couple's actions: no dietary note in logs, results, audit or Novità (QA-32, AC14)", () => {
  const CANARY = "canarino-noccioline-QA-6603";
  let w: Awaited<ReturnType<typeof newWedding>>;
  let ids: string[];

  const silent = (extra: readonly string[] = []) => {
    const out = logged();
    for (const s of [CANARY, ...extra]) expect(out, s).not.toContain(s);
  };

  beforeAll(async () => {
    const env = stackEnv();
    process.env["NEXT_PUBLIC_SUPABASE_URL"] = env.url;
    process.env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"] = env.publishableKey;
    process.env["SUPABASE_SECRET_KEY"] = env.secretKey;
    w = await newWedding();
    const group = await newGroup(w, "Famiglia Canarino");
    ids = [await newPerson(w, "Cora", group), await newPerson(w, "Dino", group)];
    coupleSession.client = w.founderClient;
  }, 60_000);
  beforeEach(() => {
    for (const spy of spies) spy.mockClear();
    coupleSession.failWith = "";
  });
  afterEach(() => {
    coupleSession.failWith = "";
  });

  it("real database: answer with the note, mark, restore, deadline: the console stays silent", async () => {
    const actions = await import("@/features/rsvp/actions");
    const set = await actions.setResponseAction({
      guestId: ids[0],
      status: "yes",
      diet: ["vegan"],
      dietNote: CANARY,
      expected: null,
    });
    expect(set).toMatchObject({ ok: true });
    const marked = await actions.markPresenceAction({ ids, status: "no" });
    expect(marked).toMatchObject({ ok: true });
    const changed = (
      marked as unknown as {
        data: { changed: MarkChanged[] };
      }
    ).data.changed;
    const restored = await actions.restoreResponsesAction({
      items: restoreItemsOf(changed),
    });
    expect(restored).toMatchObject({ ok: true });
    const deadline = await actions.setDeadlineAction({ until: null, expectedVersion: 0 });
    expect(deadline).toMatchObject({ ok: true });
    silent();
  });

  it.each([
    [
      "setResponseAction",
      { guestId: "x", status: "yes", diet: [], dietNote: CANARY, expected: null },
    ],
    ["markPresenceAction", { ids: ["x"], status: "yes" }],
    ["restoreResponsesAction", { items: [{ id: "x", token: null, previous: null }] }],
    ["setDeadlineAction", { until: "2999-01-01", expectedVersion: 0 }],
    ["dismissDateNoticeAction", { chosenAt: "2027-01-01T00:00:00Z" }],
  ] as const)(
    "%s: when the database fails with the note in its text, the result holds closed codes only",
    async (name, raw) => {
      const actions = (await import("@/features/rsvp/actions")) as unknown as Record<
        string,
        (input: unknown) => Promise<unknown>
      >;
      // a valid shape (a real uuid), so the failure happens at the database and not in the zod check
      const uuid = randomUUID();
      const input = JSON.parse(JSON.stringify(raw).replaceAll('"x"', `"${uuid}"`)) as unknown;
      coupleSession.failWith = `LEAK-MARKER note=${CANARY} id=${uuid} status=yes diet=vegan`;
      const result = await actions[name]!(input);
      const sent = JSON.stringify(result);
      for (const secret of [CANARY, uuid, "LEAK", "XX000", "vegan"]) {
        expect(sent, secret).not.toContain(secret);
      }
      expect(result).toMatchObject({ ok: false });
      silent([uuid, "LEAK-MARKER"]);
    },
  );

  it("the audit rows hold no status, preference or note; the deadline is audited (not a personal datum)", async () => {
    const actions = await import("@/features/rsvp/actions");
    await actions.setResponseAction({
      guestId: ids[1],
      status: "yes",
      diet: ["vegetarian"],
      dietNote: CANARY,
      expected: null,
    });
    const until = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
    expect(await actions.setDeadlineAction({ until, expectedVersion: 0 })).toMatchObject({
      ok: true,
    });
    const audit = await serviceClient()
      .from("audit_log")
      .select("table_name,op,old_data,new_data")
      .eq("wedding_id", w.weddingId)
      .in("table_name", ["rsvp_responses", "rsvp_settings"]);
    const tables = new Set((audit.data ?? []).map((r) => r.table_name));
    expect(tables.has("rsvp_responses")).toBe(true);
    expect(tables.has("rsvp_settings")).toBe(true);
    const responses = JSON.stringify(audit.data!.filter((r) => r.table_name === "rsvp_responses"));
    expect(responses).not.toMatch(/"(status|diet|diet_note)"/);
    expect(JSON.stringify(audit.data)).not.toContain(CANARY);
  });
});

// ---------------------------------------------------------------------------------------------
// FEAT-2026-026 T13 (QA-9, BR12): the invitation and the divided groups. Names, addresses, tokens and the couple's
// own phrase never reach the console, the audit, the results of the actions or what the browser is told on failure.
// ---------------------------------------------------------------------------------------------
describe("invitation and divided groups: no name, address or token in logs, results or audit (QA-9, BR12)", () => {
  const NAMES = ["Anna", "Luca", "Marta"];
  const MAILS = ["anna@example.test", "luca@example.test", "marta@example.test"];
  const PHRASE = "frase-privata-QA-7714";
  let w: Awaited<ReturnType<typeof newWedding>>;
  let ids: string[];
  let group: string;
  let splitId: string;
  let linkId: string;
  let token: string;
  let hash: string;

  const silent = (extra: readonly string[] = []) => {
    const out = logged();
    for (const s of [...NAMES, ...MAILS, PHRASE, token, hash, ...extra])
      expect(out, s).not.toContain(s);
  };

  beforeAll(async () => {
    const env = stackEnv();
    process.env["NEXT_PUBLIC_SUPABASE_URL"] = env.url;
    process.env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"] = env.publishableKey;
    process.env["SUPABASE_SECRET_KEY"] = env.secretKey;
    w = await newWedding();
    sql(
      `update public.wedding_partners set first_name = 'Jolanda' where wedding_id = '${w.weddingId}' and slot = 'A'`,
    );
    group = await newGroup(w, "Gruppo Riservato");
    ids = [];
    for (const [i, name] of NAMES.entries()) {
      const id = await newPerson(w, name, group);
      sql(`update public.guests set email = '${MAILS[i]}' where id = '${id}'`);
      ids.push(id);
    }
    coupleSession.client = w.founderClient;
    mode.real = serviceClient();
  }, 60_000);
  beforeEach(() => {
    for (const spy of spies) spy.mockClear();
    coupleSession.failWith = "";
    mode.kind = "real";
  });
  afterEach(() => {
    coupleSession.failWith = "";
  });

  it("divide, order, create the link, send and undo with the real database: the console stays silent and the results hold no name", async () => {
    const actions = await import("@/features/rsvp/actions");
    const split = await actions.setSplitAction({
      groupId: group,
      version: 1,
      mode: "custom",
      splits: [{ id: null, originGuestId: null, guestIds: [ids[0], ids[1]] }],
    });
    expect(split).toMatchObject({ ok: true });
    splitId = (split as unknown as { data: { splits: { id: string }[] } }).data.splits[0]!.id;
    const order = await actions.setNameOrderAction({
      expected: [ids[0], ids[1]],
      order: [ids[1], ids[0]],
    });
    expect(order).toMatchObject({ ok: true });
    expect(await actions.createLinksAction({ targets: [{ splitId }] })).toMatchObject({ ok: true });
    linkId = sql(
      `select id from public.rsvp_links where split_id = '${splitId}' or guest_id in (select origin_guest_id from public.rsvp_splits where id = '${splitId}')`,
    ).split("\n")[0]!;
    token = deriveRsvpToken(RSVP_SECRET, linkId);
    hash = hashRsvpToken(token);
    const marked = await actions.markSharedAction({ linkId, invite: true });
    expect(marked).toMatchObject({ ok: true });
    const previous = (marked as unknown as { data: { previous: unknown } }).data.previous;
    const results = JSON.stringify([split, order, marked]);
    for (const s of [...MAILS, token, hash, PHRASE]) expect(results, s).not.toContain(s);
    expect(await actions.unmarkSharedAction({ linkId, previous })).toMatchObject({ ok: true });
    expect(await actions.markSharedAction({ linkId, invite: true })).toMatchObject({ ok: true });
    silent();
  });

  it("the public page of the invitation: loaded for real, nothing logged", async () => {
    const page = await rsvpLoadPage({ token, ip: ip, now: new Date("2027-01-10T10:00:00Z") });
    expect(page.state).toBe("ok");
    expect((page as { page: { couple: unknown[] } }).page.couple[0]).toBe("Jolanda");
    silent();
  });

  it.each([
    ["setSplitAction", () => ({ groupId: group, version: 1, mode: "custom", splits: null })],
    ["setNameOrderAction", () => ({ expected: [ids[0], ids[1]], order: [ids[1], ids[0]] })],
    ["createLinksAction", () => ({ targets: [{ splitId }] })],
    ["markSharedAction", () => ({ linkId, invite: true })],
    [
      "unmarkSharedAction",
      () => ({ linkId, previous: { shared_at: null, shared_by: null, people: [] } }),
    ],
    ["rotateLinkAction", () => ({ linkId })],
    ["revokeLinkAction", () => ({ linkId })],
  ] as const)(
    "%s: when the database fails with names, addresses and the token in its text, the result holds closed codes only",
    async (name, input) => {
      const actions = (await import("@/features/rsvp/actions")) as unknown as Record<
        string,
        (i: unknown) => Promise<unknown>
      >;
      coupleSession.failWith = `LEAK-MARKER ${NAMES.join(" ")} ${MAILS.join(" ")} token=${token} hash=${hash} phrase=${PHRASE}`;
      const result = await actions[name]!(input());
      const sent = JSON.stringify(result);
      for (const s of [...NAMES, ...MAILS, token, hash, PHRASE, "LEAK", "XX000"])
        expect(sent, s).not.toContain(s);
      expect(result).toMatchObject({ ok: false });
      silent(["LEAK-MARKER"]);
    },
  );

  it("the audit of the new tables and of the link holds ids and dates only: no name, no address, no text, no token hash", async () => {
    const saved = await w.founderClient.rpc("invite_text_save", {
      p_event: "wedding",
      p_field: "phrase",
      p_expected_version: 0,
      p_value: PHRASE,
    });
    expect(saved.error).toBeNull();
    const settings = await w.founderClient.rpc("invite_settings_save", {
      p_expected_version: 0,
      p_fields: { wedding_style: "fedi", ceremony_time: "16:30" },
    });
    expect(settings.error).toBeNull();
    const audit = await serviceClient()
      .from("audit_log")
      .select("table_name,op,old_data,new_data")
      .eq("wedding_id", w.weddingId)
      .in("table_name", [
        "rsvp_splits",
        "rsvp_split_people",
        "rsvp_name_order",
        "invite_settings",
        "invite_texts",
        "rsvp_links",
      ]);
    expect(audit.error).toBeNull();
    const tables = new Set((audit.data ?? []).map((r) => r.table_name));
    // the four tables that are audited at all (the people of an invitation and the name order are not)
    for (const t of ["rsvp_splits", "invite_settings", "invite_texts", "rsvp_links"]) {
      expect(tables.has(t), `audit of ${t}`).toBe(true);
    }
    const text = JSON.stringify(audit.data);
    for (const s of [...NAMES, ...MAILS, PHRASE, token, hash, hash.slice(2)])
      expect(text, s).not.toContain(s);
    expect(
      JSON.stringify((audit.data ?? []).filter((r) => r.table_name === "invite_texts")),
    ).not.toContain('"value"');
    // and Novità/the log of notifications are not written by these tables
    const feed = sql(
      `select count(*) from public.audit_log where wedding_id = '${w.weddingId}' and (old_data::text ~ 'Anna|Luca|Marta|example.test' or new_data::text ~ 'Anna|Luca|Marta|example.test') and table_name in ('rsvp_splits','rsvp_split_people','rsvp_name_order','invite_settings','invite_texts')`,
    );
    expect(feed).toBe("0");
  });
});
