import "server-only";
import { randomUUID } from "node:crypto";
import { StorageError, type StorageWord } from "./errors";
import { CALL_MS, DATA_MS, send, text } from "./http";
import { parseR2 } from "./r2-address";
import { amzDate, encodePath, presign, signRequest, type Query } from "./sigv4";
import type { S3Config, S3Secret, Send, Storage, StorageDeps, Upload, ViewOptions } from "./types";

/** S3's minimum part size, and ours. */
export const S3_PART_BYTES = 5 * 1024 * 1024;
/** Free space of the plan: the service has no call that tells it. */
export const B2_FREE_BYTES = 10_000_000_000;
export const R2_FREE_BYTES = 10_000_000_000;
const PARALLEL = 3;
const SEND_URL_SECONDS = 3600;

const tag = (xml: string, name: string) =>
  xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1];
const tags = (xml: string, name: string) =>
  [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, "g"))].map((m) => m[1] ?? "");
const unxml = (value: string) =>
  value
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
const xml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const WORDS: Record<string, StorageWord> = {
  InvalidAccessKeyId: "CHIAVE",
  SignatureDoesNotMatch: "CHIAVE",
  Unauthorized: "CHIAVE",
  AccessDenied: "PERMESSO",
  // Backblaze's daily caps and storage cap (feasibility: without a card). Names as in its API documentation.
  cap_exceeded: "LIMITE",
  transaction_cap_exceeded: "LIMITE",
  download_cap_exceeded: "LIMITE",
  storage_cap_exceeded: "PIENO",
  // `SlowDown` has no word on purpose: a momentary throttle is its 503, which passes by itself.
  NoSuchBucket: "NON-TROVATO",
  NoSuchKey: "NON-TROVATO",
  NoSuchUpload: "SESSIONE",
};

const partSizes = (bytes: number) =>
  Array.from({ length: Math.ceil(bytes / S3_PART_BYTES) }, (_, i) =>
    Math.min(S3_PART_BYTES, bytes - i * S3_PART_BYTES),
  );

type Part = { number: number; size: number; etag: string };

export function s3Failure(
  kind: "b2" | "r2",
  status: number,
  body: string,
  step?: number,
): StorageError {
  const code = tag(body, "Code") ?? "";
  return new StorageError(kind, Object.hasOwn(WORDS, code) ? WORDS[code] : undefined, status, step);
}

/**
 * Backblaze and Cloudflare R2. R2 keeps no versions: none is stored or sent, a delete by name is final, and what
 * it holds is the plain list.
 */

export function s3Storage(
  kind: "b2" | "r2",
  { config, secret }: { config: S3Config; secret: S3Secret },
  deps: StorageDeps = {},
): Storage {
  // Keys are only ever signed for Cloudflare's own EU hosts.
  if (kind === "r2") {
    const parsed = parseR2(config.endpoint, config.bucket);
    if (!parsed.ok || parsed.endpoint !== config.endpoint)
      throw new StorageError(kind, "INDIRIZZO");
  }
  const keepsVersions = kind === "b2";
  const versionOf = (response: Response) =>
    keepsVersions ? (response.headers.get("x-amz-version-id") ?? undefined) : undefined;
  const now = () => deps.now?.() ?? new Date();
  const credentials = { keyId: secret.keyId, secret: secret.key, region: config.region };
  const path = (key: string) => `/${config.bucket}${key ? `/${encodePath(key)}` : ""}`;

  const failure = (status: number, body: string) => s3Failure(kind, status, body);

  async function call(
    method: string,
    key: string,
    options: {
      query?: Query;
      headers?: Record<string, string>;
      body?: Uint8Array | string;
      timeout?: number;
    } = {},
  ): Promise<Response> {
    const signed = signRequest({
      ...credentials,
      method,
      origin: config.endpoint,
      path: path(key),
      query: options.query,
      headers: options.headers,
      body: options.body,
      date: amzDate(now()),
    });
    return send(kind, deps, signed.url, {
      method,
      headers: signed.headers,
      body: options.body,
      timeout: options.timeout ?? (options.body ? DATA_MS : CALL_MS),
    });
  }

  async function expectOk(response: Response): Promise<string> {
    const body = await text(kind, response);
    if (!response.ok) throw failure(response.status, body);
    return body;
  }

  /** Null: the upload no longer exists (completed or aborted). */
  async function listParts(upload: Upload): Promise<Part[] | null> {
    const response = await call("GET", upload.ref, { query: { uploadId: upload.uploadRef } });
    const body = await text(kind, response);
    if (response.status === 404 && tag(body, "Code") === "NoSuchUpload") return null;
    if (!response.ok) throw failure(response.status, body);
    return tags(body, "Part").map((p) => ({
      number: Number(tag(p, "PartNumber")),
      size: Number(tag(p, "Size")),
      etag: unxml(tag(p, "ETag") ?? ""),
    }));
  }

  /** The completed object, or null. */
  async function head(key: string): Promise<{ bytes: number; version?: string } | null> {
    const response = await call("HEAD", key);
    if (response.status === 404) return null;
    if (!response.ok) throw failure(response.status, "");
    return { bytes: Number(response.headers.get("content-length")), version: versionOf(response) };
  }

  async function abortUpload(upload: Upload): Promise<void> {
    const response = await call("DELETE", upload.ref, { query: { uploadId: upload.uploadRef } });
    const body = await text(kind, response);
    if (!response.ok && response.status !== 404) throw failure(response.status, body);
  }

  async function deleteKey(key: string, version?: string): Promise<"done" | "gone"> {
    const response = await call("DELETE", key, { query: version ? { versionId: version } : {} });
    const body = await text(kind, response);
    const code = tag(body, "Code");
    if (response.status === 404 || code === "NoSuchVersion") return "gone";
    if (!response.ok) throw failure(response.status, body);
    return "done";
  }

  /** Every version and delete marker under a prefix (the bucket keeps versions). */
  async function versions(
    prefix: string,
  ): Promise<{ key: string; version: string; size: number }[]> {
    const found: { key: string; version: string; size: number }[] = [];
    let marker: Query = {};
    for (let page = 0; page < 100; page++) {
      const response = await call("GET", "", {
        query: { versions: "", ...(prefix ? { prefix } : {}), ...marker },
      });
      const body = await expectOk(response);
      for (const entry of [...tags(body, "Version"), ...tags(body, "DeleteMarker")]) {
        found.push({
          key: unxml(tag(entry, "Key") ?? ""),
          version: unxml(tag(entry, "VersionId") ?? ""),
          size: Number(tag(entry, "Size") ?? 0),
        });
      }
      if (tag(body, "IsTruncated") !== "true") return found;
      marker = {
        "key-marker": unxml(tag(body, "NextKeyMarker") ?? ""),
        "version-id-marker": unxml(tag(body, "NextVersionIdMarker") ?? ""),
      };
    }
    throw new StorageError(kind, "RISPOSTA");
  }

  /** Bytes of every object (R2): the list comes in pages of at most 1,000. */
  async function listedBytes(): Promise<number> {
    let used = 0;
    let marker: Query = {};
    for (let page = 0; page < 100; page++) {
      const response = await call("GET", "", { query: { "list-type": 2, ...marker } });
      const body = await expectOk(response);
      for (const entry of tags(body, "Contents")) used += Number(tag(entry, "Size") ?? 0);
      if (tag(body, "IsTruncated") !== "true") return used;
      marker = { "continuation-token": unxml(tag(body, "NextContinuationToken") ?? "") };
    }
    throw new StorageError(kind, "RISPOSTA");
  }

  const signedRead = (ref: string, query: Query, expires: number) =>
    presign({
      ...credentials,
      method: "GET",
      origin: config.endpoint,
      path: path(ref),
      query,
      expires,
      date: amzDate(now()),
    });

  // A fresh folder for each file: two files with the same name never meet.
  const keyFor = (name: string) =>
    `foto/${randomUUID()}/${name.replace(/[/\\\p{Cc}]/gu, "_") || "file"}`;

  return {
    async open({ name, mime }) {
      const ref = keyFor(name);
      const response = await call("POST", ref, {
        query: { uploads: "" },
        headers: { "content-type": mime },
      });
      const uploadRef = unxml(tag(await expectOk(response), "UploadId") ?? "");
      if (!uploadRef) throw new StorageError(kind, "RISPOSTA", response.status);
      return { ref, uploadRef, way: "direct" };
    },

    async next(upload) {
      const parts = await listParts(upload);
      if (!parts) {
        const done = await head(upload.ref);
        if (!done) throw new StorageError(kind, "SESSIONE", 404);
        return { sends: [], parallel: PARALLEL, received: done.bytes };
      }
      const date = amzDate(now());
      const sends: Send[] = [];
      let received = 0;
      partSizes(upload.bytes).forEach((size, i) => {
        if (parts.some((p) => p.number === i + 1 && p.size === size)) {
          received += size;
          return;
        }
        const from = i * S3_PART_BYTES;
        sends.push({
          from,
          to: from + size,
          // The signature covers the exact length: a longer or shorter body is refused.
          url: presign({
            ...credentials,
            method: "PUT",
            origin: config.endpoint,
            path: path(upload.ref),
            query: { partNumber: i + 1, uploadId: upload.uploadRef },
            headers: { "content-length": String(size) },
            expires: SEND_URL_SECONDS,
            date,
          }),
          headers: {},
        });
      });
      return { sends, parallel: PARALLEL, received };
    },

    async append() {
      throw new StorageError(kind, "RISPOSTA");
    },

    async finish(upload) {
      const parts = await listParts(upload);
      if (parts) {
        const sizes = partSizes(upload.bytes);
        if (parts.some((p) => p.size !== sizes[p.number - 1])) {
          await abortUpload(upload);
          throw new StorageError(kind, "DIMENSIONE");
        }
        if (parts.length !== sizes.length) throw new StorageError(kind, "INCOMPLETO");
        const body = `<CompleteMultipartUpload>${[...parts]
          .sort((a, b) => a.number - b.number)
          .map(
            (p) => `<Part><PartNumber>${p.number}</PartNumber><ETag>${xml(p.etag)}</ETag></Part>`,
          )
          .join("")}</CompleteMultipartUpload>`;
        const response = await call("POST", upload.ref, {
          query: { uploadId: upload.uploadRef },
          body,
        });
        const answer = await expectOk(response);
        // CompleteMultipartUpload can answer 200 with an error inside.
        if (answer.includes("<Error>")) throw failure(response.status, answer);
      }
      const done = await head(upload.ref);
      if (!done) throw new StorageError(kind, "SESSIONE", 404);
      // R2 does not say it refuses a part of another length than the signed one: the whole is checked too.
      if (kind === "r2" && done.bytes !== upload.bytes) throw new StorageError(kind, "DIMENSIONE");
      return done;
    },

    abort: abortUpload,

    async put(name, mime, data) {
      const ref = keyFor(name);
      const response = await call("PUT", ref, { headers: { "content-type": mime }, body: data });
      await expectOk(response);
      return { ref, version: versionOf(response) };
    },

    async read(ref, range) {
      const response = await call("GET", ref, { headers: range ? { range } : {} });
      if (!response.ok) throw failure(response.status, await text(kind, response));
      return response;
    },

    async viewUrl(ref, options: ViewOptions = {}) {
      const query: Query = {};
      if (options.downloadName) {
        query["response-content-disposition"] =
          `attachment; filename*=UTF-8''${encodeURIComponent(options.downloadName).replace(/['()*]/g, "_")}`;
      }
      if (options.mime) query["response-content-type"] = options.mime;
      return signedRead(ref, query, options.expiresSeconds ?? 3600);
    },

    async directRead(ref) {
      return { url: signedRead(ref, {}, SEND_URL_SECONDS) };
    },

    async remove(ref, version) {
      if (!keepsVersions) return deleteKey(ref);
      if (version) return deleteKey(ref, version);
      // Deleting by name only hides the file: every version goes.
      let outcome: "done" | "gone" = "gone";
      for (const entry of await versions(ref)) {
        if (entry.key === ref && (await deleteKey(ref, entry.version)) === "done") outcome = "done";
      }
      return outcome;
    },

    async space() {
      if (!keepsVersions) return { limit: R2_FREE_BYTES, used: await listedBytes() };
      const used = (await versions("")).reduce((sum, entry) => sum + entry.size, 0);
      return { limit: B2_FREE_BYTES, used };
    },
  };
}
