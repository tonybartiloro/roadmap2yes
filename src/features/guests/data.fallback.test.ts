import { describe, expect, it } from "vitest";
import {
  addGuest,
  assignGuest,
  bulkGuests,
  createFamily,
  detectSchemaLevel,
  GuestsLoadError,
  loadGuests,
  mapDbError,
  setPartyOnly,
  undoParty,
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

  it("reads the third mode, custom ('Scegli tu')", async () => {
    const { db } = fakeDb(() => ({ data: [{ ...LEGACY_ROW, rsvp_mode: "custom" }], error: null }));
    expect((await loadGuests(db)).groups[0]?.rsvpMode).toBe("custom");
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
function schemaDb(level: "r03" | "m1" | "m2" | "m3") {
  const missing: Record<string, string[]> = {
    r03: [
      "seat",
      "witness",
      "spouse",
      "party_only",
      "shape",
      "pos_x",
      "pos_y",
      "spouses",
      "seat_witnesses",
    ],
    m1: ["witness", "spouse", "party_only", "spouses", "seat_witnesses"],
    m2: ["party_only"],
    m3: [],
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
            ...(columns.includes("party_only") ? { party_only: true } : {}),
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

describe("loadGuests at the four schema levels (P7, QA-3)", () => {
  it("m3: reads party_only on top of m2 (one read of the people)", async () => {
    const { db, reads } = schemaDb("m3");
    const snapshot = await loadGuests(db);
    expect(snapshot.schemaLevel).toBe("m3");
    expect(snapshot.guests[0]).toMatchObject({ seat: 3, witness: true, partyOnly: true });
    expect(reads.filter((r) => r.table === "guests")).toHaveLength(1);
  });

  it("m2: party_only is missing (42703): falls back once, partyOnly absent, the rest as m2", async () => {
    const { db, reads } = schemaDb("m2");
    const snapshot = await loadGuests(db);
    expect(snapshot.schemaLevel).toBe("m2");
    expect(snapshot.guests[0]).toMatchObject({ seat: 3, witness: true, spouse: "B" });
    expect(snapshot.guests[0]).not.toHaveProperty("partyOnly");
    expect(
      reads.filter((r) => r.table === "guests").map((r) => r.columns.includes("party_only")),
    ).toEqual([true, false]);
    expect(snapshot.tables[0]).toMatchObject({
      shape: "rect_v",
      posX: 4,
      posY: 5,
      spouses: true,
      seatWitnesses: true,
    });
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
    // m3, m2, then m1: never a fourth read of the people
    expect(
      reads.filter((r) => r.table === "guests").map((r) => r.columns.includes("witness")),
    ).toEqual([true, true, false]);
  });

  it("r03: only the columns of R-03; nothing new in the views", async () => {
    const { db, reads } = schemaDb("r03");
    const snapshot = await loadGuests(db);
    expect(snapshot.schemaLevel).toBe("r03");
    expect(snapshot.guests[0]).not.toHaveProperty("seat");
    expect(snapshot.tables[0]).not.toHaveProperty("shape");
    expect(reads.filter((r) => r.table === "guests")).toHaveLength(4);
    const last = reads.filter((r) => r.table === "guests").at(-1)!;
    expect(last.columns).not.toMatch(/seat|witness|spouse|party_only/);
  });

  it("a probe error (not 42703) is a failed load, never a lower level", async () => {
    const { db, reads } = levelDb((table) =>
      table === "guests" ? { data: null, error: { code: "PGRST301" } } : { data: [], error: null },
    );
    await expect(loadGuests(db)).rejects.toBeInstanceOf(GuestsLoadError);
    expect(reads.filter((r) => r.table === "guests")).toHaveLength(1);
  });

  it("detectSchemaLevel finds the level, and null on a probe error", async () => {
    expect(await detectSchemaLevel(schemaDb("m3").db)).toBe("m3");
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
  rpcArgs: Record<string, unknown>[];
} {
  const patches: { table: string; patch: Record<string, unknown> }[] = [];
  const rpcs: string[] = [];
  const rpcArgs: Record<string, unknown>[] = [];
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
    rpc: (name: string, args: Record<string, unknown>) => {
      rpcs.push(name);
      rpcArgs.push(args);
      return chain(() => scripts.rpc?.[Math.min(r++, scripts.rpc.length - 1)] ?? {});
    },
  };
  return { db: db as unknown as Db, patches, rpcs, rpcArgs };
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
      data: { skipped: 0, skippedParty: 0 },
    });
  });

  it("sums skipped_party (assign_table only) over the batches", async () => {
    const big = Array.from(
      { length: 1200 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    const { db } = writeDb({
      rpc: [
        { data: { previous: [], changed: 990, skipped: 0, skipped_party: 10 } },
        { data: { previous: [], changed: 195, skipped: 0, skipped_party: 5 } },
      ],
    });
    expect(await bulkGuests(db, { ids: big, op: "assign_table", target: "t" })).toMatchObject({
      ok: true,
      data: { changed: 1185, skippedParty: 15 },
    });
  });
});

describe("solo al party on an old database writes nothing (AC10, QA-2)", () => {
  const row = { data: { version: 2 } };
  const BELOW = ["r03", "m1", "m2", null, undefined] as const;

  it("an edit that sets the flag is refused below m3 and sends no patch", async () => {
    for (const schemaLevel of BELOW) {
      for (const partyOnly of [true, false]) {
        const { db, patches } = writeDb({ update: [row] });
        const result = await updateGuest(db, "u", {
          guestId: "p1",
          version: 1,
          guest: GUEST_VALUES,
          partyOnly,
          schemaLevel,
        });
        expect(result, String(schemaLevel)).toMatchObject({
          ok: false,
          code: schemaLevel === null ? "unknown" : "not_ready",
        });
        expect(patches).toEqual([]);
      }
    }
  });

  it("an edit without the flag never has party_only in the patch, at any level", async () => {
    for (const schemaLevel of ["r03", "m1", "m2", "m3"] as const) {
      const { db, patches } = writeDb({ update: [row] });
      await updateGuest(db, "u", { guestId: "p1", version: 1, guest: GUEST_VALUES, schemaLevel });
      expect(Object.keys(patches[0]!.patch)).not.toContain("party_only");
    }
  });

  it("m3: marking sends party_only, table_id null and seat null, even when a table was chosen (PO-1)", async () => {
    const { db, patches } = writeDb({ update: [row] });
    const result = await updateGuest(db, "u", {
      guestId: "p1",
      version: 1,
      guest: GUEST_VALUES,
      tableId: "t-chosen",
      partyOnly: true,
      schemaLevel: "m3",
    });
    expect(result).toMatchObject({ ok: true });
    expect(patches[0]!.patch).toMatchObject({ party_only: true, table_id: null, seat: null });
  });

  it("m3: unmarking sends only the flag (the person was not seated)", async () => {
    const { db, patches } = writeDb({ update: [row] });
    await updateGuest(db, "u", {
      guestId: "p1",
      version: 1,
      guest: GUEST_VALUES,
      partyOnly: false,
      schemaLevel: "m3",
    });
    expect(patches[0]!.patch).toMatchObject({ party_only: false });
    expect(Object.keys(patches[0]!.patch)).not.toContain("table_id");
  });

  it("m3: a witness made at the same time as the mark is not seated at the party table", async () => {
    const { db, patches } = writeDb({ update: [row], tables: { data: { id: "party" } } });
    await updateGuest(db, "u", {
      guestId: "p1",
      version: 1,
      guest: GUEST_VALUES,
      witness: true,
      partyOnly: true,
      schemaLevel: "m3",
    });
    expect(patches[0]!.patch).toMatchObject({ witness: true, party_only: true, table_id: null });
  });

  it("m3: a witness who is party-only already is not pulled to the party table by an edit", async () => {
    const { db, patches } = writeDb({
      update: [row],
      tables: { data: { id: "party", witness: false, party_only: true } },
    });
    await updateGuest(db, "u", {
      guestId: "p1",
      version: 1,
      guest: GUEST_VALUES,
      witness: true,
      schemaLevel: "m3",
    });
    expect(Object.keys(patches[0]!.patch)).not.toContain("table_id");
  });

  it("m3: a stored party-only person made a witness while saved as 'Tutto' sits at the party table (REV-3)", async () => {
    const { db, patches } = writeDb({
      update: [row],
      tables: { data: { id: "party", witness: false, party_only: true } },
    });
    await updateGuest(db, "u", {
      guestId: "p1",
      version: 1,
      guest: GUEST_VALUES,
      witness: true,
      partyOnly: false,
      schemaLevel: "m3",
    });
    expect(patches[0]!.patch).toMatchObject({
      witness: true,
      party_only: false,
      table_id: "party",
    });
  });

  it("m3 keeps writing witness like m2", async () => {
    const { db, patches } = writeDb({ update: [row], tables: { data: null } });
    await updateGuest(db, "u", {
      guestId: "p1",
      version: 1,
      guest: GUEST_VALUES,
      witness: true,
      schemaLevel: "m3",
    });
    expect(patches[0]!.patch).toMatchObject({ witness: true });
  });

  it("a new person marked party-only is refused below m3, nothing is sent", async () => {
    for (const schemaLevel of BELOW) {
      const { db, patches } = writeDb({});
      const result = await addGuest(db, {
        guest: { ...GUEST_VALUES, partyOnly: true },
        schemaLevel,
      });
      expect(result, String(schemaLevel)).toMatchObject({ ok: false });
      expect(patches).toEqual([]);
    }
  });

  it("a family with a party row is refused below m3 and never reaches the RPC", async () => {
    for (const schemaLevel of BELOW) {
      const { db, rpcs } = writeDb({});
      const result = await createFamily(db, {
        name: "Famiglia Rossi",
        side: null,
        guests: [GUEST_VALUES, { ...GUEST_VALUES, partyOnly: true }],
        schemaLevel,
      });
      expect(result, String(schemaLevel)).toMatchObject({ ok: false });
      expect(rpcs).toEqual([]);
    }
  });

  it("the family payload carries party_only only for a party row, and none at all otherwise", async () => {
    const reply = { data: { group_id: "g", guest_ids: ["a", "b"] } };
    const plain = writeDb({ rpc: [reply] });
    await createFamily(plain.db, { name: "F", side: null, guests: [GUEST_VALUES, GUEST_VALUES] });
    const plainRows = plain.rpcArgs[0]!["p_rows"] as Record<string, unknown>[];
    expect(plainRows.every((r) => !("party_only" in r))).toBe(true);

    const mixed = writeDb({ rpc: [reply] });
    await createFamily(mixed.db, {
      name: "F",
      side: null,
      guests: [GUEST_VALUES, { ...GUEST_VALUES, partyOnly: true }],
      schemaLevel: "m3",
    });
    const rows = mixed.rpcArgs[0]!["p_rows"] as Record<string, unknown>[];
    expect("party_only" in rows[0]!).toBe(false);
    expect(rows[1]).toMatchObject({ party_only: true });
  });

  it("setPartyOnly: refused below m3; m3 calls guests_bulk with party_on / party_off", async () => {
    for (const schemaLevel of BELOW) {
      const { db, rpcs } = writeDb({});
      expect(await setPartyOnly(db, { ids: ["a"], value: true, schemaLevel })).toMatchObject({
        ok: false,
      });
      expect(rpcs).toEqual([]);
    }
    for (const value of [true, false]) {
      const { db, rpcArgs } = writeDb({
        rpc: [{ data: { previous: [{ id: "a", op: "party" }], changed: 1, skipped: 2 } }],
      });
      expect(
        await setPartyOnly(db, { ids: ["a"], value, schemaLevel: "m3" }),
      ).toMatchObject({ ok: true, data: { changed: 1, skipped: 2 } });
      expect(rpcArgs[0]).toMatchObject({ p_op: value ? "party_on" : "party_off" });
    }
  });
});

describe("undoParty: the outcome is readable (DES-5, PO-1)", () => {
  const entry = {
    id: "a",
    op: "party" as const,
    group_id: null,
    table_id: "t",
    deleted: false,
    seat: 2,
    party_only: false,
  };

  it("calls guests_bulk_undo and says nothing odd when every seat came back", async () => {
    const { db, rpcs } = writeDb({
      rpc: [{ data: { restored: 3, skipped: 0, seat_moved: 0 } }],
    });
    expect(await undoParty(db, { previous: [entry] })).toMatchObject({
      ok: true,
      data: { restored: 3, seatMoved: 0, message: "Rimesse a posto." },
    });
    expect(rpcs).toEqual(["guests_bulk_undo"]);
  });

  it("names the seats that were taken, singular and plural", async () => {
    const one = writeDb({ rpc: [{ data: { restored: 3, skipped: 0, seat_moved: 1 } }] });
    expect(await undoParty(one.db, { previous: [entry] })).toMatchObject({
      data: { message: "Ho rimesso 3 persone; 1 posto era già occupato." },
    });
    const two = writeDb({ rpc: [{ data: { restored: 1, skipped: 0, seat_moved: 2 } }] });
    expect(await undoParty(two.db, { previous: [entry] })).toMatchObject({
      data: { message: "Ho rimesso 1 persona; 2 posti erano già occupati." },
    });
  });

  it("says so when nobody could be put back (0 restored)", async () => {
    const { db } = writeDb({ rpc: [{ data: { restored: 0, skipped: 0, seat_moved: 0 } }] });
    const result = await undoParty(db, { previous: [entry] });
    expect(result).toMatchObject({ ok: true, data: { restored: 0 } });
    expect(result.ok && result.data.message).toBe(
      "Non ho rimesso nessuno: nel frattempo è cambiato qualcosa.",
    );
  });

  it("an old database without seat_moved reads as 0", async () => {
    const { db } = writeDb({ rpc: [{ data: { restored: 1 } }] });
    expect(await undoParty(db, { previous: [entry] })).toMatchObject({
      ok: true,
      data: { seatMoved: 0 },
    });
  });
});

describe("messages of the party codes (design.md)", () => {
  it("maps party_only_table and party_only_spouse to fixed Italian texts", () => {
    expect(mapDbError({ code: "P0001", message: "party_only_table" })).toEqual({
      code: "party_only_table",
      message: "Chi viene solo al party non ha posto a tavola.",
    });
    expect(mapDbError({ code: "P0001", message: "party_only_spouse" })).toEqual({
      code: "party_only_spouse",
      message: "Gli sposi vengono sempre a tutto.",
    });
  });

  it("the Annulla of Cambia posto on someone marked meanwhile gets the readable line", async () => {
    const { db } = writeDb({
      rpc: [{ data: null, error: { code: "P0001", message: "party_only_table" } }],
    });
    expect(
      await restoreSeats(db, { previous: [{ id: "a", table_id: "t", seat: 1 }] }),
    ).toMatchObject({
      ok: false,
      code: "party_only_table",
      message: "Ora viene solo al party: non torna a tavola.",
    });
  });
});
