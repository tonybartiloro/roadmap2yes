// AWS Signature V4 with node:crypto, for the S3-compatible services (Backblaze now, Cloudflare later).
// Pure and without `server-only`: the stand-in server of the tests checks signatures with it too.
import { createHash, createHmac } from "node:crypto";

const hmac = (key: string | Buffer, data: string) =>
  createHmac("sha256", key).update(data).digest();
export const sha256Hex = (data: string | Uint8Array) =>
  createHash("sha256").update(data).digest("hex");

export type Query = Record<string, string | number>;

const encode = (value: string) =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
export const encodePath = (path: string) => path.split("/").map(encode).join("/");
export const queryString = (query: Query) =>
  Object.entries(query)
    .map(([k, v]) => [encode(k), encode(String(v))] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");

export const amzDate = (now: Date) => now.toISOString().replace(/[:-]|\.\d{3}/g, "");

export type Signable = {
  method: string;
  path: string;
  query: Query;
  headers: Record<string, string>;
  payloadHash: string;
  secret: string;
  region: string;
  /** `amzDate` form. */
  date: string;
};

export function signature(input: Signable) {
  const lower = new Map(Object.entries(input.headers).map(([k, v]) => [k.toLowerCase(), v.trim()]));
  const names = [...lower.keys()].sort();
  const canonical = [
    input.method,
    input.path,
    queryString(input.query),
    names.map((n) => `${n}:${lower.get(n)}\n`).join(""),
    names.join(";"),
    input.payloadHash,
  ].join("\n");
  const day = input.date.slice(0, 8);
  const scope = `${day}/${input.region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", input.date, scope, sha256Hex(canonical)].join("\n");
  const key = hmac(
    hmac(hmac(hmac(`AWS4${input.secret}`, day), input.region), "s3"),
    "aws4_request",
  );
  return { signature: hmac(key, toSign).toString("hex"), signedHeaders: names.join(";"), scope };
}

export type Credentials = { keyId: string; secret: string; region: string };

/** Signed URL. `headers` are headers the client must send with exactly these values (e.g. content-length). */
export function presign(
  input: Credentials & {
    method: string;
    origin: string;
    path: string;
    query?: Query;
    headers?: Record<string, string>;
    expires: number;
    date: string;
  },
): string {
  const headers = { host: new URL(input.origin).host, ...input.headers };
  const query: Query = {
    ...input.query,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${input.keyId}/${input.date.slice(0, 8)}/${input.region}/s3/aws4_request`,
    "X-Amz-Date": input.date,
    "X-Amz-Expires": input.expires,
    "X-Amz-SignedHeaders": Object.keys(headers)
      .map((h) => h.toLowerCase())
      .sort()
      .join(";"),
  };
  const signed = signature({ ...input, query, headers, payloadHash: "UNSIGNED-PAYLOAD" });
  return `${input.origin}${input.path}?${queryString(query)}&X-Amz-Signature=${signed.signature}`;
}

/** URL and headers (Authorization) of a request made by the server itself. */
export function signRequest(
  input: Credentials & {
    method: string;
    origin: string;
    path: string;
    query?: Query;
    headers?: Record<string, string>;
    body?: Uint8Array | string;
    date: string;
  },
): { url: string; headers: Record<string, string> } {
  const query = input.query ?? {};
  const payloadHash = sha256Hex(input.body ?? "");
  const host = new URL(input.origin).host;
  const headers = {
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": input.date,
    ...input.headers,
  };
  const signed = signature({ ...input, query, headers: { host, ...headers }, payloadHash });
  const qs = queryString(query);
  return {
    url: `${input.origin}${input.path}${qs ? `?${qs}` : ""}`,
    headers: {
      ...headers,
      authorization: `AWS4-HMAC-SHA256 Credential=${input.keyId}/${signed.scope}, SignedHeaders=${signed.signedHeaders}, Signature=${signed.signature}`,
    },
  };
}
