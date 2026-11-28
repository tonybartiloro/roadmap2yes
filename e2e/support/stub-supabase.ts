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

export type OldSchemaProxy = StubSupabase & { stripped: () => number };

/**
 * A transparent proxy to the REAL local Supabase that answers `rsvp_status` and `rsvp_page` the way the
 * schema BEFORE FEAT-2026-005 PR2 did: without the keys the migration added. The app (new code) then
 * runs against what production looks like in the minutes between the deploy and `migrate` (P12):
 * writes hidden, no deadline, no error. Everything else is forwarded as is, auth included, so a person
 * can sign in through it. Listens on the port of E2E_DEGRADED_SUPABASE_URL (the `degraded` server).
 */
export async function startOldSchemaProxy(
  backend: string,
  options: { port?: number } = {},
): Promise<OldSchemaProxy> {
  const port =
    options.port ??
    Number(new URL(process.env["E2E_DEGRADED_SUPABASE_URL"] ?? "http://127.0.0.1:54499").port);
  let count = 0;
  let stripped = 0;
  const server: Server = createServer((request, response) => {
    count += 1;
    const chunks: Buffer[] = [];
    request.on("data", (c: Buffer) => chunks.push(c));
    request.on("end", () => {
      void (async () => {
        try {
          const headers = new Headers();
          for (const [k, v] of Object.entries(request.headers)) {
            if (v === undefined || ["host", "connection", "content-length", "accept-encoding"].includes(k)) continue;
            headers.set(k, Array.isArray(v) ? v.join(", ") : v);
          }
          const method = request.method ?? "GET";
          const body = chunks.length > 0 && method !== "GET" && method !== "HEAD" ? Buffer.concat(chunks) : undefined;
          const upstream = await fetch(`${backend}${request.url}`, { method, headers, ...(body ? { body } : {}), redirect: "manual" });
          let payload = Buffer.from(await upstream.arrayBuffer());
          const path = (request.url ?? "").split("?")[0];
          if (upstream.ok && (path === "/rest/v1/rpc/rsvp_status" || path === "/rest/v1/rpc/rsvp_page")) {
            const json = JSON.parse(payload.toString("utf8")) as Record<string, unknown> | null;
            if (json && typeof json === "object") {
              for (const key of path.endsWith("rsvp_status") ? NEW_STATUS_KEYS : (["deadline"] as const)) {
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
            if (!["content-encoding", "transfer-encoding", "content-length", "connection"].includes(k)) out[k] = v;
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
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
