import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  divert,
  STAND_IN,
  startStandIn,
  type StandIn,
} from "../../../tests/support/storage-stand-in/server";
import { setUpB2 } from "./b2-setup";
import { errorCode, serviceFailed, StorageError } from "./errors";
import { B2_FREE_BYTES, S3_PART_BYTES, s3Storage } from "./s3";
import type { Plan, Upload } from "./types";

const SITE = "https://sito.example.test";
const master = STAND_IN.b2.master;
const BYTES = S3_PART_BYTES + 64 * 1024;

let standIn: StandIn;
beforeAll(async () => {
  standIn = await startStandIn();
});
afterAll(() => standIn.close());
beforeEach(() => standIn.reset());

const deps = () => ({ fetch: standIn.fetch });

async function connected() {
  const setup = await setUpB2(master, SITE, deps());
  return { setup, storage: s3Storage("b2", setup, deps()) };
}

function browserPut(send: Plan["sends"][number], data: Uint8Array) {
  return fetch(divert(send.url, standIn.origin), {
    method: "PUT",
    headers: { ...send.headers, origin: SITE },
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

async function failure(promise: Promise<unknown>): Promise<StorageError> {
  try {
    await promise;
  } catch (error) {
    return error as StorageError;
  }
  throw new Error("expected a failure");
}

describe("connecting Backblaze", () => {
  it("private EU bucket, CORS for our address, clean-up rule, a key for that bucket only", async () => {
    const { setup } = await connected();
    const [bucket] = standIn.state().buckets;
    expect(bucket).toMatchObject({
      type: "allPrivate",
      cors: [{ allowedOrigins: [SITE], exposeHeaders: ["etag"] }],
    });
    expect(bucket!.name).toMatch(/^r2y-foto-[0-9a-f]{16}$/);
    expect(bucket!.lifecycle).toMatchObject([
      { daysFromStartingToCancelingUnfinishedLargeFiles: 1 },
    ]);
    expect(standIn.state().keys[0]!.capabilities).not.toContain("writeBuckets");
    expect(setup.config).toEqual({
      endpoint: "https://s3.eu-central-003.backblazeb2.com",
      region: "eu-central-003",
      bucket: bucket!.name,
    });
    expect(setup.account).toBe(`b2:finto-account:${bucket!.name}`);
    expect(JSON.stringify(setup)).not.toContain(master.key);
  });

  it("connecting again finds the same bucket and its files", async () => {
    const first = await connected();
    const { ref } = await first.storage.put("a.jpg", "image/jpeg", randomBytes(10));
    const second = await connected();
    expect(second.setup.account).toBe(first.setup.account);
    expect(standIn.state().buckets).toHaveLength(1);
    expect((await second.storage.read(ref)).status).toBe(200);
  });

  it("wrong key, region outside Europe, refusals", async () => {
    const wrong = await failure(setUpB2({ ...master, key: "sbagliata" }, SITE, deps()));
    expect(errorCode("b2", 9, wrong)).toBe("B1-CHIAVE");
    standIn.fail({ at: "b2.authorize", status: 503, reason: "service_unavailable", times: 1 });
    expect(errorCode("b2", 1, await failure(setUpB2(master, SITE, deps())))).toBe("B1-503");
    standIn.set({ region: "us-west-004" });
    expect(errorCode("b2", 1, await failure(setUpB2(master, SITE, deps())))).toBe("B1-REGIONE");
    standIn.set({ region: "eu-central-003" });
    standIn.fail({ at: "b2.create_bucket", status: 401, reason: "unauthorized", times: 1 });
    const refused = await failure(setUpB2(master, SITE, deps()));
    expect(errorCode("b2", 1, refused)).toBe("B3-PERMESSO");
    const text = `${refused.message} ${refused.stack} ${JSON.stringify(refused)}`;
    expect(text).not.toContain(master.key);
  });
});

describe("sending to Backblaze", () => {
  it("two parts, interrupted, resumed, completed, read back, deleted with every version", async () => {
    const { storage, data, upload } = await started();
    const plan = await storage.next(upload);
    expect(plan.received).toBe(0);
    expect(plan.sends.map((s) => [s.from, s.to, s.headers])).toEqual([
      [0, S3_PART_BYTES, {}],
      [S3_PART_BYTES, BYTES, {}],
    ]);
    const first = await browserPut(plan.sends[0]!, data);
    expect(first.status).toBe(200);
    expect(first.headers.get("access-control-allow-origin")).toBe(SITE);
    standIn.fail({ at: "b2.part", die: true, times: 1 });
    await expect(browserPut(plan.sends[1]!, data)).rejects.toThrow();

    const resumed = await storage.next(upload);
    expect(resumed.received).toBe(S3_PART_BYTES);
    expect(resumed.sends.map((s) => s.from)).toEqual([S3_PART_BYTES]);
    expect((await failure(storage.finish(upload))).word).toBe("INCOMPLETO");
    await browserPut(resumed.sends[0]!, data);
    const done = await storage.finish(upload);
    expect(done).toEqual({ bytes: BYTES, version: expect.any(String) });
    expect(await storage.finish(upload)).toEqual(done);
    expect(await storage.next(upload)).toMatchObject({ received: BYTES, sends: [] });

    expect(Buffer.from(await (await storage.read(upload.ref)).arrayBuffer()).equals(data)).toBe(
      true,
    );
    const range = await storage.read(upload.ref, "bytes=0-4095");
    expect(range.status).toBe(206);
    expect((await range.arrayBuffer()).byteLength).toBe(4096);

    const url = await storage.viewUrl(upload.ref, { downloadName: "Anna 1.mov" });
    const seen = await fetch(divert(url!, standIn.origin));
    expect(seen.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''Anna%201.mov",
    );
    expect((await seen.arrayBuffer()).byteLength).toBe(BYTES);
    expect(url).toContain("X-Amz-Expires=3600");

    expect((await storage.space()).used).toBe(BYTES);
    expect(await storage.remove(upload.ref, done.version)).toBe("done");
    expect(await storage.remove(upload.ref)).toBe("gone");
    expect(await storage.space()).toEqual({ limit: B2_FREE_BYTES, used: 0 });
  });

  it("remove without a version deletes every version, not only hides", async () => {
    const { storage } = await connected();
    const { ref } = await storage.put("a.jpg", "image/jpeg", randomBytes(10));
    expect(await storage.remove(ref)).toBe("done");
    expect(standIn.state().buckets[0]!.objects).toEqual([]);
  });

  it("a part longer than signed is refused; a wrong size found at the end aborts", async () => {
    const { storage, data, upload } = await started();
    const plan = await storage.next(upload);
    const longer = { ...plan.sends[1]!, to: BYTES + 10 };
    expect((await browserPut(longer, Buffer.concat([data, randomBytes(10)]))).status).toBe(403);
    for (const send of plan.sends) await browserPut(send, data);
    // As if the signature had not fixed the length: declared less than what was sent.
    expect((await failure(storage.finish({ ...upload, bytes: BYTES - 1 }))).word).toBe(
      "DIMENSIONE",
    );
    expect(standIn.state()).toMatchObject({ uploads: 0 });
    expect((await failure(storage.next(upload))).word).toBe("SESSIONE");
  });

  it("abort, twice", async () => {
    const { storage, upload } = await started();
    await storage.abort(upload);
    await storage.abort(upload);
    expect(standIn.state().uploads).toBe(0);
  });

  it("CORS off: the browser is refused", async () => {
    const { storage, upload } = await started();
    standIn.set({ cors: { drive: true, b2: false } });
    const [send] = (await storage.next(upload)).sends;
    const preflight = await fetch(divert(send!.url, standIn.origin), {
      method: "OPTIONS",
      headers: { origin: SITE },
    });
    expect(preflight.status).toBe(403);
  });

  it.each([
    [403, "cap_exceeded", "B5-LIMITE", true],
    [403, "AccessDenied", "B5-PERMESSO", true],
    [403, "InvalidAccessKeyId", "B5-CHIAVE", true],
    [403, "storage_cap_exceeded", "B5-PIENO", true],
    [401, "Boh", "B5-401", true],
    [500, "InternalError", "B5-500", false],
    [503, "SlowDown", "B5-503", false],
  ])("%i %s is %s", async (status, reason, code, down) => {
    const { storage } = await connected();
    standIn.fail({ at: "b2.multipart", status, reason });
    const error = await failure(
      storage.open({ name: "a", mime: "image/jpeg", bytes: 10, origin: SITE }),
    );
    expect(errorCode("b2", 5, error)).toBe(code);
    expect(serviceFailed(error)).toBe(down);
  });

  it("no answer is RETE, and no error carries the key, the upload or an address", async () => {
    const { storage, setup, upload } = await started();
    standIn.fail({ at: "b2.list_parts", die: true, times: 1 });
    const cut = await failure(storage.next(upload));
    standIn.fail({ at: "b2.list_parts", status: 403, reason: "SignatureDoesNotMatch", times: 1 });
    const refused = await failure(storage.next(upload));
    expect([cut.word, refused.word]).toEqual(["RETE", "CHIAVE"]);
    for (const error of [cut, refused]) {
      const all = `${error.message} ${error.stack} ${JSON.stringify(error)} ${String(error.cause ?? "")}`;
      for (const secret of [
        setup.secret.key,
        setup.secret.keyId,
        upload.uploadRef,
        "backblazeb2",
        "Anna",
      ]) {
        expect(all).not.toContain(secret);
      }
    }
  });
});
