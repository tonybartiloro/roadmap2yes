import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createWedding, stackEnv, type TestWedding } from "../support/supabase";
import { divert, STAND_IN, startStandIn, type StandIn } from "../support/storage-stand-in/server";
import { PUT as previewRoute } from "@/app/(public)/foto/dati/anteprima/[ticket]/[size]/route";
import { POST as carico } from "@/app/(public)/foto/dati/carico/route";
import { GET as viewRoute } from "@/app/(public)/foto/dati/m/[ticket]/route";
import { GET as originalRoute } from "@/app/(public)/foto/dati/o/[ticket]/route";
import { PUT as pieceRoute } from "@/app/(public)/foto/dati/pezzo/[ticket]/route";
import type { CaricoRequest, CaricoResponse, UploadPlan } from "@/features/photos/contract";
import { removeBatch } from "@/features/photos/removal";
import { savePhotoService, sealStorageSecret } from "@/features/photos/service-store";
import { originalUrl } from "@/features/photos/tickets";
import { newPhotoAddress } from "@/features/photos/tokens";
import { loadPhotoPage } from "@/features/photos/uploads";
import { connectR2, setUpB2, setUpDrive } from "@/lib/storage";

/**
 * FEAT-2026-035 T4: the upload and removal services through their routes, on the local database and the storage
 * stand-in. It proves our code, not the real services. All names and files are invented.
 */
const budget = vi.hoisted(() => ({ over: false }));
vi.mock("@/features/photos/traffic", async (original) => {
  const real = await original<typeof import("@/features/photos/traffic")>();
  return {
    takeTraffic: (...args: Parameters<typeof real.takeTraffic>) =>
      budget.over ? Promise.resolve(false) : real.takeTraffic(...args),
    takeGuestTraffic: (...args: Parameters<typeof real.takeGuestTraffic>) =>
      budget.over ? Promise.resolve("budget" as const) : real.takeGuestTraffic(...args),
  };
});

const SITE = "https://sito.example.test";
const MB = 1024 * 1024;
const realFetch = globalThis.fetch;
let standIn: StandIn;

beforeAll(async () => {
  const env = stackEnv();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", env.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", env.publishableKey);
  vi.stubEnv("SUPABASE_SECRET_KEY", env.secretKey);
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE);
  standIn = await startStandIn();
  // The two services' addresses are answered by the stand-in; the database is the local one.
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    return /(googleapis|backblazeb2|cloudflarestorage)\.com$/.test(new URL(url).hostname)
      ? realFetch(divert(url, standIn.origin), init)
      : realFetch(input, init);
  });
});
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await standIn.close();
});
beforeEach(() => {
  standIn.reset();
  budget.over = false;
});

// ------------------------------------------------------------------------------------------ the couple

const sha = (value: string) => createHash("sha256").update(value).digest("hex");

async function connectDrive(w: TestWedding) {
  const { clientId, clientSecret, refreshToken } = STAND_IN.drive;
  const secret = { clientId, clientSecret, refreshToken };
  const { config, account } = await setUpDrive(secret);
  await savePhotoService({
    actorId: w.founder.id,
    kind: "drive",
    action: "activate",
    fields: {
      account_key: sha(account),
      config,
      way: "direct",
      space_limit: 16_000_000_000,
      space_used: 0,
    },
    box: sealStorageSecret(secret, w.weddingId, "drive"),
  });
}

async function connectB2(w: TestWedding) {
  const { config, secret, account } = await setUpB2(STAND_IN.b2.master, SITE);
  await savePhotoService({
    actorId: w.founder.id,
    kind: "b2",
    action: "activate",
    fields: {
      account_key: sha(account),
      config,
      way: "direct",
      space_limit: 10_000_000_000,
      space_used: 0,
    },
    box: sealStorageSecret(secret, w.weddingId, "b2"),
  });
}

async function connectCloudflare(w: TestWedding) {
  const { config, secret, account } = await connectR2(STAND_IN.r2);
  await savePhotoService({
    actorId: w.founder.id,
    kind: "r2",
    action: "activate",
    fields: { account_key: sha(account), config, way: "direct", space_used: 0 },
    box: sealStorageSecret(secret, w.weddingId, "r2"),
  });
}

/** A wedding with a trial address (works without a date) and the services asked for. */
async function world(...services: ("drive" | "b2" | "r2")[]) {
  const w = await createWedding();
  const connect = { drive: connectDrive, b2: connectB2, r2: connectCloudflare };
  for (const service of services) await connect[service](w);
  const address = newPhotoAddress("trial");
  const made = await w.founderClient.rpc("photo_trial_set", {
    p_id: address.id,
    p_hash: address.hash,
  });
  expect(made.error).toBeNull();
  return { w, token: address.url.split("/").pop()! };
}

const rows = async (w: TestWedding) =>
  (await w.founderClient.from("photos").select("id, state, service_id, kind, mime")).data ?? [];

const driveFiles = () => standIn.state().drive.filter((f) => !f.folder);
const b2Objects = () => standIn.state().buckets.flatMap((b) => b.objects);

// ------------------------------------------------------------------------------------------ the phone

const JPEG_HEAD = Buffer.from("ffd8ffe000104a46494600010100000100010000", "hex");
const jpeg = (bytes: number) =>
  Buffer.concat([JPEG_HEAD, randomBytes(bytes - JPEG_HEAD.length - 2), Buffer.from("ffd9", "hex")]);
const PREVIEW = Buffer.from(
  "ffd8ffe000104a46494600010100000100010000ffda0008010100003f00d2cf20ffd9",
  "hex",
);

class Phone {
  cookie = "";
  constructor(readonly token: string) {}

  async raw(body: unknown, headers: Record<string, string> = { origin: SITE }) {
    return carico(
      new Request(`${SITE}/foto/dati/carico`, {
        method: "POST",
        headers: { ...headers, cookie: this.cookie },
        body: JSON.stringify(body),
      }),
    );
  }

  async call<Op extends CaricoRequest["op"]>(
    op: Op,
    fields: object = {},
  ): Promise<CaricoResponse<Op>> {
    const response = await this.raw({ op, token: this.token, ...fields });
    const set = response.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0]!;
    return (await response.json()) as CaricoResponse<Op>;
  }

  async join(name = "Anna") {
    expect(await this.call("identify", { name, notice: true })).toMatchObject({ ok: true, name });
    return this;
  }

  start(data: Buffer, over: object = {}) {
    return this.call("start", {
      file: {
        kind: "photo",
        mime: "image/jpeg",
        bytes: data.length,
        fingerprint: sha(data.toString("base64")),
        ...over,
      },
    });
  }

  /** Starts a file that must be accepted. */
  async begin(data: Buffer) {
    const started = await this.start(data);
    if (!started.ok || started.action !== "send") throw new Error(JSON.stringify(started));
    return started;
  }

  async next(id: string, refused?: boolean): Promise<UploadPlan> {
    const answer = await this.call("next", { id, refused });
    if (!answer.ok) throw new Error(JSON.stringify(answer));
    return answer.plan;
  }

  piece(url: string, data: Buffer, headers: Record<string, string> = { origin: SITE }) {
    const ticket = url.split("/")[4]!.split("?")[0]!;
    return pieceRoute(
      new Request(`${SITE}${url}`, {
        method: "PUT",
        headers: { ...headers, cookie: this.cookie },
        body: new Uint8Array(data),
      }),
      { params: Promise.resolve({ ticket }) },
    );
  }

  preview(url: string, data: Buffer) {
    const [, , , , ticket = "", size = ""] = url.split("/");
    return previewRoute(
      new Request(`${SITE}${url}?w=400&h=300`, {
        method: "PUT",
        headers: { origin: SITE, cookie: this.cookie },
        body: new Uint8Array(data),
      }),
      { params: Promise.resolve({ ticket, size }) },
    );
  }

  /** What the page does with a plan: straight to the service, or a piece at a time through us. */
  async send(plan: UploadPlan, data: Buffer) {
    for (const piece of plan.sends) {
      const body = data.subarray(piece.from, piece.to);
      if (piece.url.startsWith("/")) {
        expect(await (await this.piece(piece.url, body)).json()).toMatchObject({ ok: true });
      } else {
        const response = await fetch(piece.url, {
          method: "PUT",
          headers: { ...piece.headers, origin: SITE },
          body: new Uint8Array(body),
          redirect: "manual",
        });
        expect([200, 201, 308]).toContain(response.status);
      }
    }
  }

  async upload(data: Buffer) {
    const { id, plan } = await this.begin(data);
    await this.send(plan, data);
    expect(await this.call("finish", { id })).toEqual({ ok: true, id });
    return id;
  }
}

function view(url: string, headers: Record<string, string> = {}) {
  const ticket = url.split("/")[4]!.split("?")[0]!;
  const route = url.startsWith("/foto/dati/m/") ? viewRoute : originalRoute;
  return route(new Request(`${SITE}${url}`, { headers }), {
    params: Promise.resolve({ ticket }),
  });
}

// ------------------------------------------------------------------------------------------ tests

describe("one upload on Google Drive", () => {
  it("name, preview, straight to the service, checked, seen, read and deleted", async () => {
    const { w, token } = await world("drive");
    const phone = new Phone(token);
    const identified = await phone.raw({ op: "identify", token, name: "Anna", notice: true });
    const cookie = identified.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^r2y-foto=[\w-]{43}; Path=\/foto; .*HttpOnly; SameSite=Lax; Secure$/);
    expect(identified.headers.get("cache-control")).toBe("private, no-store");
    phone.cookie = cookie.split(";")[0]!;

    const data = jpeg(300_000);
    const { id, plan } = await phone.begin(data);
    expect(plan).toMatchObject({ received: 0, stored: { s: false, m: false } });
    expect((await phone.preview(plan.previewUrls.s, PREVIEW)).status).toBe(200);
    await phone.send(plan, data);
    expect(await phone.call("finish", { id })).toEqual({ ok: true, id });
    // Repeating is the same answer, and the same file again is recognised.
    expect(await phone.call("finish", { id })).toEqual({ ok: true, id });
    expect(await phone.start(data)).toEqual({ ok: true, action: "duplicate", id });

    const page = await loadPhotoPage({
      token,
      ip: null,
      device: phone.cookie.split("=")[1]!,
      now: new Date(),
    });
    if (page.state !== "ok") throw new Error(page.state);
    const [file] = page.page.me!.files;
    expect(file).toMatchObject({ id, state: "ready", bytes: data.length, large: null });
    const small = await view(file!.preview!);
    expect(small.status).toBe(200);
    expect(small.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(Buffer.from(await small.arrayBuffer())).toEqual(PREVIEW);

    const address = originalUrl(id, new Date());
    const part = await view(address, { range: "bytes=0-99" });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(`bytes 0-99/${data.length}`);
    expect(part.headers.get("content-type")).toBe("image/jpeg");
    expect(Buffer.from(await part.arrayBuffer())).toEqual(data.subarray(0, 100));
    const whole = await view(originalUrl(id, new Date(), { download: true }));
    expect(whole.headers.get("content-disposition")).toMatch(/^attachment; filename\*=UTF-8''/);
    expect(Buffer.from(await whole.arrayBuffer())).toEqual(data);

    expect(await phone.call("delete", { id })).toEqual({ ok: true });
    expect(await phone.call("delete", { id })).toEqual({ ok: true });
    expect(driveFiles()).toEqual([]);
    expect(await rows(w)).toEqual([]);
    expect((await view(address)).status).toBe(404);
  });

  it("refused straight from the browser: the same file goes through our server", async () => {
    const { w, token } = await world("drive");
    const phone = await new Phone(token).join();
    const data = jpeg(4 * MB + 1000);
    const { id } = await phone.begin(data);
    const plan = await phone.next(id, true);
    expect(plan.sends.map((s) => [s.from, s.to, s.url.startsWith("/foto/dati/pezzo/u~")])).toEqual([
      [0, 4 * MB, true],
      [4 * MB, data.length, true],
    ]);
    await phone.send(plan, data);
    expect(await phone.call("finish", { id })).toEqual({ ok: true, id });
    expect(await rows(w)).toMatchObject([{ state: "ready" }]);
  });
});

describe("Backblaze", () => {
  it("two parts, an interruption, and the original by a signed address", async () => {
    const { token } = await world("b2");
    const phone = await new Phone(token).join();
    const data = jpeg(5 * MB + 65_536);
    const { id, plan } = await phone.begin(data);
    expect(plan.sends).toHaveLength(2);
    await phone.send({ ...plan, sends: plan.sends.slice(0, 1) }, data);
    expect(await phone.call("finish", { id })).toEqual({ ok: false, reason: "incomplete" });
    const rest = await phone.next(id);
    expect(rest).toMatchObject({ received: 5 * MB });
    await phone.send(rest, data);
    expect(await phone.call("finish", { id })).toEqual({ ok: true, id });

    const answer = await view(originalUrl(id, new Date()));
    expect(answer.status).toBe(302);
    expect(new URL(answer.headers.get("location")!).hostname).toMatch(/backblazeb2\.com$/);
    expect(answer.headers.get("referrer-policy")).toBe("no-referrer");
  });
});

describe("when something goes wrong", () => {
  it("a full service halfway: the file starts again on the next, nothing left behind", async () => {
    const { w, token } = await world("drive", "b2");
    const phone = await new Phone(token).join();
    const data = jpeg(200_000);
    const { id, plan } = await phone.begin(data);
    expect((await phone.preview(plan.previewUrls.s, PREVIEW)).status).toBe(200);
    expect(plan.sends[0]!.url).toContain("googleapis");

    standIn.fail({ at: "drive.status", status: 403, reason: "storageQuotaExceeded", times: 1 });
    const moved = await phone.next(id);
    expect(moved.sends[0]!.url).toContain("backblazeb2");
    expect(moved.stored).toEqual({ s: false, m: false });
    await phone.send(moved, data);
    expect(await phone.call("finish", { id })).toEqual({ ok: true, id });

    const drive = await w.founderClient
      .from("photo_services")
      .select("failed_code")
      .eq("kind", "drive")
      .single();
    expect(drive.data?.failed_code).toBe("D5-PIENO");
    const batch = await removeBatch({ limit: 20, now: new Date(), weddingId: w.weddingId });
    expect(batch).toMatchObject({ failed: 0, left: 0 });
    expect(driveFiles()).toEqual([]);
    expect(b2Objects()).toHaveLength(1);
  });

  it("Drive fills up halfway: the file ends on Cloudflare, ahead of Backblaze (AC13)", async () => {
    const { w, token } = await world("drive", "b2", "r2");
    const phone = await new Phone(token).join();
    const data = jpeg(200_000);
    const { id, plan } = await phone.begin(data);
    expect(plan.sends[0]!.url).toContain("googleapis");

    standIn.fail({ at: "drive.status", status: 403, reason: "storageQuotaExceeded", times: 1 });
    const moved = await phone.next(id);
    expect(moved.sends[0]!.url).toContain("eu.r2.cloudflarestorage.com");
    await phone.send(moved, data);
    expect(await phone.call("finish", { id })).toEqual({ ok: true, id });

    // Cloudflare gives it itself, on a signed address.
    const signed = (await view(originalUrl(id, new Date()))).headers.get("location")!;
    expect(signed).toContain("eu.r2.cloudflarestorage.com");
    expect(Buffer.from(await (await fetch(signed)).arrayBuffer())).toEqual(data);
    const batch = await removeBatch({ limit: 20, now: new Date(), weddingId: w.weddingId });
    expect(batch).toMatchObject({ failed: 0, left: 0 });
    expect(standIn.state().r2).toHaveLength(1);
    expect(b2Objects()).toEqual([]);
  });

  it("over the month's relay budget the file does not go, and nothing stays", async () => {
    const { w, token } = await world("drive");
    const phone = await new Phone(token).join();
    const data = jpeg(100_000);
    const { id } = await phone.begin(data);
    const plan = await phone.next(id, true);
    budget.over = true;
    const answer = await phone.piece(plan.sends[0]!.url, data);
    expect(await answer.json()).toEqual({ ok: false, reason: "unavailable" });
    expect(await rows(w)).toEqual([]);
    expect(driveFiles()).toEqual([]);
  });

  it("what arrives is not a photo, or not the declared size: deleted, with the reason", async () => {
    const { w, token } = await world("drive");
    const phone = await new Phone(token).join();
    const html = Buffer.from("<!doctype html><script>alert(1)</script>".repeat(10));
    const first = await phone.begin(html);
    await phone.send(first.plan, html);
    expect(await phone.call("finish", { id: first.id })).toEqual({
      ok: false,
      reason: "not_media",
    });

    standIn.set({ sizeDelta: 1 });
    const data = jpeg(50_000);
    const second = await phone.begin(data);
    await phone.send(second.plan, data);
    expect(await phone.call("finish", { id: second.id })).toEqual({ ok: false, reason: "size" });
    expect(await rows(w)).toEqual([]);
    expect(driveFiles()).toEqual([]);
  });

  it("a delete with the service down leaves the file hidden for the job, which finishes it", async () => {
    const { w, token } = await world("drive");
    const phone = await new Phone(token).join();
    const id = await phone.upload(jpeg(20_000));
    standIn.fail({ at: "drive.delete", status: 500 });
    expect(await phone.call("delete", { id })).toEqual({ ok: true });
    expect(await rows(w)).toMatchObject([{ id, state: "deleting" }]);
    const failing = await removeBatch({ limit: 20, now: new Date(), weddingId: w.weddingId });
    expect(failing).toMatchObject({ removed: 0, failed: 1, left: 1 });
    // Back again: it has nothing with that id any more, which is a removal done.
    standIn.reset();
    const done = await removeBatch({ limit: 20, now: new Date(), weddingId: w.weddingId });
    expect(done).toMatchObject({ removed: 1, failed: 0, left: 0 });
    expect(await rows(w)).toEqual([]);
  });

  it("two files for the last MB: only one is taken, the other is told what is left", async () => {
    const { w, token } = await world("drive");
    const settings = await w.founderClient.from("photo_settings").select("version").single();
    const saved = await w.founderClient.rpc("photo_settings_save", {
      p_version: settings.data!.version,
      p_fields: { max_total_mb: 1, max_photo_mb: 1 },
    });
    expect(saved.error).toBeNull();
    const [anna, luca] = [await new Phone(token).join(), await new Phone(token).join("Luca")];
    const answers = await Promise.all([anna.start(jpeg(600_000)), luca.start(jpeg(600_000))]);
    expect(answers.map((a) => a.ok).sort()).toEqual([false, true]);
    expect(answers.find((a) => !a.ok)).toEqual({
      ok: false,
      reason: "no_space",
      spaceLeft: 400_000,
    });
    expect(await anna.start(jpeg(1_000_001))).toEqual({
      ok: false,
      reason: "too_big",
      maxBytes: 1_000_000,
    });
  });
});

describe("what one phone can cost", () => {
  it("a new code, then nothing more is written with the old ticket", async () => {
    const { w, token } = await world("drive");
    const anna = await new Phone(token).join();
    const data = jpeg(30_000);
    const { id, plan } = await anna.begin(data);
    const relay = await anna.next(id, true);
    const again = newPhotoAddress("trial");
    const made = await w.founderClient.rpc("photo_trial_set", {
      p_id: again.id,
      p_hash: again.hash,
    });
    expect(made.error).toBeNull();
    for (const answer of [
      await anna.piece(relay.sends[0]!.url, data),
      await anna.preview(plan.previewUrls.s, PREVIEW),
    ]) {
      expect(await answer.json()).toEqual({ ok: false, reason: "link" });
    }
  });

  it("a preview goes three times, not for ever; its guest's views are apart from the couple's", async () => {
    const { token } = await world("drive");
    const anna = await new Phone(token).join();
    const data = jpeg(30_000);
    const { plan } = await anna.begin(data);
    const answers = [];
    for (let i = 0; i < 4; i++) {
      answers.push(await (await anna.preview(plan.previewUrls.s, PREVIEW)).json());
    }
    expect(answers).toEqual([
      { ok: true },
      { ok: true },
      { ok: true },
      { ok: false, reason: "unavailable" },
    ]);
    const page = await loadPhotoPage({
      token,
      ip: null,
      device: anna.cookie.split("=")[1]!,
      now: new Date(),
    });
    if (page.state !== "ok") throw new Error(page.state);
    const url = page.page.me!.files[0]!.preview!;
    expect(url).toContain("/foto/dati/m/gs~");
    expect((await view(url)).status).toBe(200);
  });

  it("too many calls wait, whatever they ask", async () => {
    const { token } = await world("drive");
    const anna = await new Phone(token).join();
    const { id } = await anna.begin(jpeg(30_000));
    const answers = [];
    for (let i = 0; i < 241; i++) answers.push(await anna.call("next", { id }));
    expect(answers.filter((a) => a.ok)).toHaveLength(240);
    expect(answers.at(-1)).toEqual({ ok: false, reason: "busy" });
  }, 60_000);

  it("a service that does not answer: the second failure takes the file to the next one", async () => {
    const { w, token } = await world("drive", "b2");
    const anna = await new Phone(token).join();
    const { id } = await anna.begin(jpeg(200_000));
    standIn.fail({ at: "drive.status", status: 503, reason: "backendError" });
    expect(await anna.call("next", { id })).toEqual({ ok: false, reason: "retry" });
    const moved = await anna.next(id);
    expect(moved.sends[0]!.url).toContain("backblazeb2");
    // One phone is not enough to mark the service.
    const drive = await w.founderClient
      .from("photo_services")
      .select("failed_code")
      .eq("kind", "drive")
      .single();
    expect(drive.data?.failed_code).toBeNull();
  });
});

describe("another phone, another site, another ticket", () => {
  it("cannot read, resume, finish or delete the file of a phone", async () => {
    const { w, token } = await world("drive");
    const anna = await new Phone(token).join();
    const data = jpeg(30_000);
    const { id } = await anna.begin(data);
    const plan = await anna.next(id, true);
    const url = plan.sends[0]!.url;

    const luca = await new Phone(token).join("Luca");
    for (const op of ["next", "finish", "alive"] as const) {
      expect(await luca.call(op, { id })).toEqual({ ok: false, reason: "gone" });
    }
    expect(await anna.call("alive", { id })).toEqual({ ok: true });
    expect(await luca.call("delete", { id })).toEqual({ ok: true });
    expect(await (await luca.piece(url, data)).json()).toEqual({ ok: false, reason: "gone" });
    expect(await rows(w)).toMatchObject([{ id, state: "uploading" }]);

    // No cookie, altered ticket, a ticket that is for something else.
    expect((await new Phone(token).piece(url, data)).status).toBe(403);
    expect((await anna.piece(url.replace("u~", "o~"), data)).status).toBe(403);
    expect((await view(originalUrl(id, new Date()).replace(/.$/, "0"))).status).toBe(404);
    expect((await view(url.replace("pezzo", "o"))).status).toBe(404);
    // Not finished: not even the right ticket opens it.
    expect((await view(originalUrl(id, new Date()))).status).toBe(404);
  });

  it("writes without our Origin and reads from another site are refused", async () => {
    const { w, token } = await world("drive");
    const anna = await new Phone(token).join();
    const data = jpeg(30_000);
    const { id } = await anna.begin(data);
    const plan = await anna.next(id, true);
    for (const headers of [
      {} as Record<string, string>,
      { origin: "https://altro.example.test" },
    ]) {
      expect((await anna.raw({ op: "delete", token, id }, headers)).status).toBe(403);
      expect((await anna.piece(plan.sends[0]!.url, data, headers)).status).toBe(403);
    }
    expect(
      (await view(originalUrl(id, new Date()), { "sec-fetch-site": "cross-site" })).status,
    ).toBe(403);
    expect(await rows(w)).toHaveLength(1);
  });

  it("limits the bodies and accepts no preview that says where it was taken", async () => {
    const { token } = await world("drive");
    const anna = await new Phone(token).join();
    const data = jpeg(30_000);
    const { id, plan } = await anna.begin(data);
    const relay = await anna.next(id, true);
    expect((await anna.piece(relay.sends[0]!.url, Buffer.alloc(4 * MB + 1))).status).toBe(413);
    expect((await anna.preview(plan.previewUrls.s, Buffer.alloc(600_001))).status).toBe(413);
    const exif = Buffer.concat([
      Buffer.from("ffd8ffe1000a457869660000", "hex"),
      Buffer.from("4949", "hex"),
      PREVIEW.subarray(20),
    ]);
    expect(await (await anna.preview(plan.previewUrls.s, exif)).json()).toEqual({
      ok: false,
      reason: "not_media",
    });
    expect((await anna.raw({ op: "start", token, file: { kind: "text" } })).status).toBe(400);
    expect((await anna.raw({ op: "identify", token, name: "x".repeat(5000) })).status).toBe(400);
  });

  it("an address that does not work says so, and nothing else", async () => {
    const phone = new Phone("a".repeat(43));
    expect(await phone.call("identify", { name: "Anna", notice: true })).toEqual({
      ok: false,
      reason: "link",
    });
    expect(phone.cookie).toBe("");
    expect(await phone.call("finish", { id: "1b4e28ba-2fa1-41d2-883f-0016d3cca427" })).toEqual({
      ok: false,
      reason: "link",
    });
  });
});
