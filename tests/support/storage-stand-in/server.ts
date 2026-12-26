// A local stand-in for Google (OAuth and Drive), Backblaze (native and S3) and Cloudflare R2, for Vitest and
// Playwright.
// It proves OUR code against what the documentation says: how the real services behave is not proven here.
//
// Every real address has one local form, `{origin}/__host/{real host}{path}{query}` (see `divert`), so signed
// addresses still verify. Nothing is stored on disk and nothing leaves this process.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type OutgoingHttpHeaders,
  type ServerResponse,
} from "node:http";
import { signature } from "../../../src/lib/storage/sigv4";

/** Invented credentials the stand-in accepts. */
export const STAND_IN = {
  drive: {
    clientId: "424242-finto.apps.googleusercontent.com",
    clientSecret: "finto-client-secret",
    code: "finto-codice",
    refreshToken: "finto-refresh-token",
  },
  b2: { master: { keyId: "finto-master-id", key: "finto-master-key" }, accountId: "finto-account" },
  // The bucket and the key the couple would have made in Cloudflare's pages: they are there from the start.
  r2: {
    address: "https://0123456789abcdef0123456789abcdef.eu.r2.cloudflarestorage.com",
    accountId: "0123456789abcdef0123456789abcdef",
    bucket: "finto-foto",
    keyId: "fedcba9876543210fedcba9876543210",
    key: "finto-r2-secret-00000000000000000000000000000000",
  },
} as const;

/**
 * `at`: `drive.<op>` (auth, token, about, list, folder, ids, session, status, chunk, meta, media, delete,
 * cancel), `b2.<op>` (authorize, list_buckets, create_bucket, update_bucket, create_key, multipart, part,
 * list_parts, complete, abort, put, get, head, delete, versions) or `r2.<op>` (the S3 ones, with list for versions).
 */
export type Fault = {
  at: string;
  /** Answer with this status; `reason` is Google's reason, Backblaze's or S3's code. */
  status?: number;
  reason?: string;
  /** Cut the connection halfway through the request (a Drive piece keeps its first half). */
  die?: boolean;
  delayMs?: number;
  /** How many times; absent = until reset. */
  times?: number;
};

export type Settings = {
  /**
   * False: the browser gets no CORS headers from that service. `drive` is the upload session, `driveRead` the
   * reading of a file with a key (Google does not document it).
   */
  cors: { drive: boolean; b2: boolean; r2: boolean; driveRead: boolean };
  /** The methods of the CORS text the couple pasted in Cloudflare. */
  r2Methods: string[];
  /** True: R2 takes a part whose length is not the signed one (it does not say it refuses it). */
  r2IgnoresLength: boolean;
  /** False: R2 ignores `response-content-*` on a signed address (not documented). */
  r2Overrides: boolean;
  /** Objects per page of R2's list. */
  r2PageSize: number;
  /** `limit` null = the account has none. */
  quota: { limit: number | null; usage: number };
  /** Added to every size the services report for a finished file. */
  sizeDelta: number;
  /** Where Drive says the upload session is. */
  sessionHost: string;
  region: string;
  /** False: Google does not grant the drive.file permission. */
  scopeGranted: boolean;
};

export type SettingsPatch = Partial<Omit<Settings, "cors">> & { cors?: Partial<Settings["cors"]> };

const isR2 = (host: string) => host.endsWith(".r2.cloudflarestorage.com");

const defaults = (): Settings => ({
  cors: { drive: true, b2: true, r2: true, driveRead: true },
  r2Methods: ["GET", "PUT"],
  r2IgnoresLength: false,
  r2Overrides: true,
  r2PageSize: 1000,
  quota: { limit: 16_106_127_360, usage: 1_000_000 },
  sizeDelta: 0,
  sessionHost: "www.googleapis.com",
  region: "eu-central-003",
  scopeGranted: true,
});

const HOSTS =
  /^(www\.googleapis\.com|oauth2\.googleapis\.com|accounts\.google\.com|[a-z0-9.-]+\.backblazeb2\.com|[0-9a-f]{32}\.eu\.r2\.cloudflarestorage\.com)$/;

/** The local form of a real address. Any other host is refused: a test must never reach the network. */
export function divert(url: string, origin: string): string {
  const real = new URL(url);
  if (!HOSTS.test(real.hostname)) throw new Error("stand-in: unexpected host");
  return `${origin}/__host/${real.host}${real.pathname}${real.search}`;
}

type DriveFile = { name: string; mime: string; parents: string[]; data: Buffer; created: number };
type Session = {
  id: string;
  name: string;
  mime: string;
  parents: string[];
  size: number;
  origin: string;
  data: Buffer;
  done: boolean;
};
type Version = { id: string; data: Buffer; mime: string };
type Bucket = {
  id: string;
  name: string;
  type: string;
  cors: { allowedOrigins: string[] }[];
  lifecycle: unknown[];
  objects: Map<string, Version[]>;
};

const GOOGLE_CHUNK = 256 * 1024;
const PART_MIN = 5 * 1024 * 1024;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const md5 = (data: Buffer) => createHash("md5").update(data).digest("hex");
const esc = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function readBody(req: IncomingMessage): Promise<{ body: Buffer; complete: boolean }> {
  const chunks: Buffer[] = [];
  try {
    for await (const chunk of req) chunks.push(chunk as Buffer);
  } catch {
    return { body: Buffer.concat(chunks), complete: false };
  }
  return { body: Buffer.concat(chunks), complete: req.complete };
}

export async function startStandIn(options: { port?: number } = {}) {
  let settings = defaults();
  let faults: Fault[] = [];
  const log: string[] = [];
  const files = new Map<string, DriveFile>();
  const sessions = new Map<string, Session>();
  const codes = new Map<string, string>(); // code -> PKCE challenge
  const accessTokens = new Set<string>();
  const buckets = new Map<string, Bucket>();
  const keys = new Map<string, { key: string; bucketId: string; capabilities: string[] }>();
  const uploads = new Map<
    string,
    { bucket: string; key: string; mime: string; parts: Map<number, Buffer> }
  >();
  let nativeToken = "";

  /** R2's bucket and key, among the others under names of their own. */
  function addR2() {
    buckets.set(STAND_IN.r2.bucket, {
      id: "r2",
      name: STAND_IN.r2.bucket,
      type: "r2",
      cors: [],
      lifecycle: [],
      objects: new Map(),
    });
    keys.set(STAND_IN.r2.keyId, { key: STAND_IN.r2.key, bucketId: "r2", capabilities: [] });
  }
  addR2();

  function reset() {
    settings = defaults();
    faults = [];
    log.length = 0;
    for (const store of [files, sessions, codes, buckets, keys, uploads]) store.clear();
    accessTokens.clear();
    nativeToken = "";
    addR2();
  }

  function takeFault(at: string): Fault | undefined {
    log.push(at);
    const index = faults.findIndex((f) => f.at === at);
    const fault = faults[index];
    if (!fault) return undefined;
    if (fault.times !== undefined && (fault.times -= 1) <= 0) faults.splice(index, 1);
    return fault;
  }

  type Reply = (status: number, body?: string | Buffer, headers?: OutgoingHttpHeaders) => void;
  type Request = {
    req: IncomingMessage;
    res: ServerResponse;
    url: URL;
    host: string;
    path: string;
    body: Buffer;
    complete: boolean;
  };

  /** Runs the fault set for `at`; true when the request has been dealt with. */
  async function faulted(
    r: Request,
    at: string,
    reply: Reply,
    error: (reason: string) => string,
  ): Promise<Fault | boolean> {
    const fault = takeFault(at);
    if (!fault) return false;
    if (fault.delayMs) await sleep(fault.delayMs);
    if (fault.status) {
      reply(fault.status, error(fault.reason ?? ""));
      return true;
    }
    if (fault.die) return fault;
    return false;
  }

  // ---------- Google ----------

  async function google(r: Request) {
    const { req, res, url, path, body } = r;
    const origin = req.headers.origin;
    const session = sessions.get(url.searchParams.get("upload_id") ?? "");
    const cors: OutgoingHttpHeaders =
      session && origin && session.origin === origin && settings.cors.drive
        ? {
            "access-control-allow-origin": origin,
            "access-control-expose-headers": "range",
            vary: "origin",
          }
        : {};
    const reply: Reply = (status, data, headers = {}) =>
      void res.writeHead(status, { ...cors, ...headers }).end(data);
    const json = (status: number, value: unknown) =>
      reply(status, JSON.stringify(value), { "content-type": "application/json" });
    const apiError = (reason: string) => JSON.stringify({ error: { errors: [{ reason }] } });
    const fail = (status: number, reason: string) => reply(status, apiError(reason));
    const stop = async (at: string, error = apiError) => {
      const outcome = await faulted(r, at, reply, error);
      if (outcome === false) return false;
      if (outcome !== true) res.destroy();
      return true;
    };

    // Reading a file with a key, from the browser ("Scarica tutto").
    const reading =
      /^\/drive\/v3\/files\/[^/]+$/.test(path) && url.searchParams.get("alt") === "media";
    if (reading && origin && settings.cors.driveRead) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("access-control-expose-headers", "content-length,content-range");
      res.setHeader("vary", "origin");
    }

    if (req.method === "OPTIONS" && reading) {
      if (!origin || !settings.cors.driveRead) return reply(403);
      return reply(200, undefined, {
        "access-control-allow-methods": "GET",
        "access-control-allow-headers": "authorization,range",
      });
    }
    if (req.method === "OPTIONS") {
      if (!origin || !settings.cors.drive) return reply(403);
      return reply(200, undefined, {
        "access-control-allow-origin": origin,
        "access-control-allow-methods": "PUT",
        "access-control-allow-headers": "content-range,content-type",
      });
    }

    if (r.host === "accounts.google.com") {
      if (await stop("drive.auth")) return;
      const back = new URL(url.searchParams.get("redirect_uri") ?? "http://invalid.invalid");
      const code = `${STAND_IN.drive.code}-${randomBytes(6).toString("hex")}`;
      codes.set(code, url.searchParams.get("code_challenge") ?? "");
      back.searchParams.set("code", code);
      back.searchParams.set("state", url.searchParams.get("state") ?? "");
      return reply(302, undefined, { location: back.toString() });
    }

    if (r.host === "oauth2.googleapis.com" && path === "/revoke") {
      // What was given out stops working, as after a real revocation.
      if (await stop("drive.revoke")) return;
      accessTokens.clear();
      return reply(200);
    }

    if (r.host === "oauth2.googleapis.com") {
      const tokenError = (reason: string) => JSON.stringify({ error: reason });
      if (await stop("drive.token", tokenError)) return;
      const form = new URLSearchParams(body.toString());
      if (
        form.get("client_id") !== STAND_IN.drive.clientId ||
        form.get("client_secret") !== STAND_IN.drive.clientSecret
      ) {
        return reply(401, tokenError("invalid_client"));
      }
      if (form.get("grant_type") === "authorization_code") {
        const code = form.get("code") ?? "";
        const challenge = codes.get(code);
        const verified = createHash("sha256")
          .update(form.get("code_verifier") ?? "")
          .digest("base64url");
        if (code !== STAND_IN.drive.code && challenge !== verified)
          return reply(400, tokenError("invalid_grant"));
        codes.delete(code);
      } else if (form.get("refresh_token") !== STAND_IN.drive.refreshToken) {
        return reply(400, tokenError("invalid_grant"));
      }
      const access = `finto-access-${randomBytes(8).toString("hex")}`;
      accessTokens.add(access);
      return json(200, {
        access_token: access,
        expires_in: 3600,
        refresh_token: STAND_IN.drive.refreshToken,
        scope: settings.scopeGranted ? "https://www.googleapis.com/auth/drive.file" : "openid",
      });
    }

    // The session address is its own authorisation.
    if (path === "/upload/drive/v3/files" && url.searchParams.has("upload_id")) {
      if (req.method === "DELETE") {
        if (await stop("drive.cancel")) return;
        sessions.delete(url.searchParams.get("upload_id") ?? "");
        return reply(session ? 499 : 404);
      }
      const range = String(req.headers["content-range"] ?? "");
      const piece = range.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
      const outcome = await faulted(r, piece ? "drive.chunk" : "drive.status", reply, apiError);
      if (outcome === true) return;
      if (!session) return fail(404, "notFound");
      const held = () =>
        session.data.length ? { range: `bytes=0-${session.data.length - 1}` } : {};
      const finished = () => json(200, { id: session.id });
      if (session.done) return finished();
      if (piece) {
        const [start, end, total] = [Number(piece[1]), Number(piece[2]), Number(piece[3])];
        const cut = outcome !== false || !r.complete;
        if (total !== session.size || end >= total) return fail(400, "invalidContentRange");
        if (!cut && body.length !== end - start + 1) return fail(400, "invalidContentRange");
        if (!cut && end + 1 < total && body.length % GOOGLE_CHUNK !== 0)
          return fail(400, "invalidChunkSize");
        if (start > session.data.length) return reply(308, undefined, held());
        const kept = cut
          ? body.subarray(0, Math.floor(body.length / 2 / GOOGLE_CHUNK) * GOOGLE_CHUNK)
          : body;
        session.data = Buffer.concat([session.data.subarray(0, start), kept]);
        if (cut) return void res.destroy();
        if (session.data.length === session.size) {
          session.done = true;
          files.set(session.id, {
            name: session.name,
            mime: session.mime,
            parents: session.parents,
            data: session.data,
            created: Date.now(),
          });
          return finished();
        }
      } else if (outcome !== false) {
        return void res.destroy();
      }
      return reply(308, undefined, held());
    }

    const bearer = String(req.headers.authorization ?? "").replace(/^Bearer /, "");
    const unauthorised = () => fail(401, "authError");
    const usage = () =>
      settings.quota.usage + [...files.values()].reduce((sum, f) => sum + f.data.length, 0);

    if (path === "/drive/v3/about") {
      if (await stop("drive.about")) return;
      if (!accessTokens.has(bearer)) return unauthorised();
      const limit = settings.quota.limit === null ? {} : { limit: String(settings.quota.limit) };
      return json(200, {
        user: { permissionId: "finto-permission" },
        storageQuota: { ...limit, usage: String(usage()) },
      });
    }
    if (path === "/drive/v3/files/generateIds") {
      if (await stop("drive.ids")) return;
      if (!accessTokens.has(bearer)) return unauthorised();
      return json(200, { ids: [`finto-${randomUUID()}`] });
    }
    if (path === "/drive/v3/files" && req.method === "GET") {
      if (await stop("drive.list")) return;
      if (!accessTokens.has(bearer)) return unauthorised();
      const name = url.searchParams
        .get("q")
        ?.match(/name='(.*?)(?<!\\)'/)?.[1]
        ?.replace(/\\'/g, "'");
      const found = [...files].filter(([, f]) => f.name === name && f.mime.endsWith(".folder"));
      return json(200, { files: found.map(([id]) => ({ id })) });
    }
    if (path === "/drive/v3/files" && req.method === "POST") {
      if (await stop("drive.folder")) return;
      if (!accessTokens.has(bearer)) return unauthorised();
      const meta = JSON.parse(body.toString()) as { name: string; mimeType: string };
      const id = `finto-${randomUUID()}`;
      files.set(id, {
        name: meta.name,
        mime: meta.mimeType,
        parents: [],
        data: Buffer.alloc(0),
        created: Date.now(),
      });
      return json(200, { id });
    }
    if (path === "/upload/drive/v3/files" && req.method === "POST") {
      if (await stop("drive.session")) return;
      if (!accessTokens.has(bearer)) return unauthorised();
      const meta = JSON.parse(body.toString()) as {
        id: string;
        name: string;
        mimeType: string;
        parents?: string[];
      };
      const size = Number(req.headers["x-upload-content-length"]);
      if (settings.quota.limit !== null && usage() + size > settings.quota.limit)
        return fail(403, "storageQuotaExceeded");
      const id = randomUUID();
      sessions.set(id, {
        id: meta.id,
        name: meta.name,
        mime: meta.mimeType,
        parents: meta.parents ?? [],
        size,
        origin: origin ?? "",
        data: Buffer.alloc(0),
        done: false,
      });
      return reply(200, undefined, {
        location: `https://${settings.sessionHost}/upload/drive/v3/files?uploadType=resumable&upload_id=${id}`,
      });
    }

    const id = decodeURIComponent(path.match(/^\/drive\/v3\/files\/([^/]+)$/)?.[1] ?? "");
    const media = url.searchParams.get("alt") === "media";
    if (await stop(req.method === "DELETE" ? "drive.delete" : media ? "drive.media" : "drive.meta"))
      return;
    if (!accessTokens.has(bearer)) return unauthorised();
    const file = files.get(id);
    if (!file) return fail(404, "notFound");
    if (req.method === "DELETE") {
      files.delete(id);
      return reply(204);
    }
    if (!media)
      return json(200, {
        id,
        name: file.name,
        size: String(file.data.length + settings.sizeDelta),
        trashed: false,
      });
    return serve(req, reply, file.data, { "content-type": file.mime });
  }

  function serve(req: IncomingMessage, reply: Reply, data: Buffer, headers: OutgoingHttpHeaders) {
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    if (!range) return reply(200, data, { ...headers, "content-length": data.length });
    const from = Number(range[1]);
    const to = Math.min(range[2] ? Number(range[2]) : data.length - 1, data.length - 1);
    const part = data.subarray(from, to + 1);
    return reply(206, part, {
      ...headers,
      "content-length": part.length,
      "content-range": `bytes ${from}-${to}/${data.length}`,
    });
  }

  // ---------- Backblaze, native API (set-up only) ----------

  async function native(r: Request) {
    const { req, res, path, body } = r;
    const name =
      path.split("/").pop()?.replace(/^b2_/, "").replace("authorize_account", "authorize") ?? "";
    const reply: Reply = (status, data) =>
      void res.writeHead(status, { "content-type": "application/json" }).end(data);
    const json = (status: number, value: unknown) => reply(status, JSON.stringify(value));
    const error = (code: string) => JSON.stringify({ code });
    const outcome = await faulted(r, `b2.${name}`, reply, error);
    if (outcome !== false) return void (outcome === true || res.destroy());

    const { master, accountId } = STAND_IN.b2;
    if (name === "authorize") {
      const basic = `Basic ${Buffer.from(`${master.keyId}:${master.key}`).toString("base64")}`;
      if (req.headers.authorization !== basic) return json(401, { code: "unauthorized" });
      nativeToken = `finto-native-${randomBytes(8).toString("hex")}`;
      return json(200, {
        accountId,
        authorizationToken: nativeToken,
        apiInfo: {
          storageApi: {
            apiUrl: "https://api003.backblazeb2.com",
            s3ApiUrl: `https://s3.${settings.region}.backblazeb2.com`,
          },
        },
      });
    }
    if (!nativeToken || req.headers.authorization !== nativeToken)
      return json(401, { code: "bad_auth_token" });
    const payload = JSON.parse(body.toString()) as Record<string, unknown>;
    const shape = (b: Bucket) => ({ bucketId: b.id, bucketName: b.name, bucketType: b.type });
    if (name === "list_buckets") return json(200, { buckets: [...buckets.values()].map(shape) });
    if (name === "create_bucket" || name === "update_bucket") {
      const bucket: Bucket | undefined =
        name === "create_bucket"
          ? {
              id: randomUUID(),
              name: String(payload.bucketName),
              type: "",
              cors: [],
              lifecycle: [],
              objects: new Map(),
            }
          : [...buckets.values()].find((b) => b.id === payload.bucketId);
      if (!bucket) return json(400, { code: "bad_bucket_id" });
      if (name === "create_bucket" && buckets.has(bucket.name))
        return json(400, { code: "duplicate_bucket_name" });
      bucket.type = String(payload.bucketType);
      bucket.cors = payload.corsRules as Bucket["cors"];
      bucket.lifecycle = payload.lifecycleRules as unknown[];
      buckets.set(bucket.name, bucket);
      return json(200, shape(bucket));
    }
    if (name === "create_key") {
      const keyId = `finto-key-${randomBytes(6).toString("hex")}`;
      const key = `finto-secret-${randomBytes(12).toString("hex")}`;
      const bucketId = (payload.bucketIds as string[] | undefined)?.[0] ?? "";
      keys.set(keyId, { key, bucketId, capabilities: payload.capabilities as string[] });
      return json(200, { applicationKeyId: keyId, applicationKey: key });
    }
    return json(400, { code: "bad_request" });
  }

  // ---------- S3: Backblaze and Cloudflare R2 ----------

  /** The key that signed the request, when the signature is right and not expired. */
  function signer(r: Request): { bucketId: string } | null {
    const query = Object.fromEntries(r.url.searchParams);
    const auth = String(r.req.headers.authorization ?? "");
    const presigned = query["X-Amz-Signature"];
    const given = presigned ?? auth.match(/Signature=([0-9a-f]+)/)?.[1];
    delete query["X-Amz-Signature"];
    const credential = presigned
      ? query["X-Amz-Credential"]
      : auth.match(/Credential=([^,]+)/)?.[1];
    const [keyId = "", , region = ""] = (credential ?? "").split("/");
    const found = keys.get(keyId);
    const names = (
      presigned ? query["X-Amz-SignedHeaders"] : auth.match(/SignedHeaders=([^,]+)/)?.[1]
    )?.split(";");
    const expectedRegion = isR2(r.host) ? "auto" : settings.region;
    if (!given || !found || !names || region !== expectedRegion) return null;
    const date = presigned ? (query["X-Amz-Date"] ?? "") : String(r.req.headers["x-amz-date"]);
    if (presigned) {
      const made = Date.parse(
        date.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z"),
      );
      if (!(Date.now() <= made + Number(query["X-Amz-Expires"]) * 1000)) return null;
    }
    const headers: Record<string, string> = {};
    for (const n of names) headers[n] = n === "host" ? r.host : String(r.req.headers[n] ?? "");
    const payloadHash = presigned
      ? "UNSIGNED-PAYLOAD"
      : String(r.req.headers["x-amz-content-sha256"]);
    if (!presigned && payloadHash !== createHash("sha256").update(r.body).digest("hex"))
      return null;
    const matches = (signed: Record<string, string>) =>
      signature({
        method: r.req.method ?? "",
        path: r.path,
        query,
        headers: signed,
        payloadHash,
        secret: found.key,
        region,
        date,
      }).signature === given;
    if (matches(headers)) return found;
    if (!isR2(r.host) || !settings.r2IgnoresLength || !("content-length" in headers)) return null;
    // The signed length is not in the address: the few a wrong part may stand in for are tried.
    const near = Array.from({ length: 33 }, (_, i) => r.body.length - 16 + i);
    const signed = [PART_MIN, ...near].some((n) =>
      matches({ ...headers, "content-length": String(n) }),
    );
    return signed ? found : null;
  }

  async function s3(r: Request) {
    const { req, res, url, body } = r;
    const [, bucketName = "", ...rest] = r.path.split("/");
    const key = decodeURIComponent(rest.join("/"));
    const q = url.searchParams;
    const r2 = isR2(r.host);
    const service = r2 ? "r2" : "b2";
    const found = buckets.get(bucketName);
    const bucket = found && (found.type === "r2") === r2 ? found : undefined;
    const origin = req.headers.origin;
    const method =
      req.method === "OPTIONS" ? req.headers["access-control-request-method"] : req.method;
    // R2 answers an expired address without CORS headers.
    const expired =
      r2 &&
      q.has("X-Amz-Date") &&
      Date.parse(
        q
          .get("X-Amz-Date")!
          .replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z"),
      ) +
        Number(q.get("X-Amz-Expires")) * 1000 <
        Date.now();
    const allowed =
      !!origin &&
      !expired &&
      (r2
        ? settings.cors.r2 && settings.r2Methods.includes(method ?? "")
        : settings.cors.b2 && !!bucket?.cors.some((c) => c.allowedOrigins.includes(origin)));
    const cors: OutgoingHttpHeaders = allowed
      ? {
          "access-control-allow-origin": origin,
          "access-control-expose-headers": "etag",
          vary: "origin",
        }
      : {};
    const reply: Reply = (status, data, headers = {}) =>
      void res.writeHead(status, { ...cors, ...headers }).end(data);
    const s3Error = (code: string) => `<Error><Code>${code}</Code></Error>`;
    const fail = (status: number, code: string) => reply(status, s3Error(code));

    if (req.method === "OPTIONS") {
      if (!allowed) return reply(403);
      return reply(200, undefined, {
        "access-control-allow-methods": r2 ? settings.r2Methods.join(",") : "PUT,GET,HEAD",
        "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "",
      });
    }

    const op = q.has("uploads")
      ? "multipart"
      : q.has("uploadId")
        ? ({ PUT: "part", GET: "list_parts", DELETE: "abort", POST: "complete" }[
            req.method ?? ""
          ] ?? "part")
        : q.has("versions")
          ? "versions"
          : q.has("list-type")
            ? "list"
            : ({ PUT: "put", GET: "get", HEAD: "head", DELETE: "delete" }[req.method ?? ""] ??
              "get");
    const outcome = await faulted(r, `${service}.${op}`, reply, s3Error);
    if (outcome !== false) return void (outcome === true || res.destroy());
    if (!r.complete) return void res.destroy();
    if (!r2 && !bucket) return fail(404, "NoSuchBucket");
    const identity = signer(r);
    if (!identity) return fail(403, "SignatureDoesNotMatch");
    // R2's key is for one bucket: any other, existing or not, is refused.
    if (!bucket || identity.bucketId !== bucket.id) return fail(403, "AccessDenied");
    if (r2 && op === "versions") return fail(501, "NotImplemented");

    const versions = bucket.objects.get(key) ?? [];
    const add = (data: Buffer, mime: string) => {
      const entry = { id: randomUUID(), data, mime };
      bucket.objects.set(key, [...versions, entry]);
      return entry;
    };

    if (op === "multipart") {
      const id = randomUUID();
      uploads.set(id, {
        bucket: bucketName,
        key,
        mime: String(req.headers["content-type"] ?? ""),
        parts: new Map(),
      });
      return reply(
        200,
        `<InitiateMultipartUploadResult><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`,
      );
    }
    if (q.has("uploadId")) {
      const id = q.get("uploadId") ?? "";
      const upload = uploads.get(id);
      if (!upload || upload.key !== key) return fail(404, "NoSuchUpload");
      if (op === "part") {
        upload.parts.set(Number(q.get("partNumber")), body);
        return reply(200, undefined, { etag: `"${md5(body)}"` });
      }
      const sorted = [...upload.parts].sort((a, b) => a[0] - b[0]);
      if (op === "list_parts") {
        const parts = sorted.map(
          ([n, d]) =>
            `<Part><PartNumber>${n}</PartNumber><ETag>&quot;${md5(d)}&quot;</ETag><Size>${d.length}</Size></Part>`,
        );
        return reply(
          200,
          `<ListPartsResult><IsTruncated>false</IsTruncated>${parts.join("")}</ListPartsResult>`,
        );
      }
      if (op === "abort") {
        uploads.delete(id);
        return reply(204);
      }
      const wanted = [...body.toString().matchAll(/<PartNumber>(\d+)<\/PartNumber>/g)].map((m) =>
        Number(m[1]),
      );
      if (
        wanted.some(
          (n, i) =>
            !upload.parts.has(n) ||
            (i < wanted.length - 1 && upload.parts.get(n)!.length < PART_MIN),
        )
      ) {
        return fail(400, "EntityTooSmall");
      }
      add(Buffer.concat(wanted.map((n) => upload.parts.get(n)!)), upload.mime);
      uploads.delete(id);
      return reply(200, "<CompleteMultipartUploadResult/>");
    }
    if (op === "versions") {
      const prefix = q.get("prefix") ?? "";
      const found = [...bucket.objects]
        .filter(([k]) => k.startsWith(prefix))
        .flatMap(([k, list]) =>
          list.map(
            (v) =>
              `<Version><Key>${esc(k)}</Key><VersionId>${v.id}</VersionId><Size>${v.data.length}</Size></Version>`,
          ),
        );
      return reply(
        200,
        `<ListVersionsResult><IsTruncated>false</IsTruncated>${found.join("")}</ListVersionsResult>`,
      );
    }
    if (op === "list") {
      const all = [...bucket.objects].sort((a, b) => (a[0] < b[0] ? -1 : 1));
      const from = q.get("continuation-token") ?? "";
      const left = all.filter(([k]) => k > from);
      const max = Math.min(Number(q.get("max-keys") ?? 1000), settings.r2PageSize);
      const page = left.slice(0, max);
      const more = left.length > page.length;
      const contents = page.map(
        ([k, list]) =>
          `<Contents><Key>${esc(k)}</Key><Size>${list.at(-1)!.data.length}</Size></Contents>`,
      );
      const next = more
        ? `<NextContinuationToken>${esc(page.at(-1)![0])}</NextContinuationToken>`
        : "";
      return reply(
        200,
        `<ListBucketResult><IsTruncated>${more}</IsTruncated>${next}${contents.join("")}</ListBucketResult>`,
      );
    }
    if (op === "put") {
      // No versions on R2: the same name is written over.
      if (r2) bucket.objects.delete(key);
      const entry = add(body, String(req.headers["content-type"] ?? ""));
      return reply(200, undefined, r2 ? {} : { "x-amz-version-id": entry.id });
    }
    if (op === "delete") {
      if (r2) {
        bucket.objects.delete(key);
        return reply(204);
      }
      const version = q.get("versionId");
      // Without a version the real service only hides the file: nothing frees up.
      if (!version) return reply(204);
      const left = versions.filter((v) => v.id !== version);
      if (left.length) bucket.objects.set(key, left);
      else bucket.objects.delete(key);
      return reply(204);
    }
    const latest = versions.at(-1);
    if (!latest) return fail(404, "NoSuchKey");
    const overrides = !r2 || settings.r2Overrides;
    const headers: OutgoingHttpHeaders = {
      "content-type": (overrides && q.get("response-content-type")) || latest.mime,
      ...(r2 ? {} : { "x-amz-version-id": latest.id }),
    };
    const disposition = overrides && q.get("response-content-disposition");
    if (disposition) headers["content-disposition"] = disposition;
    if (op === "head")
      return reply(200, undefined, {
        ...headers,
        "content-length": latest.data.length + settings.sizeDelta,
      });
    return serve(req, reply, latest.data, headers);
  }

  // ---------- Server and control ----------

  const objectsOf = (b: Bucket) =>
    [...b.objects].flatMap(([key, list]) =>
      list.map((v) => ({ key, version: v.id, bytes: v.data.length })),
    );

  function state() {
    return {
      drive: [...files].map(([id, f]) => ({
        id,
        name: f.name,
        bytes: f.data.length,
        folder: f.mime.endsWith(".folder"),
      })),
      sessions: sessions.size,
      buckets: [...buckets.values()]
        .filter((b) => b.type !== "r2")
        .map((b) => ({
          name: b.name,
          type: b.type,
          cors: b.cors,
          lifecycle: b.lifecycle,
          objects: objectsOf(b),
        })),
      r2: objectsOf(buckets.get(STAND_IN.r2.bucket)!),
      keys: [...keys.values()]
        .filter((k) => k.bucketId !== "r2")
        .map((k) => ({ bucketId: k.bucketId, capabilities: k.capabilities })),
      uploads: uploads.size,
      log: [...log],
    };
  }

  /** `cors` may name only the services it changes. */
  function set(patch: SettingsPatch) {
    settings = { ...settings, ...patch, cors: { ...settings.cors, ...patch.cors } };
  }

  function fail(fault: Fault) {
    faults.push({ ...fault });
  }

  async function control(req: IncomingMessage, res: ServerResponse, path: string, body: Buffer) {
    if (path === "/__state")
      return void res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(state()));
    if (path === "/__reset") reset();
    else if (path === "/__settings") set(JSON.parse(body.toString()) as SettingsPatch);
    else if (path === "/__fail") fail(JSON.parse(body.toString()) as Fault);
    else if (path !== "/__health") return void res.writeHead(404).end();
    res.writeHead(200).end("ok");
  }

  const server = createServer((req, res) => {
    void (async () => {
      const raw = req.url ?? "/";
      const { body, complete } = await readBody(req);
      const match = raw.match(/^\/__host\/([^/?]+)(\/[^?]*)?(\?.*)?$/);
      if (!match) return control(req, res, raw, body);
      const [, host = "", path = "/", search = ""] = match;
      const request: Request = {
        req,
        res,
        url: new URL(`https://${host}${path}${search}`),
        host,
        path,
        body,
        complete,
      };
      if (/^s3\./.test(host) || isR2(host)) return s3(request);
      if (host.endsWith(".backblazeb2.com")) return native(request);
      return google(request);
    })().catch(() => res.destroy());
  });
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, "127.0.0.1", resolve));
  const address = server.address();
  const origin = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;

  return {
    origin,
    /** `fetch` for the storage library: real addresses, answered here. */
    fetch: ((input: string | URL, init?: RequestInit) =>
      fetch(divert(String(input), origin), init)) as typeof fetch,
    set,
    fail,
    reset,
    state,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

export type StandIn = Awaited<ReturnType<typeof startStandIn>>;
