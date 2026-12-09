import { expect } from "vitest";
import { footprint, seatCount, drawnRect, touchingPairs, type Position } from "@/domain/guests";
import { loadGuests, type Db, type TableView } from "@/features/guests/data";
import {
  addPartnerB,
  createWedding,
  serviceClient,
  type TestClient,
  type TestWedding,
} from "../../support/supabase";

/**
 * Shared by `seats.concurrency` and `room.concurrency` (FEAT-2026-010 T12): a wedding with both
 * partners signed in, helpers to build tables and people (fake names), the invariants the Sala
 * promises after ANY interleaving, and the single retry the server actions give a `40P01`.
 */

export type Err = { code?: string; message: string } | null;
export type Reply = { data?: unknown; error: Err };

export type World = {
  wedding: TestWedding;
  a: TestClient;
  b: TestClient;
  db: ReturnType<typeof serviceClient>;
};

export async function world(): Promise<World> {
  const wedding = await createWedding("sposo");
  const partner = await addPartnerB(wedding);
  return { wedding, a: wedding.founderClient, b: partner.client, db: serviceClient() };
}

export const asDb = (c: TestClient): Db => c as unknown as Db;

export async function makeTable(
  w: World,
  name: string,
  capacity: number | null,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const r = await w.db
    .from("guest_tables")
    .insert({ wedding_id: w.wedding.weddingId, name, capacity, ...extra })
    .select("id")
    .single();
  if (r.error) throw new Error(`setup table: ${r.error.message}`);
  return r.data.id;
}

export async function makePeople(
  w: World,
  count: number,
  prefix: string,
  extra: Record<string, unknown> = {},
): Promise<string[]> {
  const rows = Array.from({ length: count }, (_, i) => ({
    wedding_id: w.wedding.weddingId,
    first_name: `${prefix}${i}`,
    last_name: "Prova",
    category: "adult" as const,
    ...extra,
  }));
  const r = await w.db.from("guests").insert(rows).select("id");
  if (r.error) throw new Error(`setup people: ${r.error.message}`);
  return r.data.map((x) => x.id);
}

/** Puts a person on a table and seat as the service role (setup only, never the thing under test). */
export async function sit(w: World, id: string, table: string | null, seat?: number) {
  const r = await w.db
    .from("guests")
    .update({ table_id: table, ...(seat !== undefined ? { seat } : {}) })
    .eq("id", id);
  if (r.error) throw new Error(`setup sit: ${r.error.message}`);
}

/**
 * What must hold after every interleaving: no two live people on one (table, seat); no seat above a
 * capacity; no seat without a table; seats 1..999; positions in the grid, both or none. Returns the
 * rows for further checks.
 */
export async function invariants(w: World, label: string) {
  // PostgREST caps a response at 1000 rows: page through all the people, or the checks go blind
  const people: { id: string; table_id: string | null; seat: number | null; deleted_at: string | null }[] = [];
  let pageError: { message: string } | null = null;
  for (let from = 0; ; from += 1000) {
    const page = await w.db
      .from("guests")
      .select("id,table_id,seat,deleted_at")
      .eq("wedding_id", w.wedding.weddingId)
      .order("id")
      .range(from, from + 999);
    if (page.error) {
      pageError = page.error;
      break;
    }
    people.push(...page.data);
    if (page.data.length < 1000) break;
  }
  const g = { data: people, error: pageError };
  const [t] = await Promise.all([
    w.db
      .from("guest_tables")
      .select("id,capacity,pos_x,pos_y,deleted_at,spouses")
      .eq("wedding_id", w.wedding.weddingId),
  ]);
  expect(g.error, label).toBeNull();
  expect(t.error, label).toBeNull();
  const tables = new Map((t.data ?? []).map((x) => [x.id, x]));
  const seen = new Set<string>();
  for (const p of g.data ?? []) {
    if (p.seat !== null) {
      expect(p.table_id, `${label}: seat without table`).not.toBeNull();
      expect(p.seat, label).toBeGreaterThanOrEqual(1);
      const cap = tables.get(p.table_id!)?.capacity ?? null;
      if (cap !== null) expect(p.seat, `${label}: seat above capacity`).toBeLessThanOrEqual(cap);
      if (p.deleted_at === null) {
        const key = `${p.table_id}:${p.seat}`;
        expect(seen.has(key), `${label}: two people on ${key}`).toBe(false);
        seen.add(key);
      }
    }
  }
  for (const x of t.data ?? []) {
    expect(x.pos_x === null, `${label}: one coordinate only`).toBe(x.pos_y === null);
    if (x.pos_x !== null) {
      expect(x.pos_x).toBeGreaterThanOrEqual(0);
      expect(x.pos_x).toBeLessThan(48);
      expect(x.pos_y!).toBeGreaterThanOrEqual(0);
      expect(x.pos_y!).toBeLessThan(30);
    }
  }
  return { guests: g.data ?? [], tables: t.data ?? [] };
}

/** The error a call may legitimately end with; anything else (23505 on an automatic seat, 40P01) fails. */
const CLEAN = new Set([
  "seat_taken",
  "seat_out_of_range",
  "invalid_target",
  "table_deleted",
  "spouse_locked",
  "spouse_presence_locked",
]);

export type Tally = { ok: number; clean: number; deadlock: number; bad: string[] };
export const tally = (): Tally => ({ ok: 0, clean: 0, deadlock: 0, bad: [] });

/**
 * Runs one call as the server actions do: a single new try on `40P01`. After that, success or a clean
 * error only; `explicitSeat` calls may also end in `23505` (the unique index, which the app shows as
 * `seat_taken`). Everything else lands in `bad`.
 */
export async function attempt(
  t: Tally,
  call: () => PromiseLike<Reply>,
  options: { explicitSeat?: boolean } = {},
): Promise<Reply> {
  let r = await call();
  if (r.error?.code === "40P01") {
    t.deadlock += 1;
    r = await call();
  }
  if (!r.error) t.ok += 1;
  else if (
    CLEAN.has(r.error.message) ||
    (options.explicitSeat && r.error.code === "23505")
  )
    t.clean += 1;
  else t.bad.push(`${r.error.code}: ${r.error.message}`);
  return r;
}

export const noBad = (t: Tally, label: string) => expect(t.bad, label).toEqual([]);

/** Pairs of live placed tables whose drawn boxes touch (what the AC11 warning shows). */
export async function touching(w: World): Promise<[string, string][]> {
  const s = await loadGuests(asDb(w.a));
  const at = (t: TableView) =>
    t.posX != null && t.posY != null ? ({ x: t.posX, y: t.posY } satisfies Position) : null;
  const boxes = s.tables.flatMap((t) => {
    const p = at(t);
    if (t.deletedAt || !p) return [];
    const seated = s.guests
      .filter((g) => !g.deletedAt && g.tableId === t.id)
      .map((g) => ({ id: g.id, seat: g.seat ?? null }));
    const fp = footprint(
      t.shape ?? "round",
      seatCount({ capacity: t.capacity, spouses: t.spouses }, seated),
    );
    return [{ id: t.id, rect: drawnRect(p, fp)! }];
  });
  return touchingPairs(boxes);
}
