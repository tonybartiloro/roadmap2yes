import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  startStandIn,
  STAND_IN,
  divert,
  type StandIn,
} from "../../../../tests/support/storage-stand-in/server";
import { connectR2, setUpB2 } from "@/lib/storage";
import { TEST_BYTES } from "./codes";

/** The check against the storage stand-in; the stored row is a fake that keeps the real sealed boxes. */
const stored = vi.hoisted(() => ({
  row: null as null | Record<string, unknown>,
  saved: [] as { action: string; fields?: Record<string, unknown>; box?: Uint8Array | null }[],
  budget: true,
}));

vi.mock("@/features/photos/traffic", () => ({ takeTraffic: async () => stored.budget }));
vi.mock("@/features/photos/service-store", async (original) => ({
  ...(await original<typeof import("@/features/photos/service-store")>()),
  readPhotoService: async () => stored.row,
  savePhotoService: async (input: (typeof stored.saved)[number]) => {
    stored.saved.push(input);
    const box = input.box ? Buffer.from(input.box).toString("base64") : null;
    if (input.action === "pending") stored.row = { ...stored.row, pending_box: box, config: {} };
    if (input.action === "activate") {
      stored.row = { secret_box: box, pending_box: null, config: input.fields!["config"] };
    }
    return { id: "s", version: 1 };
  },
}));

const {
  checkAbandon,
  checkArrived,
  checkPiece,
  checkRead,
  checkRelay,
  checkStart,
  checkVerify,
  savePending,
} = await import("./check");

const actor = {
  userId: "u",
  weddingId: "11111111-1111-4111-8111-111111111111",
  origin: "http://localhost:3000",
  now: new Date(),
};
const data = Buffer.alloc(TEST_BYTES, 7);
const hash = createHash("sha256").update(data).digest("hex");
const real = globalThis.fetch;
let standIn: StandIn;

beforeAll(async () => {
  vi.stubEnv("RSVP_LINK_SECRET", "local-fake-rsvp-secret-0123456789abcdef");
  standIn = await startStandIn();
  vi.stubGlobal("fetch", (input: string | URL, init?: RequestInit) =>
    real(divert(String(input), standIn.origin), init),
  );
});
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await standIn.close();
});
beforeEach(() => {
  standIn.reset();
  stored.row = null;
  stored.saved = [];
  stored.budget = true;
});

const drivePending = () =>
  savePending(actor, "drive", {
    clientId: STAND_IN.drive.clientId,
    clientSecret: STAND_IN.drive.clientSecret,
    refreshToken: STAND_IN.drive.refreshToken,
  });

async function b2Pending() {
  const set = await setUpB2({ ...STAND_IN.b2.master }, actor.origin);
  await savePending(actor, "b2", { ...set.secret, config: set.config, account: set.account });
}

async function r2Pending() {
  const { r2 } = STAND_IN;
  const set = await connectR2({ ...r2, keyId: r2.keyId, key: r2.key });
  await savePending(actor, "r2", { ...set.secret, config: set.config, account: set.account });
}

const PENDING = { drive: drivePending, b2: b2Pending, r2: r2Pending };
const LETTER = { drive: "D", b2: "B", r2: "R" };

/** The browser's `PUT`, from the test. */
async function put(sends: { from: number; to: number; url: string; headers: object }[]) {
  for (const send of sends) {
    const response = await fetch(send.url, {
      method: "PUT",
      headers: { ...send.headers },
      body: data.subarray(send.from, send.to),
    });
    expect([200, 308]).toContain(response.status);
  }
}

const boxes = () => stored.saved.filter((s) => s.action === "activate");

describe.each(["drive", "r2", "b2"] as const)("the check of %s", (kind) => {
  beforeEach(async () => PENDING[kind]());

  it("sends, reads back, deletes, then switches the service on", async () => {
    const started = await checkStart(actor, kind);
    if (!started.ok) throw new Error(started.code);
    expect(started.sends.map((s) => [s.from, s.to])).toEqual([
      [0, 5 * 1024 * 1024],
      [5 * 1024 * 1024, TEST_BYTES],
    ]);
    await put(started.sends.slice(0, 1));
    await expect(checkArrived(actor, kind, started.ticket)).resolves.toEqual({
      ok: true,
      received: 5 * 1024 * 1024,
    });
    await put(started.sends.slice(1));
    await expect(checkVerify(actor, kind, started.ticket, hash)).resolves.toEqual({
      ok: true,
      way: "direct",
    });
    expect(boxes()).toHaveLength(1);
    expect(boxes()[0]!.fields).toMatchObject({ way: "direct", account_key: expect.any(String) });
    expect(standIn.state().drive.filter((f) => !f.folder)).toEqual([]);
    expect(standIn.state().buckets.flatMap((b) => b.objects)).toEqual([]);
    expect(standIn.state().r2).toEqual([]);
    // Again, with the keys in use ("Riprova l'invio diretto", "Usalo di nuovo").
    await expect(checkStart(actor, kind)).resolves.toMatchObject({ ok: true });
  });

  it("the result says when a cancelled upload still takes data (SEC-6)", async () => {
    const started = await checkStart(actor, kind);
    if (!started.ok) throw new Error(started.code);
    await put(started.sends);
    if (kind === "drive") standIn.fail({ at: "drive.cancel", status: 500 });
    await expect(checkVerify(actor, kind, started.ticket, hash)).resolves.toMatchObject({
      ok: true,
    });
    const config = boxes()[0]!.fields!.config as Record<string, string>;
    expect(config.cancel).toBe(kind === "drive" ? "accepts" : undefined);
    expect(standIn.state().drive.filter((f) => !f.folder)).toEqual([]);
  });

  it("a file read back different is step 6 and switches nothing on", async () => {
    const started = await checkStart(actor, kind);
    if (!started.ok) throw new Error(started.code);
    await put(started.sends);
    await expect(checkVerify(actor, kind, started.ticket, "0".repeat(64))).resolves.toEqual({
      ok: false,
      code: `${LETTER[kind]}6-HASH`,
    });
    expect(boxes()).toHaveLength(0);
  });

  it("a deletion that does not happen is step 7", async () => {
    const started = await checkStart(actor, kind);
    if (!started.ok) throw new Error(started.code);
    await put(started.sends);
    standIn.fail({ at: `${kind}.delete`, status: 403, reason: "AccessDenied" });
    const result = await checkVerify(actor, kind, started.ticket, hash);
    expect(result).toMatchObject({ ok: false, code: expect.stringMatching(/^[DBR]7-/) });
    expect(boxes()).toHaveLength(0);
  });

  it("an altered ticket, or one of another wedding, opens nothing", async () => {
    const started = await checkStart(actor, kind);
    if (!started.ok) throw new Error(started.code);
    const other = { ...actor, weddingId: "22222222-2222-4222-8222-222222222222" };
    await expect(checkArrived(other, kind, started.ticket)).resolves.toMatchObject({ ok: false });
    await expect(
      checkArrived(actor, kind, started.ticket.slice(0, 40) + "AAAA" + started.ticket.slice(44)),
    ).resolves.toMatchObject({
      ok: false,
      code: expect.stringContaining("SESSIONE"),
    });
  });
});

describe("Backblaze and Cloudflare: the browser reads the test file back", () => {
  async function sent(kind: "r2" | "b2") {
    await PENDING[kind]();
    const started = await checkStart(actor, kind);
    if (!started.ok) throw new Error(started.code);
    await put(started.sends);
    return started.ticket;
  }

  it.each(["r2", "b2"] as const)(
    "%s: the signed address gives the same bytes, then the check goes on",
    async (kind) => {
      const ticket = await sent(kind);
      const opened = await checkRead(actor, kind, ticket);
      if (!opened.ok) throw new Error(opened.code);
      expect(opened.url).not.toContain(STAND_IN.r2.key);
      const read = Buffer.from(await (await fetch(opened.url)).arrayBuffer());
      expect(createHash("sha256").update(read).digest("hex")).toBe(hash);
      await expect(checkVerify(actor, kind, ticket, hash)).resolves.toMatchObject({ ok: true });
    },
  );

  it.each(["r2", "b2"] as const)(
    "%s: given up after the reading, the test file does not stay",
    async (kind) => {
      const ticket = await sent(kind);
      await checkRead(actor, kind, ticket);
      await checkAbandon(actor, kind, ticket);
      expect(standIn.state().r2).toEqual([]);
      expect(standIn.state().buckets.flatMap((b) => b.objects)).toEqual([]);
    },
  );

  it("Cloudflare taking a part of another length is only a note", async () => {
    standIn.set({ r2IgnoresLength: true });
    const ticket = await sent("r2");
    await expect(checkVerify(actor, "r2", ticket, hash)).resolves.toEqual({
      ok: true,
      way: "direct",
      notice: "misura",
    });
    expect(boxes()[0]!.fields!["config"]).toMatchObject({ length: "accepts" });
    expect(standIn.state().r2).toEqual([]);
  });

  it("Cloudflare refusing it leaves no note", async () => {
    const ticket = await sent("r2");
    await expect(checkVerify(actor, "r2", ticket, hash)).resolves.toEqual({
      ok: true,
      way: "direct",
    });
  });
});

describe("Google Drive's two ways and its failures", () => {
  beforeEach(drivePending);

  it("relay: the same file in 4 MiB pieces through our server, then switched on as relay", async () => {
    const direct = await checkStart(actor, "drive");
    if (!direct.ok) throw new Error(direct.code);
    const relay = await checkRelay(actor, "drive", direct.ticket);
    if (!relay.ok) throw new Error(relay.code);
    expect(relay.sends.map((s) => [s.from, s.to, s.url])).toEqual([
      [0, 4 * 1024 * 1024, ""],
      [4 * 1024 * 1024, TEST_BYTES, ""],
    ]);
    for (const send of relay.sends) {
      const piece = data.subarray(send.from, send.to);
      await expect(
        checkPiece(actor, "drive", relay.ticket, send.from, piece),
      ).resolves.toMatchObject({ ok: true, received: send.to });
    }
    await expect(checkVerify(actor, "drive", relay.ticket, hash)).resolves.toEqual({
      ok: true,
      way: "relay",
    });
  });

  it("over the month's budget nothing is passed on", async () => {
    const direct = await checkStart(actor, "drive");
    if (!direct.ok) throw new Error(direct.code);
    const relay = await checkRelay(actor, "drive", direct.ticket);
    if (!relay.ok) throw new Error(relay.code);
    stored.budget = false;
    await expect(
      checkPiece(actor, "drive", relay.ticket, 0, data.subarray(0, 4 * 1024 * 1024)),
    ).resolves.toEqual({ ok: false, code: "D5-429" });
  });

  it("API not enabled is step 2, with no word of Google's in the code", async () => {
    standIn.fail({ at: "drive.about", status: 403, reason: "accessNotConfigured" });
    await expect(checkStart(actor, "drive")).resolves.toEqual({
      ok: false,
      code: "D2-API-SPENTA",
    });
  });

  it("a full account is step 4", async () => {
    standIn.set({ quota: { limit: 1_000_000_000, usage: 100 } });
    await expect(checkStart(actor, "drive")).resolves.toEqual({ ok: false, code: "D4-PIENO" });
  });

  it("before the consent there is nothing to check", async () => {
    stored.row = null;
    await savePending(actor, "drive", { clientId: "a", clientSecret: "b" });
    await expect(checkStart(actor, "drive")).resolves.toEqual({ ok: false, code: "nothing" });
  });
});
