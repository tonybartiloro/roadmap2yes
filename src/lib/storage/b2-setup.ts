import "server-only";
import { randomBytes } from "node:crypto";
import { StorageError, type StorageWord } from "./errors";
import { json, object, send, string, type Json } from "./http";
import type { S3Config, S3Secret, StorageDeps } from "./types";

const AUTHORIZE = "https://api.backblazeb2.com/b2api/v4/b2_authorize_account";
export const B2_BUCKET_PREFIX = "r2y-foto-";
const KEY_NAME = "r2y-foto";
const CAPABILITIES = ["listBuckets", "listFiles", "readFiles", "writeFiles", "deleteFiles"];

const WORDS: Record<string, StorageWord> = {
  unauthorized: "PERMESSO",
  access_denied: "PERMESSO",
  bad_auth_token: "CHIAVE",
  expired_auth_token: "CHIAVE",
  cap_exceeded: "LIMITE",
  transaction_cap_exceeded: "LIMITE",
  storage_cap_exceeded: "PIENO",
};

function failure(status: number, body: Json, step: number): StorageError {
  const code = string(body.code);
  return new StorageError("b2", Object.hasOwn(WORDS, code) ? WORDS[code] : undefined, status, step);
}

function backblazeHost(url: string, pattern: RegExp, word: StorageWord): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new StorageError("b2", "RISPOSTA", undefined, 1);
  }
  if (parsed.protocol !== "https:" || !pattern.test(parsed.hostname)) {
    throw new StorageError("b2", word, undefined, 1);
  }
  return parsed;
}

/**
 * Uses the account's master key once: private bucket (the one of a previous connection is reused, with its
 * files), CORS for our address, rules for unfinished and deleted files, and a key for that bucket only. The
 * master key is not returned and must not be stored.
 */
export async function setUpB2(
  master: S3Secret,
  origin: string,
  deps: StorageDeps = {},
): Promise<{ config: S3Config; secret: S3Secret; account: string }> {
  const basic = Buffer.from(`${master.keyId.trim()}:${master.key.trim()}`).toString("base64");
  const authorized = await send("b2", deps, AUTHORIZE, {
    headers: { authorization: `Basic ${basic}` },
  });
  const auth = await json("b2", authorized);
  if (!authorized.ok) {
    throw new StorageError(
      "b2",
      authorized.status === 401 ? "CHIAVE" : undefined,
      authorized.status,
      1,
    );
  }
  const storage = object(object(auth.apiInfo).storageApi);
  const accountId = string(auth.accountId);
  const token = string(auth.authorizationToken);
  if (!accountId || !token) throw new StorageError("b2", "RISPOSTA", authorized.status, 1);
  const api = backblazeHost(string(storage.apiUrl), /\.backblazeb2\.com$/, "INDIRIZZO").origin;
  const s3 = backblazeHost(
    string(storage.s3ApiUrl),
    /^s3\.[a-z0-9-]+\.backblazeb2\.com$/,
    "INDIRIZZO",
  );
  const region = s3.hostname.split(".")[1] ?? "";
  if (!region.startsWith("eu-central-")) throw new StorageError("b2", "REGIONE", undefined, 1);

  async function call(name: string, payload: Json): Promise<Json> {
    const response = await send("b2", deps, `${api}/b2api/v4/${name}`, {
      method: "POST",
      headers: { authorization: token, "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await json("b2", response);
    if (!response.ok) throw failure(response.status, body, 3);
    return body;
  }

  const settings = {
    bucketType: "allPrivate",
    corsRules: [
      {
        corsRuleName: "r2y-foto",
        allowedOrigins: [origin],
        allowedOperations: ["s3_put", "s3_get", "s3_head"],
        allowedHeaders: ["*"],
        exposeHeaders: ["etag"],
        maxAgeSeconds: 3600,
      },
    ],
    lifecycleRules: [
      {
        fileNamePrefix: "",
        daysFromStartingToCancelingUnfinishedLargeFiles: 1,
        daysFromHidingToDeleting: 1,
        daysFromUploadingToHiding: null,
      },
    ],
  };

  const listed = await call("b2_list_buckets", { accountId });
  const buckets = Array.isArray(listed.buckets) ? listed.buckets.map(object) : [];
  let bucket = buckets
    .filter((b) => string(b.bucketName).startsWith(B2_BUCKET_PREFIX))
    .sort((a, b) => string(a.bucketName).localeCompare(string(b.bucketName)))[0];
  if (bucket) {
    await call("b2_update_bucket", { accountId, bucketId: bucket.bucketId, ...settings });
  } else {
    bucket = await call("b2_create_bucket", {
      accountId,
      bucketName: `${B2_BUCKET_PREFIX}${randomBytes(8).toString("hex")}`,
      ...settings,
    });
  }
  const name = string(bucket.bucketName);
  const bucketId = string(bucket.bucketId);
  if (!name || !bucketId) throw new StorageError("b2", "RISPOSTA", undefined, 3);

  const key = await call("b2_create_key", {
    accountId,
    capabilities: CAPABILITIES,
    keyName: KEY_NAME,
    bucketIds: [bucketId],
  });
  const keyId = string(key.applicationKeyId);
  const applicationKey = string(key.applicationKey);
  if (!keyId || !applicationKey) throw new StorageError("b2", "RISPOSTA", undefined, 3);

  return {
    config: { endpoint: s3.origin, region, bucket: name },
    secret: { keyId, key: applicationKey },
    account: `b2:${accountId}:${name}`,
  };
}
