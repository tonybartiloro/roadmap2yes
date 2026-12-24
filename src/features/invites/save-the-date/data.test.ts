import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/features/guests/data";
import { loadSaveTheDate, markSaveTheDate, unmarkSaveTheDate, MARK_ERROR } from "./data";

type Answer = { data: unknown; error: { code?: string; message?: string } | null };

/** A client where every read of a table gives the same answer, whatever the filters. */
function fake(tables: Record<string, unknown>, { canTasks = true, sentError = null as Answer["error"] } = {}) {
  const from = (table: string) => {
    const answer: Answer =
      table === "sent_save_the_dates" && sentError ? { data: null, error: sentError } : { data: tables[table] ?? null, error: null };
    const chain: Record<string, unknown> = {
      then: (resolve: (value: Answer) => unknown) => Promise.resolve(answer).then(resolve),
    };
    for (const name of ["select", "order", "eq", "in", "is", "limit", "maybeSingle"]) chain[name] = () => chain;
    return chain;
  };
  const rpc = vi.fn(async (): Promise<Answer> => ({ data: canTasks, error: null }));
  return { db: { from, rpc, auth: { getClaims: async () => ({ data: { claims: { sub: "u1" } } }) } } as unknown as Db, rpc };
}

const TABLES = {
  weddings: { id: "w1" },
  wedding_partners: [
    { user_id: "u1", slot: "A", first_name: "Jolanda", last_name: "Prova", label: null },
    { user_id: null, slot: "B", first_name: "Tito", last_name: null, label: null },
  ],
  decisions: [
    { key: "date", chosen_option_id: "d" },
    { key: "location", chosen_option_id: "l" },
  ],
  date_scenarios: { kind: "fixed", date_from: "2027-06-12" },
  decision_options: { title: "Villa Aurora", comune: " Fiesole " },
  tasks: [{ id: "t1", version: 2 }],
  sent_save_the_dates: [
    {
      id: "s1",
      channel: "video",
      event: "wedding",
      style: "fedi",
      palette: 2,
      couple: ["Tito"],
      date: "2027-06-12",
      town: null,
      phrase: "p",
      message: "m",
      sent_at: "2027-03-03T10:00:00+00:00",
      sent_by: "u1",
    },
  ],
};

describe("loadSaveTheDate", () => {
  it("reads the couple, the date, the town only, the archive and the step", async () => {
    expect(await loadSaveTheDate(fake(TABLES).db)).toMatchObject({
      scope: "u1:w1",
      couple: ["Jolanda", "Tito"],
      date: "2027-06-12",
      datePeriod: false,
      town: "Fiesole",
      looks: { wedding: { style: "ceralacca", palette: 1 }, party: { style: "nero-oro", palette: 1 } },
      cards: [{ id: "s1", sentAt: "2027-03-03T10:00:00+00:00", sentBy: "u1", style: "fedi" }],
      step: { id: "t1", version: 2 },
    });
  });

  it("no step for who cannot complete it", async () => {
    expect((await loadSaveTheDate(fake(TABLES, { canTasks: false }).db))?.step).toBeNull();
  });

  it("a database without the archive: null; another failure is not an empty archive", async () => {
    expect(await loadSaveTheDate(fake(TABLES, { sentError: { code: "PGRST205" } }).db)).toBeNull();
    await expect(loadSaveTheDate(fake(TABLES, { sentError: { code: "57014" } }).db)).rejects.toThrow("lettura non riuscita");
  });
});

describe("the writes", () => {
  const card = {
    channel: "message",
    event: "wedding",
    style: "fedi",
    palette: 1,
    couple: ["Tito"],
    date: "2027-06-12",
    town: null,
    phrase: "p",
    message: "m",
  } as const;
  const db = (answer: Answer) => ({ rpc: async () => answer }) as unknown as Db;

  it("mark: the instant of the database; a refusal is never its message", async () => {
    expect(await markSaveTheDate(db({ data: { id: "x", sent_at: "at" }, error: null }), "x", card)).toEqual({ ok: true, sentAt: "at" });
    expect(await markSaveTheDate(db({ data: null, error: { code: "P0001", message: "invalid_card" } }), "x", card)).toMatchObject({
      ok: false,
      final: true,
    });
    expect(await markSaveTheDate(db({ data: null, error: { code: "57014", message: "secret" } }), "x", card)).toEqual({
      ok: false,
      message: MARK_ERROR,
    });
    expect(await markSaveTheDate(db({ data: null, error: { code: "42501" } }), "x", card)).toMatchObject({ ok: false });
  });

  it("unmark", async () => {
    expect(await unmarkSaveTheDate(db({ data: { removed: true }, error: null }), "x")).toEqual({ ok: true });
    expect(await unmarkSaveTheDate(db({ data: null, error: { code: "XX" } }), "x")).toMatchObject({ ok: false });
  });
});
