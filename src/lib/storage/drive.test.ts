import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  divert,
  STAND_IN,
  startStandIn,
  type StandIn,
} from "../../../tests/support/storage-stand-in/server";
import { DRIVE_CHUNK_BYTES, driveStorage, setUpDrive } from "./drive";
import { authorizeUrl, exchangeCode, forgetToken, newOauthState } from "./drive-auth";
import { errorCode, serviceFailed, StorageError } from "./errors";
import type { DriveSecret, Plan, Upload, Way } from "./types";

const SITE = "https://sito.example.test";
const { clientId, clientSecret, refreshToken } = STAND_IN.drive;
const SECRET: DriveSecret = { clientId, clientSecret, refreshToken };
const MB = 1024 * 1024;

let standIn: StandIn;
beforeAll(async () => {
  standIn = await startStandIn();
});
afterAll(() => standIn.close());
beforeEach(() => {
  standIn.reset();
  forgetToken(SECRET);
});

const deps = () => ({ fetch: standIn.fetch });

async function connected() {
  const { config } = await setUpDrive(SECRET, deps());
  return driveStorage({ config, secret: SECRET }, deps());
}

/** What the browser does with a direct send. */
function browserPut(send: Plan["sends"][number], data: Buffer) {
  return fetch(divert(send.url, standIn.origin), {
    method: "PUT",
    headers: { ...send.headers, origin: SITE },
    body: new Uint8Array(data.subarray(send.from, send.to)),
    redirect: "manual",
  });
}

async function started(way: Way, bytes: number) {
  const storage = await connected();
  const data = randomBytes(bytes);
  const opened = await storage.open({
    name: "Anna 1.jpg",
    mime: "image/jpeg",
    bytes,
    origin: SITE,
    way,
  });
  const upload: Upload = { ref: opened.ref, uploadRef: opened.uploadRef, bytes, way: opened.way };
  return { storage, data, upload };
}

async function failure(promise: Promise<unknown>): Promise<StorageError> {
  try {
    await promise;
  } catch (error) {
    return error as StorageError;
  }
  throw new Error("expected a failure");
}

describe("connecting Drive", () => {
  it("consent with state and PKCE, then the folder, found again the next time", async () => {
    const oauth = newOauthState();
    const url = new URL(authorizeUrl({ ...oauth, clientId, redirectUri: `${SITE}/ritorno` }));
    expect(url.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.file");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    const back = await fetch(divert(url.toString(), standIn.origin), { redirect: "manual" });
    const returned = new URL(back.headers.get("location") ?? "");
    expect(returned.searchParams.get("state")).toBe(oauth.state);
    const input = {
      clientId,
      clientSecret,
      redirectUri: `${SITE}/ritorno`,
      code: returned.searchParams.get("code")!,
    };

    const wrong = await failure(exchangeCode({ ...input, verifier: "un-altro" }, deps()));
    expect(errorCode("drive", 9, wrong)).toBe("D1-RICOLLEGA");
    const secret = await exchangeCode({ ...input, verifier: oauth.verifier }, deps());
    expect(secret).toEqual(SECRET);

    const first = await setUpDrive(secret, deps());
    const second = await setUpDrive(secret, deps());
    expect(second.config).toEqual(first.config);
    expect(first.account).toBe("drive:finto-permission:424242");
    expect(standIn.state().drive).toHaveLength(1);
  });

  it("permission not granted, wrong client code", async () => {
    standIn.set({ scopeGranted: false });
    const input = {
      clientId,
      clientSecret,
      redirectUri: SITE,
      code: STAND_IN.drive.code,
      verifier: "v",
    };
    expect(errorCode("drive", 1, await failure(exchangeCode(input, deps())))).toBe("D1-NEGATO");
    const bad = await failure(exchangeCode({ ...input, clientSecret: "sbagliato" }, deps()));
    expect(errorCode("drive", 1, bad)).toBe("D1-CHIAVE");
  });

  it.each([
    ["drive.about", 403, "accessNotConfigured", "D2-API-SPENTA"],
    ["drive.about", 403, "insufficientPermissions", "D2-PERMESSO"],
    ["drive.list", 403, "userRateLimitExceeded", "D3-LIMITE"],
    ["drive.folder", 403, "storageQuotaExceeded", "D3-PIENO"],
    ["drive.folder", 500, "backendError", "D3-500"],
    ["drive.token", 400, "invalid_grant", "D2-RICOLLEGA"],
  ])("%s %i %s is %s", async (at, status, reason, code) => {
    standIn.fail({ at, status, reason });
    const error = await failure(setUpDrive(SECRET, deps()));
    expect(errorCode("drive", 2, error)).toBe(code);
  });

  it("a refused access token is asked again once", async () => {
    standIn.fail({ at: "drive.about", status: 401, reason: "authError", times: 1 });
    await setUpDrive(SECRET, deps());
    expect(standIn.state().log.filter((op) => op === "drive.token")).toHaveLength(2);
    standIn.fail({ at: "drive.about", status: 401, reason: "authError" });
    expect(errorCode("drive", 2, await failure(setUpDrive(SECRET, deps())))).toBe("D2-RICOLLEGA");
  });
});

describe("sending to Drive", () => {
  const BYTES = DRIVE_CHUNK_BYTES.direct + 64 * 1024;

  it("direct: two pieces in order, asked in between, read back, deleted and gone", async () => {
    const { storage, data, upload } = await started("direct", BYTES);
    expect(upload.way).toBe("direct");
    const plan = await storage.next(upload);
    expect(plan).toMatchObject({ received: 0, parallel: 1 });
    expect(plan.sends.map((s) => [s.from, s.to])).toEqual([
      [0, DRIVE_CHUNK_BYTES.direct],
      [DRIVE_CHUNK_BYTES.direct, BYTES],
    ]);
    const first = await browserPut(plan.sends[0]!, data);
    expect(first.status).toBe(308);
    expect(first.headers.get("access-control-allow-origin")).toBe(SITE);
    expect((await storage.next(upload)).received).toBe(DRIVE_CHUNK_BYTES.direct);
    expect((await failure(storage.finish(upload))).word).toBe("INCOMPLETO");
    expect((await browserPut(plan.sends[1]!, data)).status).toBe(200);
    expect(await storage.next(upload)).toMatchObject({ received: BYTES, sends: [] });
    expect(await storage.finish(upload)).toEqual({ bytes: BYTES });
    expect(await storage.finish(upload)).toEqual({ bytes: BYTES });

    const back = await storage.read(upload.ref);
    expect(Buffer.from(await back.arrayBuffer()).equals(data)).toBe(true);
    const range = await storage.read(upload.ref, "bytes=0-4095");
    expect(range.status).toBe(206);
    expect((await range.arrayBuffer()).byteLength).toBe(4096);
    expect(await storage.viewUrl(upload.ref)).toBeNull();

    expect(await storage.remove(upload.ref)).toBe("done");
    expect(await storage.remove(upload.ref)).toBe("gone");
    expect((await failure(storage.read(upload.ref))).word).toBe("NON-TROVATO");
  });

  it("cut halfway: resumes from what arrived", async () => {
    const { storage, data, upload } = await started("direct", 2 * DRIVE_CHUNK_BYTES.direct);
    const plan = await storage.next(upload);
    standIn.fail({ at: "drive.chunk", die: true, times: 1 });
    await expect(browserPut(plan.sends[0]!, data)).rejects.toThrow();
    const resumed = await storage.next(upload);
    expect(resumed.received).toBeGreaterThan(0);
    expect(resumed.received % (256 * 1024)).toBe(0);
    expect(resumed.sends[0]!.from).toBe(resumed.received);
    for (const send of resumed.sends) await browserPut(send, data);
    expect(await storage.finish(upload)).toEqual({ bytes: 2 * DRIVE_CHUNK_BYTES.direct });
    expect(Buffer.from(await (await storage.read(upload.ref)).arrayBuffer()).equals(data)).toBe(
      true,
    );
  });

  it("relay: 4 MiB pieces through the server", async () => {
    const bytes = DRIVE_CHUNK_BYTES.relay + MB;
    const { storage, data, upload } = await started("relay", bytes);
    const plan = await storage.next(upload);
    expect(plan.sends).toEqual([
      { from: 0, to: DRIVE_CHUNK_BYTES.relay, url: "", headers: {} },
      { from: DRIVE_CHUNK_BYTES.relay, to: bytes, url: "", headers: {} },
    ]);
    for (const piece of [data.subarray(0, MB), data.subarray(0, 0), data]) {
      expect((await failure(storage.append(upload, 0, piece))).word).toBe("DIMENSIONE");
    }
    expect(await storage.append(upload, 0, data.subarray(0, DRIVE_CHUNK_BYTES.relay))).toEqual({
      received: DRIVE_CHUNK_BYTES.relay,
    });
    const last = data.subarray(DRIVE_CHUNK_BYTES.relay);
    expect(await storage.append(upload, DRIVE_CHUNK_BYTES.relay, last)).toEqual({
      received: bytes,
    });
    expect(await storage.finish(upload)).toEqual({ bytes });
  });

  it("CORS off: the browser gets no permission, the server still reads the status", async () => {
    const { storage, upload } = await started("direct", MB);
    standIn.set({ cors: { drive: false, b2: true } });
    const [send] = (await storage.next(upload)).sends;
    const preflight = await fetch(divert(send!.url, standIn.origin), {
      method: "OPTIONS",
      headers: { origin: SITE },
    });
    expect(preflight.status).toBe(403);
    expect((await storage.next(upload)).received).toBe(0);
  });

  it("a session outside www.googleapis.com goes by relay; outside googleapis.com it is refused", async () => {
    standIn.set({ sessionHost: "content.googleapis.com" });
    expect((await started("direct", MB)).upload.way).toBe("relay");
    standIn.set({ sessionHost: "evil.example.test" });
    expect((await failure(started("direct", MB))).word).toBe("INDIRIZZO");
  });

  it("expired session, full account, wrong size, abort", async () => {
    const { storage, data, upload } = await started("relay", MB);
    standIn.fail({ at: "drive.status", status: 404, reason: "notFound", times: 1 });
    expect((await failure(storage.next(upload))).word).toBe("SESSIONE");
    await storage.append(upload, 0, data);
    standIn.set({ sizeDelta: 7 });
    expect(await storage.finish(upload)).toEqual({ bytes: MB + 7 });
    await storage.abort(upload);
    expect(standIn.state().drive.filter((f) => !f.folder)).toEqual([]);

    standIn.set({ quota: { limit: 1000, usage: 1000 } });
    const full = await failure(
      storage.open({ name: "x", mime: "image/jpeg", bytes: 10, origin: SITE }),
    );
    expect(full.word).toBe("PIENO");
    expect(serviceFailed(full)).toBe(true);
  });

  it("a small file sent whole, and the space", async () => {
    const storage = await connected();
    const data = randomBytes(5000);
    const { ref } = await storage.put("anteprima.jpg", "image/jpeg", data);
    expect(Buffer.from(await (await storage.read(ref)).arrayBuffer()).equals(data)).toBe(true);
    expect(await storage.space()).toEqual({ limit: 16_106_127_360, used: 1_005_000 });
    standIn.set({ quota: { limit: null, usage: 0 } });
    expect((await storage.space()).limit).toBeNull();
  });

  it("no error carries a secret, a token, an address or the service's text", async () => {
    const { storage, data, upload } = await started("relay", MB);
    standIn.fail({ at: "drive.meta", status: 418, reason: "testo segreto del servizio" });
    standIn.fail({ at: "drive.chunk", die: true });
    standIn.fail({ at: "drive.media", delayMs: 1, status: 403, reason: "userRateLimitExceeded" });
    const errors = [
      await failure(storage.finish(upload)),
      await failure(storage.append(upload, 0, data)),
      await failure(storage.read(upload.ref)),
      await failure(
        exchangeCode(
          { clientId, clientSecret, redirectUri: SITE, code: "x", verifier: "y" },
          deps(),
        ),
      ),
    ];
    expect(errors.map((e) => e.word ?? e.status)).toEqual([418, "RETE", "LIMITE", "RICOLLEGA"]);
    for (const error of errors) {
      const all = `${error.message} ${error.stack} ${JSON.stringify(error)} ${String(error.cause ?? "")}`;
      for (const secret of [
        clientSecret,
        refreshToken,
        "finto-access",
        upload.uploadRef,
        "upload_id",
        "segreto del",
      ]) {
        expect(all).not.toContain(secret);
      }
    }
  });
});

describe("reading from the browser (Scarica tutto)", () => {
  async function stored() {
    const storage = await connected();
    const { ref } = await storage.put("a.jpg", "image/jpeg", new Uint8Array([7, 8, 9]));
    return { storage, ref, read: await storage.directRead(ref) };
  }

  const fromBrowser = (url: string, headers: Record<string, string>, method = "GET") =>
    fetch(divert(url, standIn.origin), { method, headers: { origin: SITE, ...headers } });

  it("the address of the file, and the short key in the headers only", async () => {
    const { ref, read } = await stored();
    expect(read.url).toBe(`https://www.googleapis.com/drive/v3/files/${ref}?alt=media`);
    const key = read.headers!["authorization"]!;
    expect(key).toMatch(/^Bearer finto-access-/);
    expect(read.url).not.toContain(key.slice(7));
    const preflight = await fromBrowser(read.url, {}, "OPTIONS");
    expect(preflight.headers.get("access-control-allow-headers")).toContain("authorization");
    const seen = await fromBrowser(read.url, read.headers!);
    expect(seen.headers.get("access-control-allow-origin")).toBe(SITE);
    expect(new Uint8Array(await seen.arrayBuffer())).toEqual(new Uint8Array([7, 8, 9]));
  });

  it("Google may refuse the browser", async () => {
    standIn.set({ cors: { driveRead: false } });
    const { read } = await stored();
    expect((await fromBrowser(read.url, {}, "OPTIONS")).status).toBe(403);
    const seen = await fromBrowser(read.url, read.headers!);
    expect(seen.headers.get("access-control-allow-origin")).toBeNull();
  });
});
