import "server-only";
import { StorageError } from "./errors";
import { send, text } from "./http";
import { parseR2 } from "./r2-address";
import { s3Failure } from "./s3";
import { amzDate, signRequest } from "./sigv4";
import type { S3Config, S3Secret, StorageDeps } from "./types";

/**
 * What the couple pasted, proved with one small listing. Cloudflare's bucket and key are made by them: nothing is
 * created or changed here. Failures carry step 1 of the check.
 */
export async function connectR2(
  input: { address: string; bucket: string; keyId: string; key: string },
  deps: StorageDeps = {},
): Promise<{ config: S3Config; secret: S3Secret; account: string }> {
  const parsed = parseR2(input.address, input.bucket);
  if (!parsed.ok) throw new StorageError("r2", parsed.word, undefined, 1);
  const keyId = input.keyId.trim();
  const key = input.key.trim();
  // They travel in a header: anything else is a paste gone wrong.
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(keyId) || !/^[\x21-\x7e]{8,256}$/.test(key)) {
    throw new StorageError("r2", "CHIAVE", undefined, 1);
  }
  const config = { endpoint: parsed.endpoint, region: "auto", bucket: parsed.bucket };
  const signed = signRequest({
    keyId,
    secret: key,
    region: config.region,
    method: "GET",
    origin: config.endpoint,
    path: `/${config.bucket}`,
    query: { "list-type": 2, "max-keys": 1 },
    date: amzDate(deps.now?.() ?? new Date()),
  });
  const response = await send("r2", deps, signed.url, { headers: signed.headers });
  const body = await text("r2", response);
  if (!response.ok) throw s3Failure("r2", response.status, body, 1);
  return {
    config,
    secret: { keyId, key },
    account: `r2:${parsed.accountId}:${config.bucket}`,
  };
}
