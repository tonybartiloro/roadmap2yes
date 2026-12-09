import { describe, expect, it } from "vitest";
import {
  assignGuest,
  bulkGuests,
  detectSchemaLevel,
  GuestsLoadError,
  loadGuests,
  mapDbError,
  updateGuest,
  type Db,
} from "./data";
import { restoreSeats, setSeat, setSeatWitnesses } from "./seats-data";
import { moveTable, placeTables } from "./tables-data";

type Reply = { data: unknown[] | null; error: { code?: string } | null };

/** A `Db` double: `guest_groups` answers per column list, everything else is empty. */
function fakeDb(groups: (columns: string) => Reply): { db: Db; groupReads: string[] } {
  const groupReads: string[] = [];
  const { db } = levelDb((table, columns) => {
    if (table === "guest_groups") groupReads.push(columns);
    return table === "guest_groups" ? groups(columns) : { data: [], error: null };
  });
  return { db, groupReads };
}

/** A `Db` double for the paged reads: `answer(table, columns)` decides, `reads` records them. */
function levelDb(answer: (table: string, columns: string) => Reply): {
  db: Db;
  reads: { table: string; columns: string }[];
} {
  const reads: { table: string; columns: string }[] = [];
  const from = (table: string) => {
    let columns = "";
    const b: Record<string, unknown> = {};
    b["select"] = (cols: string) => {
      columns = cols;
      return b;
    };
    b["order"] = () => b;
    b["range"] = () => b;
    b["limit"] = () => b;
    b["then"] = (resolve: (r: Reply) => unknown, reject: (e: unknown) => unknown) => {
      reads.push({ table, columns });
      return Promise.resolve(answer(table, columns)).then(resolve, reject);
    };
    return b;
  };
  return { db: { from } as unknown as Db, reads };
}

const LEGACY_ROW = { id: "g1", name: "Famiglia Rossi", deleted_at: null, version: 3 };

describe("loadGuests on a database before the R-04 migration (REV-12)", () => {
  it("retries the groups without rsvp_mode on 42703: the list still opens, every group together", async () => {
    const { db, groupReads } = fakeDb((cols) =>
      cols.includes("rsvp_mode")
        ? { data: null, error: { code: "42703" } }
        : { data: [LEGACY_ROW], error: null },
    );
    const snapshot = await loadGuests(db);
    expect(groupReads).toHaveLength(2);
    expect(groupReads[0]).toContain("rsvp_mode");
    expect(groupReads[1]).not.toContain("rsvp_mode");
    expect(snapshot.groups).toEqual([
      { id: "g1", name: "Famiglia Rossi", deletedAt: null, version: 3, rsvpMode: "together" },
    ]);
  });

  it("reads rsvp_mode when the column exists", async () => {
    const { db, groupReads } = fakeDb(() => ({
      data: [{ ...LEGACY_ROW, rsvp_mode: "separate" }],
      error: null,
    }));
    expect((await loadGuests(db)).groups[0]?.rsvpMode).toBe("separate");
    expect(groupReads).toHaveLength(1);
  });

  it("any other error code still fails the load (no silent fallback)", async () => {
    const { db, groupReads } = fakeDb(() => ({ data: null, error: { code: "XX000" } }));
    await expect(loadGuests(db)).rejects.toBeInstanceOf(GuestsLoadError);
    expect(groupReads).toHaveLength(1);
  });

  it("a missing table is still not_migrated", async () => {
    const { db } = fakeDb(() => ({ data: null, error: { code: "42P01" } }));
    await expect(loadGuests(db)).rejects.toMatchObject({ code: "not_migrated" });
  });
});

const GUEST = {
  id: "p1",
  first_name: "Anna",
  last_name: null,
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  group_id: null,
  table_id: "t1",
  deleted_at: null,
  version: 1,
};
const TABLE = { id: "t1", name: "Tavolo 1", capacity: 8, deleted_at: null, version: 1 };

/** The database as each migration level leaves it: a select naming a column it lacks is `42703`. */
function schemaDb(level: "r03" | "m1" | "m2") {
  const missing: Record<string, string[]> = {
    r03: ["seat", "witness", "spouse", "shape", "pos_x", "pos_y", "spouses", "seat_witnesses"],
    m1: ["witness", "spouse", "spouses", "seat_witnesses"],
    m2: [],
  };
  return levelDb((table, columns) => {
    if (missing[level]!.some((c) => columns.split(", ").includes(c))) {
      return { data: null, error: { code: "42703" } };
    }
    if (table === "guests") {
      return {
        data: [
          {
            ...GUEST,
            ...(columns.includes("seat") ? { seat: 3 } : {}),
            ...(columns.includes("witness") ? { witness: true, spouse: "B" } : {}),
          },
        ],
        error: null,
      };
    }
    if (table === "guest_tables") {
      return {
        data: [
          {
            ...TABLE,
            ...(columns.includes("shape") ? { shape: "rect_v", pos_x: 4, pos_y: 5 } : {}),
            ...(columns.includes("spouses") ? { spouses: true, seat_witnesses: true } : {}),
          },
        ],
        error: null,
      };
    }
    return { data: [{ ...LEGACY_ROW, rsvp_mode: "together" }], error: null };
  });
}

describe("loadGuests at the three schema levels (P7, QA-3)", () => {
  it("m2: reads seats, witnesses, spouses, shape, positions and the switch", async () => {
    const { db, reads } = schemaDb("m2");
    const snapshot = await loadGuests(db);
    expect(snapshot.schemaLevel).toBe("m2");
    expect(snapshot.guests[0]).toMatchObject({ seat: 3, witness: true, spouse: "B" });
    expect(snapshot.tables[0]).toMatchObject({
      shape: "rect_v",
      posX: 4,
      posY: 5,
      spouses: true,
      seatWitnesses: true,
    });
    expect(reads.filter((r) => r.table === "guests")).toHaveLength(1);
  });

  it("m1: falls back once on 42703, keeps seats, shapes and positions, no spouse keys", async () => {
    const { db, reads } = schemaDb("m1");
    const snapshot = await loadGuests(db);
    expect(snapshot.schemaLevel).toBe("m1");
    expect(snapshot.guests[0]).toMatchObject({ seat: 3 });
    expect(snapshot.guests[0]).not.toHaveProperty("witness");
    expect(snapshot.guests[0]).not.toHaveProperty("spouse");
    expect(snapshot.tables[0]).toMatchObject({ shape: "rect_v", posX: 4, posY: 5 });
    expect(snapshot.tables[0]).not.toHaveProperty("spouses");
    // m2 first, then m1: never a third read of the people
    expect(
      reads.filter((r) => r.table === "guests").map((r) => r.columns.includes("witness")),
    ).toEqual([true, false]);
  });

  it("r03: only the columns of R-03; nothing new in the views", async () => {
    const { db, reads } = schemaDb("r03");
    const snapshot = await loadGuests(db);
    expect(snapshot.schemaLevel).toBe("r03");
    expect(snapshot.guests[0]).not.toHaveProperty("seat");
    expect(snapshot.tables[0]).not.toHaveProperty("shape");
    expect(reads.filter((r) => r.table === "guests")).toHaveLength(3);
    const last = reads.filter((r) => r.table === "guests").at(-1)!;
    expect(last.columns).not.toMatch(/seat|witness|spouse/);
  });

  it("a probe error (not 42703) is a failed load, never a lower level", async () => {
    const { db, reads } = levelDb((table) =>
      table === "guests" ? { data: null, error: { code: "PGRST301" } } : { data: [], error: null },
    );
    await expect(loadGuests(db)).rejects.toBeInstanceOf(GuestsLoadError);
    expect(reads.filter((r) => r.table === "guests")).toHaveLength(1);
  });

  it("detectSchemaLevel finds the level, and null on a probe error", async () => {
    expect(await detectSchemaLevel(schemaDb("m2").db)).toBe("m2");
    expect(await detectSchemaLevel(schemaDb("m1").db)).toBe("m1");
    expect(await detectSchemaLevel(schemaDb("r03").db)).toBe("r03");
    expect(
      await detectSchemaLevel(levelDb(() => ({ data: null, error: { code: "XX000" } })).db),
    ).toBeNull();
  });
});

type Scripted = { data?: unknown; error?: { code?: string; message?: string } | null };

/** Chainable, awaitable query double: every method returns itself, awaiting gives the next reply. */
function chain(next: () => Scripted): unknown {
  const target = function () {};
  const proxy: unknown = new Proxy(target, {
    get(_t, prop) {
      if (prop === "then") {
        return (resolve: (r: Scripted) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve({ error: null, ...next() }).then(resolve, reject);
      }
      return () => proxy;
    },
  });
  return proxy;
}

/** A write double: records the update patches and the RPC calls, answers from the scripts. */
function writeDb(scripts: {
  update?: Scripted[];
  rpc?: Scripted[];
  tables?: Scripted;
  selectBy?: (table: string) => Scripted;
}): {
  db: Db;
  patches: { table: string; patch: Record<string, unknown> }[];
  rpcs: string[];
} {
  const patches: { table: string; patch: Record<string, unknown> }[] = [];
  const rpcs: string[] = [];
  let u = 0;
  let r = 0;
  const db = {
    from: (table: string) => ({
      update: (patch: Record<string, unknown>) => {
        patches.push({ table, patch });
        return chain(() => scripts.update?.[Math.min(u++, scripts.update.length - 1)] ?? {});
      },
      select: () => chain(() => scripts.selectBy?.(table) ?? scripts.tables ?? { data: null }),
    }),
    rpc: (name: string) => {
      rpcs.push(name);
      return chain(() => scripts.rpc?.[Math.min(r++, scripts.rpc.length - 1)] ?? {});
    },
  };
  return { db: db as unknown as Db, patches, rpcs };
}

const GUEST_VALUES = {
  firstName: "Anna",
  lastName: null,
  category: "adult" as const,
  side: null,
  phone: null,
  email: null,
  notes: null,
};

describe("a new column is written only when the database has it (P7)", () => {
  const row = { data: { version: 2 } };

  it("witness is refused before M2 and nothing is sent", async () => {
    for (const schemaLevel of ["r03", "m1", null, undefined] as const) {
      const { db, patches } = writeDb({ update: [row] });
      const result = await updateGuest(db, "u", {
        guestId: "p1",
        version: 1,
        guest: GUEST_VALUES,
        witness: true,
        schemaLevel,
      });
      // a failed probe (null) is a generic failure, not "not ready" (REV-25)
      expect(result, String(schemaLevel)).toMatchObject({
        ok: false,
        code: schemaLevel === null ? "unknown" : "not_ready",
      });
      expect(patches).toEqual([]);
    }
  });

  it("without a witness change the patch never has the column, at any level", async () => {
    for (const schemaLevel of ["r03", "m1", "m2"] as const) {
      const { db, patches } = writeDb({ update: [row] });
      const result = await updateGuest(db, "u", {
        guestId: "p1",
        version: 1,
        guest: GUEST_VALUES,
        schemaLevel,
      });
      expect(result).toMatchObject({ ok: true });
      expect(Object.keys(patches[0]!.patch)).not.toContain("witness");
    }
  });

  it("m2: sends witness, and seats a new witness at the table whose switch is on (AC19)", async () => {
    const { db, patches } = writeDb({ update: [row], tables: { data: { id: "party" } } });
    const result = await updateGuest(db, "u", {
      guestId: "p1",
      version: 1,
      guest: GUEST_VALUES,
      witness: true,
      schemaLevel: "m2",
    });
    expect(result).toMatchObject({ ok: true });
    expect(patches[0]!.patch).toMatchObject({ witness: true, table_id: "party" });
  });

  it("m2: with the switch off, or when no longer a witness, the table is left alone", async () => {
    for (const witness of [true, false]) {
      const { db, patches } = writeDb({ update: [row], tables: { data: null } });
      await updateGuest(db, "u", {
        guestId: "p1",
        version: 1,
        guest: GUEST_VALUES,
        witness,
        schemaLevel: "m2",
      });
      expect(patches[0]!.patch).toMatchObject({ witness });
      expect(Object.keys(patches[0]!.patch)).not.toContain("table_id");
    }
  });
});

describe("one retry on 40P01 (SEC-1, REV-2)", () => {
  const deadlock = { data: null, error: { code: "40P01" } };

  it("assignGuest: a deadlock victim runs again and succeeds", async () => {
    const { db, patches } = writeDb({ update: [deadlock, { data: [{ id: "p1" }] }] });
    expect(await assignGuest(db, { guestId: "p1", tableId: "t1" })).toMatchObject({ ok: true });
    expect(patches).toHaveLength(2);
  });

  it("assignGuest: a second 40P01 is a failure with its own code, after exactly two tries", async () => {
    const { db, patches } = writeDb({ update: [deadlock] });
    expect(await assignGuest(db, { guestId: "p1", tableId: "t1" })).toMatchObject({
      ok: false,
      code: "busy",
    });
    expect(patches).toHaveLength(2);
  });

  it("an ordinary error is not retried", async () => {
    const { db, patches } = writeDb({ update: [{ data: null, error: { code: "23514" } }] });
    expect(await assignGuest(db, { guestId: "p1", tableId: "t1" })).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect(patches).toHaveLength(1);
  });

  it("the RPCs (bulk, seat, restore, witnesses) retry once", async () => {
    const ok = (data: unknown) => ({ data });
    const bulk = writeDb({ rpc: [deadlock, ok({ previous: [], changed: 0, skipped: 2 })] });
    expect(await bulkGuests(bulk.db, { ids: ["a"], op: "delete" })).toMatchObject({
      ok: true,
      data: { skipped: 2 },
    });
    expect(bulk.rpcs).toEqual(["guests_bulk", "guests_bulk"]);

    const seat = writeDb({ rpc: [deadlock, ok({ previous: [] })] });
    expect(await setSeat(seat.db, { guestId: "a", tableId: "b", seat: 1 })).toMatchObject({
      ok: true,
    });
    expect(seat.rpcs).toHaveLength(2);

    const restore = writeDb({ rpc: [deadlock, ok({ restored: 1 })] });
    expect(await restoreSeats(restore.db, { previous: [] })).toMatchObject({ ok: true });
    expect(restore.rpcs).toHaveLength(2);

    const wit = writeDb({
      rpc: [deadlock, ok({ previous: [], previousOn: false, changed: 0 })],
    });
    expect(await setSeatWitnesses(wit.db, { tableId: "t", on: true })).toMatchObject({ ok: true });
    expect(wit.rpcs).toHaveLength(2);

    const twice = writeDb({ rpc: [deadlock] });
    expect(await setSeat(twice.db, { guestId: "a", tableId: "b", seat: 1 })).toMatchObject({
      ok: false,
      code: "busy",
    });
    expect(twice.rpcs).toHaveLength(2);
  });
});

describe("retry in versioned, move and place; honest failures (REV-20, 21, 26, 30)", () => {
  const deadlock = { data: null, error: { code: "40P01", message: "deadlock" } };
  const roomDb = (update: Scripted[], placed = false) =>
    writeDb({
      update,
      selectBy: (table) =>
        table === "guest_tables"
          ? {
              data: [
                {
                  id: "t1",
                  name: "T",
                  capacity: 8,
                  shape: "round",
                  pos_x: placed ? 0 : null,
                  pos_y: placed ? 0 : null,
                  deleted_at: null,
                  spouses: false,
                },
              ],
            }
          : { data: [] },
    });

  it("versioned: a 40P01 victim runs again; twice is busy after exactly two writes", async () => {
    const ok = writeDb({ update: [deadlock, { data: { version: 2 } }] });
    expect(
      await updateGuest(ok.db, "u", { guestId: "p1", version: 1, guest: GUEST_VALUES }),
    ).toMatchObject({ ok: true });
    expect(ok.patches).toHaveLength(2);
    const twice = writeDb({ update: [deadlock] });
    expect(
      await updateGuest(twice.db, "u", { guestId: "p1", version: 1, guest: GUEST_VALUES }),
    ).toMatchObject({ ok: false, code: "busy" });
    expect(twice.patches).toHaveLength(2);
  });

  it("moveTable and placeTables: one retry, then busy; two writes at most", async () => {
    const moved = roomDb([deadlock, { data: [{ id: "t1" }] }], true);
    expect(await moveTable(moved.db, { tableId: "t1", position: { x: 10, y: 10 } })).toMatchObject({
      ok: true,
    });
    expect(moved.patches).toHaveLength(2);
    const stuck = roomDb([deadlock], true);
    expect(await moveTable(stuck.db, { tableId: "t1", position: { x: 10, y: 10 } })).toMatchObject({
      ok: false,
      code: "busy",
    });
    expect(stuck.patches).toHaveLength(2);

    const placed = roomDb([deadlock, { data: [{ id: "t1" }] }]);
    expect(await placeTables(placed.db, {})).toMatchObject({
      ok: true,
      data: { placed: [{ id: "t1" }] },
    });
    expect(placed.patches).toHaveLength(2);
    const stuckPlace = roomDb([deadlock]);
    expect(await placeTables(stuckPlace.db, {})).toMatchObject({ ok: false, code: "busy" });
    expect(stuckPlace.patches).toHaveLength(2);
  });

  it("REV-20: a person who is already a witness is not pulled to the party table by an edit", async () => {
    const row = { data: { version: 2 } };
    const already = writeDb({ update: [row], tables: { data: { id: "party", witness: true } } });
    await updateGuest(already.db, "u", {
      guestId: "p1",
      version: 1,
      guest: GUEST_VALUES,
      witness: true,
      schemaLevel: "m2",
    });
    expect(Object.keys(already.patches[0]!.patch)).not.toContain("table_id");
    expect(already.patches[0]!.patch).toMatchObject({ witness: true });
  });

  it("REV-26: placeTables failing half way says how many were placed", async () => {
    const two = writeDb({
      update: [{ data: [{ id: "a" }] }, { data: null, error: { code: "XX000" } }],
      selectBy: (table) =>
        table === "guest_tables"
          ? {
              data: ["a", "b"].map((id) => ({
                id,
                name: id,
                capacity: 8,
                shape: "round",
                pos_x: null,
                pos_y: null,
                deleted_at: null,
                spouses: false,
              })),
            }
          : { data: [] },
    });
    expect(await placeTables(two.db, {})).toMatchObject({
      ok: false,
      code: "partial",
      message: "1 tavolo posizionato, gli altri no. Ricarica la pagina e riprova.",
    });
  });
});

describe("messages of the new codes (design.md)", () => {
  it("maps every database code to a fixed Italian text, never to the database's own", () => {
    const cases: [string, string][] = [
      ["seat_taken", "Questo posto è appena stato occupato."],
      ["seat_out_of_range", "Quel posto non c'è più: la capienza è cambiata."],
      ["seat_spouse", "Gli sposi siedono sempre al loro tavolo."],
      ["spouse_locked", "Gli sposi non si possono eliminare, spostare o cambiare di tavolo."],
      ["spouses_table_locked", "Il tavolo degli sposi non si può eliminare."],
      ["spouse_presence_locked", "La presenza degli sposi è sempre Sì."],
      ["table_deleted", "Questo tavolo è stato eliminato: scegline un altro."],
      ["invalid_previous", "Non posso annullare questa azione: ricarica la pagina."],
    ];
    for (const [code, message] of cases) {
      expect(mapDbError({ code: "P0001", message: code })).toEqual({ code, message });
    }
    // REV-24: only the seat index is a taken seat; another unique violation stays generic
    expect(
      mapDbError({ code: "23505", message: 'violates unique constraint "guests_table_seat_key"' }),
    ).toMatchObject({ code: "seat_taken" });
    expect(
      mapDbError({ code: "23505", message: 'violates unique constraint "rsvp_links_key"' }),
    ).toMatchObject({ code: "unknown" });
    expect(mapDbError({ code: "PGRST204" })).toMatchObject({ code: "not_ready" });
  });

  it("setSeat says which seat was taken, and not_ready when the function is missing", async () => {
    const taken = writeDb({
      rpc: [{ data: null, error: { code: "P0001", message: "seat_taken" } }],
    });
    expect(await setSeat(taken.db, { guestId: "a", tableId: "b", seat: 3 })).toMatchObject({
      ok: false,
      code: "seat_taken",
      message: "Il posto 3 è appena stato occupato.",
    });
    const missing = writeDb({ rpc: [{ data: null, error: { code: "PGRST202" } }] });
    expect(await setSeat(missing.db, { guestId: "a", tableId: "b", seat: 3 })).toMatchObject({
      ok: false,
      code: "not_ready",
      message: "Questa funzione non è ancora pronta. Riprova tra qualche minuto.",
    });
  });
});

describe("bulk actions report the spouses they skipped (AC17)", () => {
  it("sums skipped_spouses over the batches; 0 before M2", async () => {
    const big = Array.from(
      { length: 1500 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    const { db } = writeDb({
      rpc: [
        { data: { previous: [], changed: 998, skipped: 2, skipped_spouses: 2 } },
        { data: { previous: [], changed: 500, skipped: 0, skipped_spouses: 0 } },
      ],
    });
    expect(await bulkGuests(db, { ids: big, op: "delete" })).toMatchObject({
      ok: true,
      data: { changed: 1498, skipped: 2 },
    });
    const old = writeDb({ rpc: [{ data: { previous: [], changed: 3 } }] });
    expect(await bulkGuests(old.db, { ids: ["a"], op: "delete" })).toMatchObject({
      ok: true,
      data: { skipped: 0 },
    });
  });
});
