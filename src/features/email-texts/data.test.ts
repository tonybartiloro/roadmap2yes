import { describe, expect, it } from "vitest";
import { DEFAULT_TEXTS } from "@/domain/email-texts";
import { ERROR_COPY } from "./copy";
import { loadEmailTexts, saveEmailText, type Db } from "./data";
import type { SaveResult } from "./types";

type Row = {
  id: string;
  wedding_id: string;
  kind: string;
  subject: string | null;
  greeting: string | null;
  body: string | null;
  version: number;
  updated_by: string | null;
  updated_at: string;
};
type Err = { code: string; message: string };

/** An in-memory stand-in for the three tables the module touches (the real rules run in the integration test). */
function fake(init: {
  rows?: Row[];
  tableError?: Err;
  allowed?: boolean;
  raceRow?: Row;
  partners?: { user_id: string | null; first_name: string | null; last_name: string | null; label: string | null }[];
}) {
  const rows = [...(init.rows ?? [])];
  const state = { writes: 0, rows };
  const partners = init.partners ?? [
    { user_id: "me", first_name: "Anna", last_name: null, label: null },
    { user_id: "other", first_name: "Luca", last_name: null, label: null },
  ];
  function from(table: string) {
    const q: {
      op: "select" | "insert" | "update";
      payload?: Record<string, unknown>;
      eq: Record<string, unknown>;
      one: boolean;
    } = { op: "select", eq: {}, one: false };
    const run = (): { data: unknown; error: Err | null } => {
      if (table === "weddings") return { data: { id: "w1", theme_id: "giardino" }, error: null };
      if (table === "wedding_partners") return { data: partners, error: null };
      if (init.tableError) return { data: null, error: init.tableError };
      const match = rows.filter((r) => Object.entries(q.eq).every(([k, v]) => (r as Record<string, unknown>)[k] === v));
      if (q.op === "insert") {
        if (init.raceRow && !rows.includes(init.raceRow)) rows.push(init.raceRow);
        const payload = q.payload!;
        if (rows.some((r) => r.wedding_id === payload["wedding_id"] && r.kind === payload["kind"])) {
          return { data: null, error: { code: "23505", message: "duplicate key SECRET" } };
        }
        const row: Row = {
          id: `r${rows.length + 1}`, subject: null, greeting: null, body: null, ...payload, version: 1,
          updated_by: "me", updated_at: "2026-12-21T10:00:00Z",
        } as Row;
        rows.push(row);
        state.writes += 1;
        return { data: row, error: null };
      }
      if (q.op === "update") {
        const row = match[0];
        if (!row) return { data: null, error: null };
        Object.assign(row, q.payload, { version: row.version + 1, updated_by: "me" });
        state.writes += 1;
        return { data: row, error: null };
      }
      return { data: q.one ? (match[0] ?? null) : match, error: null };
    };
    const chain = {
      select: () => chain,
      insert: (p: Record<string, unknown>) => ((q.op = "insert"), (q.payload = p), chain),
      update: (p: Record<string, unknown>) => ((q.op = "update"), (q.payload = p), chain),
      eq: (k: string, v: unknown) => ((q.eq[k] = v), chain),
      limit: () => chain,
      maybeSingle: () => ((q.one = true), Promise.resolve(run())),
      single: () => ((q.one = true), Promise.resolve(run())),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(run()).then(resolve),
    };
    return chain;
  }
  const db = {
    from,
    rpc: () => Promise.resolve({ data: init.allowed ?? true, error: null }),
  } as unknown as Db;
  return { db, state };
}

const row = (over: Partial<Row> = {}): Row => ({
  id: "r1", wedding_id: "w1", kind: "invite", subject: null, greeting: null, body: null, version: 3,
  updated_by: "other", updated_at: "2026-12-03T10:00:00Z", ...over,
});
const input = (over: Partial<Parameters<typeof saveEmailText>[2]> = {}) => ({
  kind: "invite" as const, version: null, subject: "Ciao", greeting: "Ehi {nome}", body: "Testo", ...over,
});
const conflictOf = (r: SaveResult) => (!r.ok && "conflict" in r ? r.conflict : null);

describe("loadEmailTexts", () => {
  it("fills defaults for a kind without a row and reads who saved and what is modified", async () => {
    const { db } = fake({ rows: [row({ kind: "digest", subject: "Settimana", updated_by: "me" }), row({ id: "r2", kind: "invite" })] });
    const snap = await loadEmailTexts(db, "me");
    expect(snap).toMatchObject({ ready: true, allowed: true, partnerJoined: true, partnerName: "Luca" });
    expect(snap.items.map((i) => i.kind)).toEqual(["invite", "reminder", "digest", "recovery"]);
    const [invite, reminder, digest] = snap.items;
    expect(invite).toMatchObject({ version: 3, modified: false, updatedBy: "partner", texts: { greeting: "Ciao {nome}," } });
    expect(reminder).toMatchObject({ version: null, modified: false, updatedBy: null, updatedAt: null });
    expect(digest).toMatchObject({ modified: true, updatedBy: "me", texts: { subject: "Settimana" } });
  });

  it("a saved field equal to the default, or invalid, is not 'modified'", async () => {
    const { db } = fake({ rows: [row({ greeting: DEFAULT_TEXTS.invite.greeting, body: "https://x.test" })] });
    expect((await loadEmailTexts(db, "me")).items[0]).toMatchObject({ modified: false, texts: { body: DEFAULT_TEXTS.invite.body } });
  });

  it("a missing table gives ready:false with the defaults", async () => {
    for (const code of ["PGRST205", "42P01"]) {
      const { db } = fake({ tableError: { code, message: "x" } });
      const snap = await loadEmailTexts(db, "me");
      expect(snap.ready).toBe(false);
      expect(snap.items.every((i) => !i.modified && i.version === null)).toBe(true);
    }
  });

  it("permission denied is told apart from a missing table", async () => {
    const denied = await loadEmailTexts(fake({ tableError: { code: "42501", message: "x" } }).db, "me");
    expect(denied).toMatchObject({ ready: true, allowed: false });
    const noPermission = await loadEmailTexts(fake({ rows: [row()], allowed: false }).db, "me");
    expect(noPermission).toMatchObject({ ready: true, allowed: false });
    expect(noPermission.items[0]!.version).toBeNull();
  });

  it("another error is thrown, with the infra class", async () => {
    const { db } = fake({ tableError: { code: "PGRST000", message: "x" } });
    await expect(loadEmailTexts(db, "me")).rejects.toMatchObject({ name: "EmailTextsLoadError", infra: "unreachable" });
  });

  it("the partner who has not signed in yet: not joined, name from the label", async () => {
    const { db } = fake({
      partners: [
        { user_id: "me", first_name: "Anna", last_name: null, label: null },
        { user_id: null, first_name: null, last_name: null, label: "Sposo" },
      ],
    });
    expect(await loadEmailTexts(db, "me")).toMatchObject({ partnerJoined: false, partnerName: "Sposo" });
  });
});

describe("saveEmailText", () => {
  it("first save inserts, a field equal to the default is stored as null", async () => {
    const { db, state } = fake({});
    const r = await saveEmailText(db, "me", input({ greeting: DEFAULT_TEXTS.invite.greeting }));
    expect(r).toMatchObject({ ok: true, data: { version: 1, written: true } });
    expect(state.rows[0]).toMatchObject({ subject: "Ciao", greeting: null, body: "Testo" });
  });

  it("no row and all defaults (or empty): nothing is written, version stays null", async () => {
    const { db, state } = fake({});
    const r = await saveEmailText(db, "me", input({ subject: "  ", greeting: DEFAULT_TEXTS.invite.greeting, body: "" }));
    expect(r).toMatchObject({ ok: true, data: { version: null, written: false } });
    expect(state.writes).toBe(0);
  });

  it("the same texts as the saved row: nothing is written, version and author stay (PO-6)", async () => {
    const { db, state } = fake({ rows: [row({ subject: "Ciao", greeting: "Ehi {nome}", body: "Testo" })] });
    const r = await saveEmailText(db, "me", input({ version: 3 }));
    expect(r).toMatchObject({ ok: true, data: { version: 3, written: false } });
    expect(state.writes).toBe(0);
    expect(state.rows[0]).toMatchObject({ version: 3, updated_by: "other" });
  });

  it("an old version with the texts already saved is 'saved', not a conflict", async () => {
    const { db } = fake({ rows: [row({ version: 5, subject: "Ciao", greeting: "Ehi {nome}", body: "Testo" })] });
    expect(await saveEmailText(db, "me", input({ version: 2 }))).toMatchObject({ ok: true, data: { version: 5, written: false } });
  });

  it("restore with the version checks it: a restore already done by the other writes nothing", async () => {
    const { db, state } = fake({ rows: [row({ version: 4 })] });
    const r = await saveEmailText(db, "me", input({ version: 3, subject: null, greeting: DEFAULT_TEXTS.invite.greeting, body: DEFAULT_TEXTS.invite.body }));
    expect(r).toMatchObject({ ok: true, data: { version: 4, written: false } });
    expect(state.writes).toBe(0);
  });

  it("restore empties the fields and bumps the version", async () => {
    const { db, state } = fake({ rows: [row({ subject: "A", body: "B" })] });
    const r = await saveEmailText(db, "me", input({ version: 3, subject: null, greeting: "", body: "" }));
    expect(r).toMatchObject({ ok: true, data: { version: 4, written: true, texts: { greeting: "Ciao {nome}," } } });
    expect(state.rows[0]).toMatchObject({ subject: null, greeting: null, body: null });
  });

  it("an update at the current version writes; at a stale one it is a conflict with the RESOLVED texts", async () => {
    const { db, state } = fake({ rows: [row({ version: 4, subject: "Del partner", updated_by: "other" })] });
    const stale = conflictOf(await saveEmailText(db, "me", input({ version: 3 })));
    expect(stale).toMatchObject({
      changedByName: "Luca",
      current: { subject: "Del partner", greeting: "Ciao {nome},", body: DEFAULT_TEXTS.invite.body, version: 4 },
    });
    expect(state.writes).toBe(0);
    const forced = await saveEmailText(db, "me", input({ version: 4 }));
    expect(forced).toMatchObject({ ok: true, data: { version: 5, written: true } });
  });

  it("first save over a row that exists is a conflict, never an update", async () => {
    const { db, state } = fake({ rows: [row({ subject: "Dell'altro" })] });
    expect(conflictOf(await saveEmailText(db, "me", input()))).toMatchObject({ current: { subject: "Dell'altro", version: 3 } });
    expect(state.writes).toBe(0);
  });

  it("first-save clash (23505) rereads and is a conflict; the row is not overwritten", async () => {
    const winner = row({ version: 1, subject: "Vinto" });
    const { db, state } = fake({ raceRow: winner });
    const r = await saveEmailText(db, "me", input());
    expect(conflictOf(r)).toMatchObject({ current: { subject: "Vinto", version: 1 } });
    expect(state.rows).toEqual([winner]);
    expect(state.writes).toBe(0);
  });

  it("first-save clash with the very same texts is 'saved' without a write", async () => {
    const { db } = fake({ raceRow: row({ version: 1, subject: "Ciao", greeting: "Ehi {nome}", body: "Testo" }) });
    expect(await saveEmailText(db, "me", input())).toMatchObject({ ok: true, data: { version: 1, written: false } });
  });

  it("a row that is gone at update time is a conflict with no current row", async () => {
    const { db } = fake({});
    expect(conflictOf(await saveEmailText(db, "me", input({ version: 2 })))).toMatchObject({ current: null });
  });

  it("without the write permission nothing is 'saved', not even an all-default payload", async () => {
    const { db, state } = fake({ allowed: false });
    const defaults = input({ subject: null, greeting: "", body: "" });
    for (const i of [defaults, input()]) {
      expect(await saveEmailText(db, "me", i)).toMatchObject({
        ok: false, code: "forbidden", message: "Non hai il permesso di cambiare questi testi.",
      });
    }
    expect(state.writes).toBe(0);
  });

  it("failures use this page's texts by code, never the guests wording", async () => {
    const message = async (code: string) => {
      const { db } = fake({ tableError: { code, message: "x" } });
      return saveEmailText(db, "me", input());
    };
    expect(await message("42501")).toMatchObject({ code: "forbidden", message: ERROR_COPY.forbidden });
    for (const code of ["PGRST205", "42P01", "PGRST202"]) {
      expect(await message(code)).toMatchObject({ code: "not_ready", message: ERROR_COPY.notReady });
    }
    expect(await message("PGRST000")).toMatchObject({ code: "unreachable", message: ERROR_COPY.unreachable });
    expect(await message("XX000")).toMatchObject({ code: "unknown", message: ERROR_COPY.generic });
  });

  it("zero rows at the same version is 'forbidden' (RLS), not a conflict", async () => {
    const { db } = fake({ rows: [row({ version: 3 })] });
    // Make the UPDATE match nothing while the row stays at version 3.
    const real = db.from.bind(db);
    (db as unknown as { from: unknown }).from = (table: string) => {
      const chain = real(table as never) as unknown as Record<string, (...a: unknown[]) => unknown>;
      if (table !== "email_texts") return chain;
      const update = chain["update"]!;
      chain["update"] = (...a: unknown[]) => {
        update(...a);
        return { eq: () => ({ eq: () => ({ select: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }) }) };
      };
      return chain;
    };
    expect(await saveEmailText(db, "me", input({ version: 3 }))).toMatchObject({ ok: false, code: "forbidden" });
  });

  it("invalid fields are listed (first reason each) and nothing is written", async () => {
    const { db, state } = fake({});
    const r = await saveEmailText(db, "me", input({ subject: "{link} ok", greeting: "a\nb", body: "vai su www.x.it" }));
    expect(r).toMatchObject({
      ok: false,
      code: "invalid",
      invalid: [
        { field: "subject", reason: "unknown_placeholder", token: "{link}" },
        { field: "greeting", reason: "multi_line" },
        { field: "body", reason: "web_address" },
      ],
    });
    expect(state.writes).toBe(0);
  });

  it("the reminder subject is not editable; an empty one is fine", async () => {
    const { db } = fake({});
    expect(await saveEmailText(db, "me", input({ kind: "reminder", subject: "Mio" }))).toMatchObject({
      ok: false, code: "invalid", invalid: [{ field: "subject", reason: "not_editable" }],
    });
    expect(await saveEmailText(db, "me", input({ kind: "reminder", subject: null }))).toMatchObject({ ok: true, data: { written: true } });
  });

  it("a database error maps to fixed text: the couple's text and the database message never come back", async () => {
    const { db } = fake({ tableError: { code: "XX000", message: "boom TESTO-SEGRETO" } });
    const r = await saveEmailText(db, "me", input({ body: "TESTO-SEGRETO" }));
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("TESTO-SEGRETO");
    expect(JSON.stringify(r)).not.toContain("boom");
  });

  it("two kinds do not clash: each has its own row", async () => {
    const { db } = fake({ rows: [row({ kind: "digest", subject: "X" })] });
    expect(await saveEmailText(db, "me", input({ kind: "invite" }))).toMatchObject({ ok: true, data: { written: true } });
  });
});
