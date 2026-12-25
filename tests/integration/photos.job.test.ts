import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createWedding, stackEnv, type TestWedding } from "../support/supabase";
import { divert, STAND_IN, startStandIn, type StandIn } from "../support/storage-stand-in/server";
import { GET } from "@/app/api/cron/foto/route";
import {
  reportPhotoService,
  savePhotoService,
  sealStorageSecret,
} from "@/features/photos/service-store";
import { setUpDrive } from "@/lib/storage";

/**
 * FEAT-2026-035 T9: the daily job of the guest photos through its route, on the local database and
 * the storage stand-in. All names are invented. The sweep is kept to this test's wedding, so that it
 * does not empty what others left in the shared local database.
 */
const only = vi.hoisted(() => ({ weddingId: "" }));
vi.mock("@/features/photos/removal", async (original) => {
  const real = await original<typeof import("@/features/photos/removal")>();
  return {
    ...real,
    removeBatch: (input: Parameters<typeof real.removeBatch>[0]) =>
      real.removeBatch({ ...input, weddingId: only.weddingId }),
  };
});

const SECRET = "integration-cron-secret-0123456789";
const realFetch = globalThis.fetch;
let standIn: StandIn;

beforeAll(async () => {
  const env = stackEnv();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", env.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", env.publishableKey);
  vi.stubEnv("SUPABASE_SECRET_KEY", env.secretKey);
  vi.stubEnv("CRON_SECRET", SECRET);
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

async function connected(): Promise<{ w: TestWedding; id: string; version: number }> {
  const w = await createWedding();
  only.weddingId = w.weddingId;
  const { clientId, clientSecret, refreshToken } = STAND_IN.drive;
  const secret = { clientId, clientSecret, refreshToken };
  const { config, account } = await setUpDrive(secret);
  const saved = await savePhotoService({
    actorId: w.founder.id,
    kind: "drive",
    action: "activate",
    fields: {
      account_key: createHash("sha256").update(account).digest("hex"),
      config,
      way: "direct",
      space_limit: 1,
      space_used: 0,
    },
    box: sealStorageSecret(secret, w.weddingId, "drive"),
  });
  return { w, ...saved };
}

const service = async (w: TestWedding) =>
  (await w.founderClient.from("photo_services").select("failed_code, space_limit").single()).data;

async function run() {
  const response = await GET(
    new Request("http://localhost/api/cron/foto", {
      headers: { authorization: `Bearer ${SECRET}` },
    }),
  );
  expect(response.status).toBe(200);
  return response.json();
}

describe("daily job of the guest photos", () => {
  it("a service that had refused and now answers takes files again, with its space saved", async () => {
    const { w, id, version } = await connected();
    expect(await reportPhotoService(id, version, "D5-403")).toBe(true);

    expect(await run()).toMatchObject({ ok: true, answered: 1, silent: 0, removed: 0 });
    const after = await service(w);
    expect(after?.failed_code).toBeNull();
    expect(after?.space_limit).toBeGreaterThan(1);
    // Twice in a row does no harm.
    expect(await run()).toMatchObject({ ok: true, answered: 1 });
  });

  it("a service that refuses is noted with a code, and the job still ends well", async () => {
    const { w } = await connected();
    standIn.fail({ at: "drive.about", status: 403, reason: "accessNotConfigured" });
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(await run()).toMatchObject({ ok: true, answered: 0, silent: 1 });
    expect((await service(w))?.failed_code).toBe("D4-API-SPENTA");
    vi.restoreAllMocks();
  });

  it("with nothing connected does nothing", async () => {
    only.weddingId = (await createWedding()).weddingId;
    expect(await run()).toEqual({
      ok: true,
      removed: 0,
      failed: 0,
      left: 0,
      answered: 0,
      silent: 0,
      cut: false,
    });
  });
});
