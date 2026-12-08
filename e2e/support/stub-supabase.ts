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
  /** Writes (POST/PATCH) that carried a new location column: the new code must never send one. */
  newColumnWrites: () => number;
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
};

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

/** The new column a select or a body names for this table, if any. */
function newColumnIn(table: string | null, text: string): string | null {
  const names =
    table === "decision_options"
      ? NEW_OPTION_COLUMNS
      : table === "budget_items"
        ? [LOCATION_COLUMN]
        : [];
  return names.find((n) => new RegExp(`\\b${n}\\b`).test(text)) ?? null;
}

/** Deletes the new columns from every row of a PostgREST answer; returns how many keys went. */
function stripNewColumns(value: unknown, table: string | null): number {
  let removed = 0;
  if (Array.isArray(value)) {
    for (const v of value) removed += stripNewColumns(v, table);
  } else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    const names =
      table === "budget_items" ? [...NEW_OPTION_COLUMNS, LOCATION_COLUMN] : NEW_OPTION_COLUMNS;
    for (const k of names) {
      if (k in o) {
        delete o[k];
        removed += 1;
      }
    }
    for (const v of Object.values(o)) removed += stripNewColumns(v, table);
  }
  return removed;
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
    giftsRefused: () => giftsRefused,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
