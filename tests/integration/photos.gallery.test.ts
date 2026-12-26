import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createWedding, stackEnv, type TestWedding } from "../support/supabase";
import { divert, STAND_IN, startStandIn, type StandIn } from "../support/storage-stand-in/server";
import { PUT as previewRoute } from "@/app/(public)/foto/dati/anteprima/[ticket]/[size]/route";
import { POST as carico } from "@/app/(public)/foto/dati/carico/route";
import {
  GET as pictureRoute,
  HEAD as pictureHead,
} from "@/app/(public)/foto/dati/g/[ticket]/route";
import { POST as galleria } from "@/app/(public)/foto/dati/galleria/route";
import { GET as pieceRoute } from "@/app/(public)/foto/dati/v/[ticket]/[n]/route";
import {
  VIDEO_PIECE_BYTES,
  type CaricoResponse,
  type GalleriaRequest,
  type GalleriaResponse,
  type GalleryFile,
} from "@/features/photos/contract";
import { photoTidy } from "@/features/photos/public-rpc";
import { savePhotoService, sealStorageSecret } from "@/features/photos/service-store";
import { sealTicket } from "@/features/photos/tickets";
import { newPhotoAddress } from "@/features/photos/tokens";
import { setUpB2, setUpDrive } from "@/lib/storage";

/**
 * FEAT-2026-035 G5: the guests' gallery through its routes, on the local database and the storage stand-in. It
 * proves our code, not the real services nor the shared cache. All names and files are invented.
 */
const SITE = "https://sito.example.test";
const realFetch = globalThis.fetch;
let standIn: StandIn;

beforeAll(async () => {
  const env = stackEnv();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", env.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", env.publishableKey);
  vi.stubEnv("SUPABASE_SECRET_KEY", env.secretKey);
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE);
  standIn = await startStandIn();
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    return /(googleapis|backblazeb2)\.com$/.test(new URL(url).hostname)
      ? realFetch(divert(url, standIn.origin), init)
      : realFetch(input, init);
  });
});
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await standIn.close();
});
beforeEach(() => standIn.reset());

const sha = (value: string) => createHash("sha256").update(value).digest("hex");

async function connect(w: TestWedding, kind: "drive" | "b2") {
  const { clientId, clientSecret, refreshToken } = STAND_IN.drive;
  const made =
    kind === "drive"
      ? await setUpDrive({ clientId, clientSecret, refreshToken }).then((r) => ({
          ...r,
          secret: { clientId, clientSecret, refreshToken },
        }))
      : await setUpB2(STAND_IN.b2.master, SITE);
  await savePhotoService({
    actorId: w.founder.id,
    kind,
    action: "activate",
    fields: {
      account_key: sha(made.account),
      config: made.config,
      way: "direct",
      space_limit: 10_000_000_000,
      space_used: 0,
    },
    box: sealStorageSecret(made.secret, w.weddingId, kind),
  });
}

/** A wedding with a trial address, which shows its gallery without any switch. */
async function world(kind: "drive" | "b2") {
  const w = await createWedding();
  await connect(w, kind);
  const address = newPhotoAddress("trial");
  const made = await w.founderClient.rpc("photo_trial_set", {
    p_id: address.id,
    p_hash: address.hash,
  });
  expect(made.error).toBeNull();
  return { w, token: address.url.split("/").pop()! };
}

const jpeg = (bytes: number) =>
  Buffer.concat([
    Buffer.from("ffd8ffe000104a46494600010100000100010000", "hex"),
    randomBytes(bytes - 22),
    Buffer.from("ffd9", "hex"),
  ]);
const mp4 = (bytes: number) =>
  Buffer.concat([
    Buffer.from("000000186674797069736f6d0000020069736f6d6d703431", "hex"),
    randomBytes(bytes - 24),
  ]);
const PREVIEW = Buffer.from(
  "ffd8ffe000104a46494600010100000100010000ffda0008010100003f00d2cf20ffd9",
  "hex",
);

class Phone {
  cookie = "";
  constructor(readonly token: string) {}

  private post(path: string, body: unknown, origin = SITE) {
    return new Request(`${SITE}/foto/dati/${path}`, {
      method: "POST",
      headers: { origin, cookie: this.cookie },
      body: JSON.stringify(body),
    });
  }

  private async upload_<T>(body: object): Promise<T> {
    const response = await carico(this.post("carico", { token: this.token, ...body }));
    const set = response.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0]!;
    return (await response.json()) as T;
  }

  async join(name: string) {
    expect(await this.upload_({ op: "identify", name, notice: true })).toMatchObject({ ok: true });
    return this;
  }

  /** Name given, both previews, the file straight to the service, finished. */
  async send(data: Buffer, kind: "photo" | "video" = "photo") {
    const started = await this.upload_<CaricoResponse<"start">>({
      op: "start",
      file: {
        kind,
        mime: kind === "photo" ? "image/jpeg" : "video/mp4",
        bytes: data.length,
        fingerprint: sha(data.toString("base64")),
      },
    });
    if (!started.ok || started.action !== "send") throw new Error(JSON.stringify(started));
    for (const url of Object.values(started.plan.previewUrls)) {
      const [, , , , ticket = "", size = ""] = url.split("/");
      const stored = await previewRoute(
        new Request(`${SITE}${url}`, {
          method: "PUT",
          headers: { origin: SITE, cookie: this.cookie },
          body: new Uint8Array(PREVIEW),
        }),
        { params: Promise.resolve({ ticket, size }) },
      );
      expect(stored.status).toBe(200);
    }
    for (const piece of started.plan.sends) {
      await fetch(piece.url, {
        method: "PUT",
        headers: { ...piece.headers, origin: SITE },
        body: new Uint8Array(data.subarray(piece.from, piece.to)),
        redirect: "manual",
      });
    }
    expect(await this.upload_({ op: "finish", id: started.id })).toMatchObject({ ok: true });
    return started.id;
  }

  async ask<Op extends GalleriaRequest["op"]>(
    op: Op,
    fields: object,
  ): Promise<GalleriaResponse<Op>> {
    const response = await galleria(this.post("galleria", { op, token: this.token, ...fields }));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    return (await response.json()) as GalleriaResponse<Op>;
  }

  async list(mine = false): Promise<GalleryFile[]> {
    const answer = await this.ask("list", { mine });
    if (!answer.ok) throw new Error(answer.reason);
    return answer.files;
  }
}

/** A shared address, asked as a browser would (or not). `asked` is the address really requested. */
function open(url: string, init: RequestInit = {}, asked = url) {
  const [, , , route, ticket = "", n = ""] = url.split("/");
  const request = new Request(`${SITE}${asked}`, init);
  return route === "g"
    ? pictureRoute(request, { params: Promise.resolve({ ticket }) })
    : pieceRoute(request, { params: Promise.resolve({ ticket, n }) });
}

const noStore = (response: Response) =>
  expect(response.headers.get("cache-control")).toBe("private, no-store");

const reads = () => standIn.state().log.filter((op) => /^(drive\.media|b2\.get)$/.test(op)).length;

describe("pictures from the shared cache", () => {
  it("one address for everybody, kept while it lives; eight runs a day", async () => {
    const { token } = await world("drive");
    const anna = await new Phone(token).join("Anna");
    const id = await anna.send(jpeg(30_000));
    const luca = new Phone(token);
    const [seen] = await luca.list();
    expect(seen).toMatchObject({ id, name: "Anna", mine: false, seen: "all", play: false });
    const [own] = await anna.list(true);
    expect(own).toMatchObject({ mine: true, preview: seen!.preview, large: seen!.large });
    expect(seen!.preview).toMatch(/^\/foto\/dati\/g\/ps~[^/]+\.jpg$/);

    const answer = await open(seen!.preview!);
    expect(answer.status).toBe(200);
    expect(answer.headers.get("content-type")).toBe("image/jpeg");
    expect(answer.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(answer.headers.get("set-cookie")).toBeNull();
    const [, age, shared] =
      answer.headers.get("cache-control")!.match(/^public, max-age=(\d+), s-maxage=(\d+)$/) ?? [];
    expect(age).toBe(shared);
    expect(Number(age)).toBeGreaterThan(3600);
    expect(Number(age)).toBeLessThanOrEqual(26 * 3600);
    expect(Buffer.from(await answer.arrayBuffer())).toEqual(PREVIEW);

    for (let run = 2; run <= 8; run++) expect((await open(seen!.preview!)).status).toBe(200);
    const ninth = await open(seen!.preview!);
    expect(ninth.status).toBe(429);
    noStore(ninth);
  });

  it("anything but the address as we write it is refused before a byte is read", async () => {
    const { token } = await world("drive");
    const anna = await new Phone(token).join("Anna");
    await anna.send(jpeg(30_000));
    const [file] = await anna.list();
    const url = file!.preview!;
    const before = reads();
    const refused = [
      await open(url, {}, `${url}?v=2`),
      await open(url, {}, `${url}?`),
      await open(url, {}, url.replaceAll("~", "%7E")),
      await open(url, {}, url.replace("/dati/", "/%64ati/")),
      await open(url, { headers: { range: "bytes=0-1" } }),
      await open(url, { headers: { authorization: "Bearer x" } }),
      await open(url, { method: "HEAD" }),
      await open(`/foto/dati/g/${sealTicket("s", file!.id, new Date())}.jpg`),
      pictureHead(),
    ];
    for (const answer of refused) {
      expect(answer.status).toBe(404);
      noStore(answer);
    }
    expect(reads()).toBe(before);
    // None of those counted as a run.
    for (let run = 1; run <= 8; run++) expect((await open(url)).status).toBe(200);
  });
});

describe("asking to remove one", () => {
  it("another phone hides it at once; its own phone keeps a private address", async () => {
    const { token } = await world("drive");
    const anna = await new Phone(token).join("Anna");
    const id = await anna.send(jpeg(30_000));
    const luca = new Phone(token);
    const [seen] = await luca.list();
    expect(await anna.ask("report", { id })).toEqual({ ok: false, reason: "bad_request" });
    expect(await luca.ask("report", { id })).toEqual({ ok: true, hidden: true });
    expect(await luca.list()).toEqual([]);
    const gone = await open(seen!.preview!);
    expect(gone.status).toBe(404);
    noStore(gone);
    const [own] = await anna.list();
    expect(own).toMatchObject({ id, seen: "you" });
    expect(own!.preview).toMatch(/^\/foto\/dati\/m\/gs~/);
    expect(await photoTidy(new Date())).toMatchObject({ reports: expect.any(Number) });
  });
});

describe("videos", () => {
  it("from Drive in pieces that join into the file; a missing piece is not cached", async () => {
    const { token } = await world("drive");
    const anna = await new Phone(token).join("Anna");
    const data = mp4(VIDEO_PIECE_BYTES + 1000);
    const id = await anna.send(data, "video");
    const luca = new Phone(token);
    expect((await luca.list())[0]).toMatchObject({ kind: "video", play: true });
    const play = await luca.ask("play", { id });
    if (!play.ok || play.how !== "pieces") throw new Error(JSON.stringify(play));
    expect(play).toMatchObject({ bytes: data.length, mime: "video/mp4" });
    expect(play.pieces).toHaveLength(2);
    const parts = [];
    for (const url of play.pieces) {
      const piece = await open(url);
      expect(piece.status).toBe(200);
      expect(piece.headers.get("cache-control")).toMatch(/^public, /);
      parts.push(Buffer.from(await piece.arrayBuffer()));
    }
    expect(Buffer.concat(parts).equals(data)).toBe(true);

    const first = play.pieces[0]!.replace(/0$/, "");
    for (const n of ["2", "00", "01", "-1", "1e0"]) {
      const answer = await open(`${first}${n}`);
      expect(answer.status).toBe(404);
      noStore(answer);
    }
    standIn.fail({ at: "drive.media", status: 500 });
    const broken = await open(play.pieces[1]!);
    expect(broken.status).toBe(502);
    noStore(broken);
  });

  it("from Backblaze by a signed address, never in the list; its cap does not stop uploads", async () => {
    const { w, token } = await world("b2");
    const anna = await new Phone(token).join("Anna");
    const id = await anna.send(mp4(20_000), "video");
    const list = await anna.ask("list", { mine: false });
    expect(JSON.stringify(list)).not.toContain("backblaze");
    const play = await anna.ask("play", { id });
    if (!play.ok || play.how !== "far") throw new Error(JSON.stringify(play));
    expect(new URL(play.url).hostname).toMatch(/backblazeb2\.com$/);

    const [file] = await anna.list();
    standIn.fail({ at: "b2.get", status: 403, reason: "download_cap_exceeded", times: 1 });
    const answer = await open(file!.preview!);
    expect(answer.status).toBe(502);
    noStore(answer);
    const service = await w.founderClient.from("photo_services").select("failed_code").single();
    expect(service.data?.failed_code).toBeNull();
  });
});

describe("the gallery's requests", () => {
  it("come from our page, say nothing of the service, and stop with the address", async () => {
    const { token } = await world("drive");
    const anna = await new Phone(token).join("Anna");
    const foreign = await galleria(
      new Request(`${SITE}/foto/dati/galleria`, {
        method: "POST",
        headers: { origin: "https://altro.example.test" },
        body: JSON.stringify({ op: "list", token, mine: false }),
      }),
    );
    expect(foreign.status).toBe(403);
    expect(await anna.ask("list", { mine: false, after: { at: "ieri", id: "x" } })).toEqual({
      ok: false,
      reason: "bad_request",
    });
    const wrong = new Phone("x".repeat(43));
    for (const op of ["list", "play", "report"] as const) {
      const fields = { mine: false, id: "1b4e28ba-2fa1-41d2-883f-0016d3cca427" };
      expect(await wrong.ask(op, fields)).toEqual({ ok: false, reason: "link" });
    }
  });
});
