import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  divert,
  STAND_IN,
  startStandIn,
  type StandIn,
} from "../../../tests/support/storage-stand-in/server";
import { errorCode, StorageError } from "./errors";
import { parseR2 } from "./r2-address";
import { connectR2 } from "./r2-setup";
import { R2_FREE_BYTES, S3_PART_BYTES, s3Storage } from "./s3";
import { amzDate, presign } from "./sigv4";
import type { Plan, Upload } from "./types";

const SITE = "https://sito.example.test";
const R2 = STAND_IN.r2;
const BYTES = S3_PART_BYTES + 64 * 1024;
const PASTED = { address: R2.address, bucket: R2.bucket, keyId: R2.keyId, key: R2.key };

let standIn: StandIn;
beforeAll(async () => {
  standIn = await startStandIn();
});
afterAll(() => standIn.close());
beforeEach(() => standIn.reset());

const calls: string[] = [];
const deps = () => ({
  fetch: ((url: string, init?: RequestInit) => {
    calls.push(url);
    return standIn.fetch(url, init);
  }) as typeof fetch,
});
const browser = (url: string, init: RequestInit = {}) =>
  fetch(divert(url, standIn.origin), {
    ...init,
    headers: { origin: SITE, ...(init.headers as Record<string, string> | undefined) },
  });

async function connected() {
  const setup = await connectR2(PASTED, deps());
  return { setup, storage: s3Storage("r2", setup, deps()) };
}

function browserPut(send: Plan["sends"][number], data: Uint8Array) {
  return browser(send.url, {
    method: "PUT",
    body: new Uint8Array(data.subarray(send.from, send.to)),
  });
}

async function started(bytes = BYTES) {
  const { storage, setup } = await connected();
  const data = randomBytes(bytes);
  const opened = await storage.open({
    name: "Anna 1.mov",
    mime: "video/quicktime",
    bytes,
    origin: SITE,
  });
  const upload: Upload = { ...opened, bytes };
  return { storage, setup, data, upload };
}

async function sent(bytes = BYTES) {
  const all = await started(bytes);
  for (const send of (await all.storage.next(all.upload)).sends) await browserPut(send, all.data);
  return all;
}

async function failure(promise: Promise<unknown>): Promise<StorageError> {
  try {
    await promise;
  } catch (error) {
    return error as StorageError;
  }
  throw new Error("expected a failure");
}

describe("the address of Cloudflare", () => {
  it("takes the EU address, the bucket typed or pasted after it", () => {
    const expected = {
      ok: true,
      endpoint: R2.address,
      accountId: R2.accountId,
      bucket: R2.bucket,
    };
    expect(parseR2(R2.address, R2.bucket)).toEqual(expected);
    expect(parseR2(` ${R2.address}/ `, ` ${R2.bucket} `)).toEqual(expected);
    expect(parseR2(`${R2.address}/${R2.bucket}`)).toEqual(expected);
    expect(parseR2(`${R2.address}/${R2.bucket}/`, R2.bucket)).toEqual(expected);
  });

  const host = `${R2.accountId}.eu.r2.cloudflarestorage.com`;
  it.each([
    "https://example.com",
    `http://${host}`,
    host,
    `https://${R2.accountId}.eu.r2.cloudflarestorage.com.example.com`,
    `https://${host}@example.com`,
    `https://example.com/${host}`,
    `https://${host}:8443`,
    `https://${host}/${R2.bucket}/altro`,
    `https://${host}/${R2.bucket}?x=1`,
    `https://${host}/Finto`,
    `https://${host.toUpperCase()}`,
    `https://${R2.accountId.slice(1)}.eu.r2.cloudflarestorage.com`,
  ])("refuses %s", (address) => {
    expect(parseR2(address, R2.bucket)).toEqual({ ok: false, word: "INDIRIZZO" });
  });

  it("says when the bucket is not under the EU jurisdiction (R1-REGIONE)", async () => {
    for (const address of [
      `https://${R2.accountId}.r2.cloudflarestorage.com`,
      `https://${R2.accountId}.fedramp.r2.cloudflarestorage.com/${R2.bucket}`,
    ]) {
      calls.length = 0;
      const error = await failure(connectR2({ ...PASTED, address }, deps()));
      expect(errorCode("r2", 1, error)).toBe("R1-REGIONE");
      expect(calls).toEqual([]);
    }
  });

  it.each(["", "ab", "Foto", "-foto", "foto-", "a/b", "a".repeat(64)])(
    "refuses the bucket name %j",
    (bucket) => {
      expect(parseR2(R2.address, bucket)).toEqual({ ok: false, word: "INDIRIZZO" });
    },
  );

  it("refuses two different bucket names", () => {
    expect(parseR2(`${R2.address}/altro`, R2.bucket).ok).toBe(false);
  });

  it("the connector calls no other host, whatever is stored", () => {
    const secret = { keyId: R2.keyId, key: R2.key };
    for (const endpoint of ["https://example.com", `${R2.address}/${R2.bucket}`]) {
      expect(() =>
        s3Storage("r2", { config: { endpoint, region: "auto", bucket: R2.bucket }, secret }),
      ).toThrow(StorageError);
    }
  });
});

describe("connecting Cloudflare", () => {
  it("one small listing, then what to keep", async () => {
    const { setup } = await connected();
    expect(setup).toEqual({
      config: { endpoint: R2.address, region: "auto", bucket: R2.bucket },
      secret: { keyId: R2.keyId, key: R2.key },
      account: `r2:${R2.accountId}:${R2.bucket}`,
    });
    expect(standIn.state().log).toEqual(["r2.list"]);
  });

  it.each([
    [{ key: "finto-sbagliato-000" }, "R1-CHIAVE"],
    [{ keyId: "0".repeat(32) }, "R1-CHIAVE"],
    [{ keyId: "con spazi e /" }, "R1-CHIAVE"],
    [{ key: "" }, "R1-CHIAVE"],
    [{ bucket: "un-altro" }, "R1-PERMESSO"],
  ])("refuses %j with %s, without keys in the error", async (patch, code) => {
    const error = await failure(connectR2({ ...PASTED, ...patch }, deps()));
    expect(errorCode("r2", 9, error)).toBe(code);
    expect(`${error.message} ${JSON.stringify(error)}`).not.toContain(R2.key);
  });
});

describe("files on Cloudflare", () => {
  it("parts from the browser, finished with no version", async () => {
    const { storage, upload } = await sent();
    const done = await storage.finish(upload);
    expect(done).toEqual({ bytes: BYTES, version: undefined });
    expect(await storage.finish(upload)).toEqual(done);
    expect(standIn.state().r2).toMatchObject([{ key: upload.ref, bytes: BYTES }]);
  });

  it("a part of another length than asked is stopped at the end, even if Cloudflare takes it", async () => {
    standIn.set({ r2IgnoresLength: true });
    const { storage, upload, data } = await started();
    const [first, last] = (await storage.next(upload)).sends;
    await browserPut(first!, data);
    const short = await browser(last!.url, {
      method: "PUT",
      body: new Uint8Array(data.subarray(last!.from, last!.to - 3)),
    });
    expect(short.status).toBe(200);
    expect((await failure(storage.finish(upload))).word).toBe("DIMENSIONE");
    expect(standIn.state().uploads).toBe(0);
  });

  it("checks the size of the whole too", async () => {
    const { storage, upload } = await sent();
    standIn.set({ sizeDelta: 1 });
    expect((await failure(storage.finish(upload))).word).toBe("DIMENSIONE");
  });

  it("deletes by name, once, without any version; a missing file is no failure", async () => {
    const { storage } = await connected();
    const stored = await storage.put("s.jpg", "image/jpeg", new Uint8Array([1, 2]));
    expect(stored.version).toBeUndefined();
    calls.length = 0;
    expect(await storage.remove(stored.ref, "una-vecchia")).toBe("done");
    expect(calls).toHaveLength(1);
    expect(calls[0]).not.toContain("version");
    expect(standIn.state().r2).toEqual([]);
    expect(await storage.remove(stored.ref)).toBe("done");
    expect((await failure(storage.read(stored.ref))).word).toBe("NON-TROVATO");
  });

  it("sums the list, page after page", async () => {
    const { storage } = await connected();
    for (const size of [1, 2, 3]) await storage.put("f", "image/jpeg", new Uint8Array(size));
    standIn.set({ r2PageSize: 2 });
    calls.length = 0;
    expect(await storage.space()).toEqual({ limit: R2_FREE_BYTES, used: 6 });
    expect(calls).toHaveLength(2);
    expect(calls.join()).not.toContain("versions");
  });

  it("gives the browser a signed address of one hour to read the original", async () => {
    const { storage, upload, data } = await sent();
    await storage.finish(upload);
    const { url, headers } = await storage.directRead(upload.ref);
    expect(headers).toBeUndefined();
    expect(new URL(url).searchParams.get("X-Amz-Expires")).toBe("3600");
    const seen = await browser(url);
    expect(seen.headers.get("access-control-allow-origin")).toBe(SITE);
    expect(Buffer.from(await seen.arrayBuffer())).toEqual(data);
  });

  it("an expired address answers 403 without CORS headers", async () => {
    const { storage } = await connected();
    const { ref } = await storage.put("f", "image/jpeg", new Uint8Array([1]));
    const url = presign({
      keyId: R2.keyId,
      secret: R2.key,
      region: "auto",
      method: "GET",
      origin: R2.address,
      path: `/${R2.bucket}/${ref}`,
      expires: 60,
      date: amzDate(new Date(Date.now() - 120_000)),
    });
    const seen = await browser(url);
    expect(seen.status).toBe(403);
    expect(seen.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("with a CORS text without GET the browser can send but not read", async () => {
    standIn.set({ r2Methods: ["PUT"] });
    const { storage, upload, data } = await started(1024);
    const [send] = (await storage.next(upload)).sends;
    expect((await browserPut(send!, data)).headers.get("access-control-allow-origin")).toBe(SITE);
    await storage.finish(upload);
    const seen = await browser((await storage.directRead(upload.ref)).url);
    expect(seen.headers.get("access-control-allow-origin")).toBeNull();
  });
});
