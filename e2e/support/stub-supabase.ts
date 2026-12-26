import { createServer, type Server } from "node:http";

/**
 * Stub backend for the `degraded` project: answers every request with HTTP 540 (Supabase "project
 * paused") or any other status, so the app must show `/servizio` and never redirect to the login
 * (plan 4.7, DES-16). Listen on the port of E2E_DEGRADED_SUPABASE_URL (default 54499).
 * With no stub running, that port is closed: the "unreachable" case.
 */
export type StubSupabase = { url: string; close: () => Promise<void>; requests: () => number };

export async function startStubSupabase(
  options: { port?: number; status?: number } = {},
): Promise<StubSupabase> {
  const port =
    options.port ??
    Number(new URL(process.env["E2E_DEGRADED_SUPABASE_URL"] ?? "http://127.0.0.1:54499").port);
  let count = 0;
  const server: Server = createServer((request, response) => {
    count += 1;
    request.resume();
    response.writeHead(options.status ?? 540, { "content-type": "application/json" });
    response.end(JSON.stringify({ message: "project paused (stub)" }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    url: `http://127.0.0.1:${port}`,
    requests: () => count,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** The keys the R-07 migration added to `rsvp_status` and `rsvp_page` (what an old schema lacks). */
const NEW_STATUS_KEYS = [
  "responses_until",
  "deadline_closed",
  "deadline_version",
  "wedding_date",
  "date_chosen_at",
  "date_notice_dismissed_for",
] as const;

export type OldSchemaProxy = StubSupabase & {
  stripped: () => number;
  /** Requests the location mode answered itself as the old schema would (missing table / RPC / column). */
  refused: () => number;
  /**
   * Writes (POST/PATCH) that carried a new column (location, or the Sala's in modes `sala` / `sposi`):
   * the new code must never send one (FEAT-2026-010 QA-3).
   */
  newColumnWrites: () => number;
  /** Calls to an RPC the Sala modes pretend is missing (PGRST202): none are expected from a plain visit. */
  newRpcCalls: () => number;
  /** Requests the gifts mode answered itself as the old schema would. */
  giftsRefused: () => number;
};

/** What a read of `location_estimates` answers in "probe error" mode: NOT "table missing" (QA-1). */
export type ProbeError = { status: number; code: string; message: string };

export type OldSchemaOptions = {
  port?: number;
  /** Old R-07 PR2 shape of `rsvp_status` / `rsvp_page` (default on: what the first proxy did). */
  rsvp?: boolean;
  /**
   * FEAT-2026-006 location mode (QA-1): no `location_estimates` table (PGRST205), no
   * `location_estimate_counts` RPC (PGRST202), the new columns of `decision_options` and
   * `budget_items` stripped from `select=*` (42703 when a select names them, PGRST204 when a write
   * sends them). With `probeError` the table read fails with that error instead: a loading error,
   * which must NOT be taken for "old schema".
   */
  location?: boolean | { probeError?: ProbeError };
  /**
   * FEAT-2026-009 gifts mode (QA-12): the migration did not run. `gift_items` and `gifts_received`
   * answer PGRST205 (table missing) and `has_permission(.., 'gifts', ..)` answers `false`, which is
   * what the old `role_permissions` gives. With `probeError` the table reads fail with that error
   * instead (a loading error, NOT "not migrated"). Everything else is forwarded as is.
   */
  gifts?: boolean | { probeError?: ProbeError };
  /**
   * FEAT-2026-010 mode `sala` (QA-3): NEITHER M1 NOR M2 ran (level `r03`). `guests.seat|witness|spouse`
   * and `guest_tables.spouses|seat_witnesses` answer 42703 when a select names them (PGRST204 when a write
   * sends them), `select=*` answers lose them, `shape = rect_v` writes and the positions are counted as
   * new-column writes, `guests_set_seat`, `guests_restore_seats` and `set_seat_witnesses` answer PGRST202,
   * and `location_estimate_counts` has no `spouses` key. With `probeError` the read of `guests.seat` fails
   * with that error instead (a loading error, which must NOT be taken for "old schema").
   */
  sala?: boolean | { probeError?: ProbeError };
  /** Mode `sposi` (M1 ran, M2 did not: the "M2 failed" window, level `m1`): as `sala` without `seat`. */
  sposi?: boolean;
  /**
   * FEAT-2026-013 mode `otherCosts`: NEITHER migration ran. `other_costs` answers PGRST205 (table
   * missing) and `budget_items.other_cost_id` does not exist (42703 when a select names it, PGRST204
   * when a write sends it, stripped from `select=*`). With `probeError` the table read fails with that
   * error instead (a loading error, which must NOT be taken for "old schema").
   */
  otherCosts?: boolean | { probeError?: ProbeError };
  /**
   * Mode `costLink`: only migration A ran (the table works, step B's column is missing): the table is
   * forwarded as is, `budget_items.other_cost_id` is rejected / stripped while `location_option_id` and
   * every other column stay. Writes that carry the column count in `newColumnWrites`.
   */
  costLink?: boolean;
  /**
   * FEAT-2026-031: who reads Soldi but may not write it. No role of the database is like that yet, so
   * `has_permission(.., 'budget', 'write')` answers `false`; everything else is forwarded as is.
   * Refusals count in `refused`.
   */
  readOnlyBudget?: boolean;
  /**
   * FEAT-2026-034 mode `suppliers` (BR8): the migration did not run. `suppliers` answers PGRST205, its three RPCs
   * PGRST202, and `budget_items.supplier_id` does not exist (42703 when a select or filter names it, PGRST204 when
   * a write sends it, stripped from `select=*`). Refusals count in `refused`.
   */
  suppliers?: boolean;
  /**
   * FEAT-2026-037 mode `programme` (AC8): the migration did not run. `programme_moments` and `programme_settings`
   * answer PGRST205, `rsvp_programme` and `programme_set_visible` PGRST202. Refusals count in `refused`.
   */
  programme?: boolean;
  /**
   * FEAT-2026-038 mode `proposal`: the migration did not run. `guests_accept_seats` and
   * `guests_undo_accept_seats` answer PGRST202; everything else is forwarded as is. Refusals count in
   * `newRpcCalls`.
   */
  proposal?: boolean;
  /**
   * FEAT-2026-035: neither photo migration ran. The `photo*` tables answer PGRST205 and the `photo_*` RPCs
   * PGRST202. Refusals count in `refused`.
   */
  photos?: boolean;
  /**
   * FEAT-2026-035 release 2 not migrated, release 1 yes (neither `20270101*`): the new `photo*` functions answer
   * PGRST202, the new columns of `photo_settings` and `photos` 42703, and `photo_page` has not `gallery`, `via`,
   * `people`. Refusals count in `refused`.
   */
  photosFirstRelease?: boolean;
};

const PHOTO_RPCS_2 =
  /^\/rest\/v1\/rpc\/(photo_(gallery|gallery_take|play|report|identify_guest|card|traffic_month|tidy)|photos_(hide|show))$/;
const PHOTO_COLUMNS_2 =
  /\b(gallery|drive_videos|review_first|guests_until|hidden_why|reported_at|reports|shown_at|to_decide)\b/;

const PROPOSAL_RPCS = ["guests_accept_seats", "guests_undo_accept_seats"];
const SUPPLIER_RPCS = ["save_supplier", "delete_supplier", "restore_supplier"];
const SUPPLIER_COLUMN = "supplier_id";

const ROOM_MODES = {
  sala: {
    guests: ["seat", "witness", "spouse"],
    guest_tables: ["spouses", "seat_witnesses", "pos_x", "pos_y"],
    rpcs: ["guests_set_seat", "guests_restore_seats", "set_seat_witnesses"],
  },
  sposi: {
    guests: ["witness", "spouse"],
    guest_tables: ["spouses", "seat_witnesses"],
    rpcs: ["set_seat_witnesses"],
  },
} as const;

/** Deletes the given keys from every row of an answer; returns how many went. */
function stripKeys(value: unknown, names: readonly string[]): number {
  let removed = 0;
  if (Array.isArray(value)) {
    for (const v of value) removed += stripKeys(v, names);
  } else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    for (const k of names) {
      if (k in o) {
        delete o[k];
        removed += 1;
      }
    }
    for (const v of Object.values(o)) removed += stripKeys(v, names);
  }
  return removed;
}

const NEW_OPTION_COLUMNS = [
  "price_adult_cents",
  "price_child_cents",
  "price_infant_cents",
  "cost_items",
];
const LOCATION_COLUMN = "location_option_id";

const pgrst = (status: number, code: string, message: string) => ({
  status,
  body: { code, details: null, hint: null, message },
});

/** The table a PostgREST path addresses (`/rest/v1/<table>`), or null for RPC and other paths. */
function tableOf(path: string): string | null {
  const m = /^\/rest\/v1\/([a-z_]+)$/.exec(path);
  return m ? m[1]! : null;
}

/** FEAT-2026-013: the column step B adds to `budget_items` (the link to an `other_costs` row). */
const COST_COLUMN = "other_cost_id";

/** The location-mode column a select or a body names for this table, if any. */
function newColumnIn(table: string | null, text: string): string | null {
  const names =
    table === "decision_options"
      ? NEW_OPTION_COLUMNS
      : table === "budget_items"
        ? [LOCATION_COLUMN]
        : [];
  return firstNamed(names, text);
}

/** The first of `names` that a select or a body mentions as a whole word, or null. */
function firstNamed(names: readonly string[], text: string): string | null {
  return names.find((n) => new RegExp(`\\b${n}\\b`).test(text)) ?? null;
}

/** Deletes the given columns from every row of a PostgREST answer; returns how many keys went. */
function stripColumns(value: unknown, names: readonly string[]): number {
  let removed = 0;
  if (Array.isArray(value)) {
    for (const v of value) removed += stripColumns(v, names);
  } else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    for (const k of names) {
      if (k in o) {
        delete o[k];
        removed += 1;
      }
    }
    for (const v of Object.values(o)) removed += stripColumns(v, names);
  }
  return removed;
}

/** Deletes the location-mode new columns from every row of an answer; returns how many keys went. */
function stripNewColumns(value: unknown, table: string | null): number {
  return stripColumns(
    value,
    table === "budget_items" ? [...NEW_OPTION_COLUMNS, LOCATION_COLUMN] : NEW_OPTION_COLUMNS,
  );
}

/**
 * A transparent proxy to the REAL local Supabase that answers the way an OLDER schema did, so the new
 * code runs against what production looks like in the minutes between the deploy and `migrate` (P12):
 *  - `rsvp` (default): `rsvp_status` and `rsvp_page` without the keys FEAT-2026-005 PR2 added;
 *  - `location`: FEAT-2026-006 not migrated (see `OldSchemaOptions`).
 * Everything else is forwarded as is, auth included, so a person can sign in through it. Listens on the
 * port of E2E_DEGRADED_SUPABASE_URL (the `degraded` server).
 */
export async function startOldSchemaProxy(
  backend: string,
  options: OldSchemaOptions = {},
): Promise<OldSchemaProxy> {
  const port =
    options.port ??
    Number(new URL(process.env["E2E_DEGRADED_SUPABASE_URL"] ?? "http://127.0.0.1:54499").port);
  const rsvp = options.rsvp ?? true;
  const location = Boolean(options.location);
  const probeError = typeof options.location === "object" ? options.location.probeError : undefined;
  const gifts = Boolean(options.gifts);
  const giftsProbeError = typeof options.gifts === "object" ? options.gifts.probeError : undefined;
  const roomMode: keyof typeof ROOM_MODES | null = options.sala
    ? "sala"
    : options.sposi
      ? "sposi"
      : null;
  const roomProbeError = typeof options.sala === "object" ? options.sala.probeError : undefined;
  const otherCosts = Boolean(options.otherCosts);
  const costsProbeError =
    typeof options.otherCosts === "object" ? options.otherCosts.probeError : undefined;
  const costLink = Boolean(options.costLink);
  const costColumnMissing = otherCosts || costLink;
  let newRpcCalls = 0;
  let giftsRefused = 0;
  let count = 0;
  let stripped = 0;
  let refused = 0;
  let newColumnWrites = 0;
  const server: Server = createServer((request, response) => {
    count += 1;
    const chunks: Buffer[] = [];
    request.on("data", (c: Buffer) => chunks.push(c));
    request.on("end", () => {
      void (async () => {
        try {
          const headers = new Headers();
          for (const [k, v] of Object.entries(request.headers)) {
            if (
              v === undefined ||
              ["host", "connection", "content-length", "accept-encoding"].includes(k)
            )
              continue;
            headers.set(k, Array.isArray(v) ? v.join(", ") : v);
          }
          const method = request.method ?? "GET";
          const body =
            chunks.length > 0 && method !== "GET" && method !== "HEAD"
              ? Buffer.concat(chunks)
              : undefined;
          const parsed = new URL(request.url ?? "/", "http://proxy.invalid");
          const path = parsed.pathname;
          const table = tableOf(path);

          if (options.readOnlyBudget && path === "/rest/v1/rpc/has_permission" && body) {
            const asked = body.toString("utf8");
            if (/"p_area"\s*:\s*"budget"/.test(asked) && /"p_action"\s*:\s*"write"/.test(asked)) {
              refused += 1;
              response.writeHead(200, { "content-type": "application/json" });
              response.end("false");
              return;
            }
          }

          if (options.proposal) {
            const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(path)?.[1];
            if (rpc && PROPOSAL_RPCS.includes(rpc)) {
              newRpcCalls += 1;
              const miss = pgrst(
                404,
                "PGRST202",
                `Could not find the function public.${rpc} in the schema cache`,
              );
              response.writeHead(miss.status, { "content-type": "application/json" });
              response.end(JSON.stringify(miss.body));
              return;
            }
          }

          if (options.programme) {
            const missing = /^\/rest\/v1\/(programme_moments|programme_settings)$/.exec(path)?.[1];
            const rpc = /^\/rest\/v1\/rpc\/(rsvp_programme|programme_set_visible)$/.exec(path)?.[1];
            if (missing || rpc) {
              const refusal = missing
                ? pgrst(
                    404,
                    "PGRST205",
                    `Could not find the table 'public.${missing}' in the schema cache`,
                  )
                : pgrst(
                    404,
                    "PGRST202",
                    `Could not find the function public.${rpc} in the schema cache`,
                  );
              refused += 1;
              response.writeHead(refusal.status, { "content-type": "application/json" });
              response.end(JSON.stringify(refusal.body));
              return;
            }
          }

          if (options.photos) {
            const name = /^\/rest\/v1\/(rpc\/)?(photo[a-z_]*)$/.exec(path);
            if (name) {
              refused += 1;
              const miss = name[1]
                ? pgrst(404, "PGRST202", `Could not find the function public.${name[2]}`)
                : pgrst(404, "PGRST205", `Could not find the table 'public.${name[2]}'`);
              response.writeHead(miss.status, { "content-type": "application/json" });
              response.end(JSON.stringify(miss.body));
              return;
            }
          }

          if (options.photosFirstRelease) {
            const read = method === "GET" || method === "HEAD";
            let refusal: { status: number; body: unknown } | null = null;
            if (PHOTO_RPCS_2.test(path)) {
              refusal = pgrst(404, "PGRST202", "Could not find the function in the schema cache");
            } else if (
              read &&
              (path === "/rest/v1/photo_settings" || path === "/rest/v1/photos") &&
              // `review_first` and `guests_until` were there already
              PHOTO_COLUMNS_2.test(
                decodeURIComponent(parsed.search).replace(/review_first|guests_until/g, ""),
              )
            ) {
              refusal = pgrst(400, "42703", "column does not exist");
            }
            if (refusal) {
              refused += 1;
              response.writeHead(refusal.status, { "content-type": "application/json" });
              response.end(JSON.stringify(refusal.body));
              return;
            }
          }

          if (options.suppliers) {
            const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(path)?.[1];
            const read = method === "GET" || method === "HEAD";
            const text = read ? decodeURIComponent(parsed.search) : (body?.toString("utf8") ?? "");
            let refusal: { status: number; body: unknown } | null = null;
            if (path === "/rest/v1/suppliers") {
              refusal = pgrst(
                404,
                "PGRST205",
                "Could not find the table 'public.suppliers' in the schema cache",
              );
            } else if (rpc && SUPPLIER_RPCS.includes(rpc)) {
              refusal = pgrst(
                404,
                "PGRST202",
                `Could not find the function public.${rpc} in the schema cache`,
              );
            } else if (table === "budget_items" && firstNamed([SUPPLIER_COLUMN], text)) {
              refusal = read
                ? pgrst(400, "42703", `column ${table}.${SUPPLIER_COLUMN} does not exist`)
                : pgrst(
                    400,
                    "PGRST204",
                    `Could not find the '${SUPPLIER_COLUMN}' column of '${table}' in the schema cache`,
                  );
            }
            if (refusal) {
              refused += 1;
              response.writeHead(refusal.status, { "content-type": "application/json" });
              response.end(JSON.stringify(refusal.body));
              return;
            }
          }

          if (gifts) {
            const giftTable = path === "/rest/v1/gift_items" || path === "/rest/v1/gifts_received";
            const giftPermission =
              path === "/rest/v1/rpc/has_permission" &&
              body !== undefined &&
              /"p_area"\s*:\s*"gifts"/.test(body.toString("utf8"));
            if (giftTable) {
              giftsRefused += 1;
              const miss = giftsProbeError
                ? pgrst(giftsProbeError.status, giftsProbeError.code, giftsProbeError.message)
                : pgrst(
                    404,
                    "PGRST205",
                    `Could not find the table 'public.${path.split("/").pop()}' in the schema cache`,
                  );
              response.writeHead(miss.status, { "content-type": "application/json" });
              response.end(JSON.stringify(miss.body));
              return;
            }
            if (giftPermission) {
              giftsRefused += 1;
              response.writeHead(200, { "content-type": "application/json" });
              response.end("false");
              return;
            }
          }

          if (roomMode) {
            const spec = ROOM_MODES[roomMode];
            const rpcName = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(path)?.[1];
            const names: readonly string[] =
              table === "guests" ? spec.guests : table === "guest_tables" ? spec.guest_tables : [];
            let refusal: { status: number; body: unknown } | null = null;
            if (rpcName && (spec.rpcs as readonly string[]).includes(rpcName)) {
              newRpcCalls += 1;
              refusal = pgrst(
                404,
                "PGRST202",
                `Could not find the function public.${rpcName} in the schema cache`,
              );
            } else if (names.length > 0 && (method === "GET" || method === "HEAD")) {
              const text = `${parsed.searchParams.get("select") ?? ""} ${[...parsed.searchParams.keys()].join(" ")} ${parsed.searchParams.get("order") ?? ""}`;
              const named = names.find((n) => new RegExp(`\\b${n}\\b`).test(text));
              if (named === "seat" && roomProbeError && table === "guests") {
                refusal = pgrst(roomProbeError.status, roomProbeError.code, roomProbeError.message);
              } else if (named) {
                refusal = pgrst(400, "42703", `column ${table}.${named} does not exist`);
              }
            } else if (names.length > 0 && body) {
              const text = body.toString("utf8");
              const named = names.find((n) => new RegExp(`"${n}"\\s*:`).test(text));
              const vertical = table === "guest_tables" && /"shape"\s*:\s*"rect_v"/.test(text);
              if (named || vertical) {
                newColumnWrites += 1;
                refusal = pgrst(
                  400,
                  "PGRST204",
                  `Could not find the '${named ?? "shape"}' column of '${table}' in the schema cache`,
                );
              }
            }
            if (refusal) {
              refused += 1;
              response.writeHead(refusal.status, { "content-type": "application/json" });
              response.end(JSON.stringify(refusal.body));
              return;
            }
          }

          if (otherCosts && path === "/rest/v1/other_costs") {
            refused += 1;
            const miss = costsProbeError
              ? pgrst(costsProbeError.status, costsProbeError.code, costsProbeError.message)
              : pgrst(
                  404,
                  "PGRST205",
                  "Could not find the table 'public.other_costs' in the schema cache",
                );
            response.writeHead(miss.status, { "content-type": "application/json" });
            response.end(JSON.stringify(miss.body));
            return;
          }

          if (costColumnMissing && table === "budget_items") {
            let refusal: { status: number; body: unknown } | null = null;
            if (method === "GET" || method === "HEAD") {
              const named = firstNamed(
                [COST_COLUMN],
                `${parsed.searchParams.get("select") ?? ""} ${[...parsed.searchParams.keys()].join(" ")}`,
              );
              if (named) refusal = pgrst(400, "42703", `column ${table}.${named} does not exist`);
            } else if (body && firstNamed([COST_COLUMN], body.toString("utf8"))) {
              newColumnWrites += 1;
              refusal = pgrst(
                400,
                "PGRST204",
                `Could not find the '${COST_COLUMN}' column of '${table}' in the schema cache`,
              );
            }
            if (refusal) {
              refused += 1;
              response.writeHead(refusal.status, { "content-type": "application/json" });
              response.end(JSON.stringify(refusal.body));
              return;
            }
          }

          if (location) {
            let refusal: { status: number; body: unknown } | null = null;
            if (path === "/rest/v1/location_estimates") {
              refusal = probeError
                ? pgrst(probeError.status, probeError.code, probeError.message)
                : pgrst(
                    404,
                    "PGRST205",
                    "Could not find the table 'public.location_estimates' in the schema cache",
                  );
            } else if (path === "/rest/v1/rpc/location_estimate_counts") {
              refusal = pgrst(
                404,
                "PGRST202",
                "Could not find the function public.location_estimate_counts without parameters in the schema cache",
              );
            } else if (table === "decision_options" || table === "budget_items") {
              if (method === "GET" || method === "HEAD") {
                const named = newColumnIn(
                  table,
                  `${parsed.searchParams.get("select") ?? ""} ${[...parsed.searchParams.keys()].join(" ")}`,
                );
                if (named) refusal = pgrst(400, "42703", `column ${table}.${named} does not exist`);
              } else if (body) {
                const named = newColumnIn(table, body.toString("utf8"));
                if (named) {
                  newColumnWrites += 1;
                  refusal = pgrst(
                    400,
                    "PGRST204",
                    `Could not find the '${named}' column of '${table}' in the schema cache`,
                  );
                }
              }
            }
            if (refusal) {
              refused += 1;
              response.writeHead(refusal.status, { "content-type": "application/json" });
              response.end(JSON.stringify(refusal.body));
              return;
            }
          }

          const upstream = await fetch(`${backend}${request.url}`, {
            method,
            headers,
            ...(body ? { body } : {}),
            redirect: "manual",
          });
          let payload = Buffer.from(await upstream.arrayBuffer());
          if (location && upstream.ok && path.startsWith("/rest/v1/") && payload.length > 0) {
            try {
              const json = JSON.parse(payload.toString("utf8")) as unknown;
              const removed = stripNewColumns(json, table);
              if (removed > 0) {
                stripped += removed;
                payload = Buffer.from(JSON.stringify(json));
              }
            } catch {
              /* not JSON: forward as is */
            }
          }
          if (costColumnMissing && table === "budget_items" && upstream.ok && payload.length > 0) {
            try {
              const json = JSON.parse(payload.toString("utf8")) as unknown;
              const removed = stripColumns(json, [COST_COLUMN]);
              if (removed > 0) {
                stripped += removed;
                payload = Buffer.from(JSON.stringify(json));
              }
            } catch {
              /* not JSON: forward as is */
            }
          }
          if (options.suppliers && table === "budget_items" && upstream.ok && payload.length > 0) {
            try {
              const json = JSON.parse(payload.toString("utf8")) as unknown;
              const removed = stripColumns(json, [SUPPLIER_COLUMN]);
              if (removed > 0) {
                stripped += removed;
                payload = Buffer.from(JSON.stringify(json));
              }
            } catch {
              /* not JSON: forward as is */
            }
          }
          if (roomMode && upstream.ok && payload.length > 0) {
            const spec = ROOM_MODES[roomMode];
            const names: readonly string[] =
              table === "guests"
                ? spec.guests
                : table === "guest_tables"
                  ? spec.guest_tables
                  : path === "/rest/v1/rpc/location_estimate_counts"
                    ? (["spouses"] as const)
                    : [];
            if (names.length > 0) {
              try {
                const json = JSON.parse(payload.toString("utf8")) as unknown;
                const removed = stripKeys(json, names);
                if (removed > 0) {
                  stripped += removed;
                  payload = Buffer.from(JSON.stringify(json));
                }
              } catch {
                /* not JSON: forward as is */
              }
            }
          }
          if (
            rsvp &&
            upstream.ok &&
            (path === "/rest/v1/rpc/rsvp_status" || path === "/rest/v1/rpc/rsvp_page")
          ) {
            const json = JSON.parse(payload.toString("utf8")) as Record<string, unknown> | null;
            if (json && typeof json === "object") {
              for (const key of path.endsWith("rsvp_status")
                ? NEW_STATUS_KEYS
                : (["deadline"] as const)) {
                if (key in json) {
                  delete json[key];
                  stripped += 1;
                }
              }
              payload = Buffer.from(JSON.stringify(json));
            }
          }
          if (options.photosFirstRelease && upstream.ok && path === "/rest/v1/rpc/photo_page") {
            const json = JSON.parse(payload.toString("utf8")) as unknown;
            const removed = stripKeys(json, ["gallery", "via", "people"]);
            if (removed > 0) {
              stripped += removed;
              payload = Buffer.from(JSON.stringify(json));
            }
          }
          const out: Record<string, string> = {};
          upstream.headers.forEach((v, k) => {
            if (
              !["content-encoding", "transfer-encoding", "content-length", "connection"].includes(k)
            )
              out[k] = v;
          });
          response.writeHead(upstream.status, out);
          response.end(payload);
        } catch {
          response.writeHead(502);
          response.end();
        }
      })();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    url: `http://127.0.0.1:${port}`,
    requests: () => count,
    stripped: () => stripped,
    refused: () => refused,
    newColumnWrites: () => newColumnWrites,
    newRpcCalls: () => newRpcCalls,
    giftsRefused: () => giftsRefused,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
