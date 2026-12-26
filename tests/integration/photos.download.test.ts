import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "../acceptance/support/sql";
import { divert, STAND_IN, startStandIn, type StandIn } from "../support/storage-stand-in/server";
import {
  addPartnerB,
  anonClient,
  createWedding,
  stackEnv,
  type TestClient,
  type TestWedding,
} from "../support/supabase";
import { downloadBatch } from "@/features/photos/download/actions";
import { loadDownload } from "@/features/photos/download/data";
import { savePhotoService, sealStorageSecret } from "@/features/photos/service-store";
import { setUpB2, setUpDrive } from "@/lib/storage";

/**
 * FEAT-2026-035 H5: "Scarica tutto" (AC14), the page's reading and its action, on the local database and the
 * storage stand-in. All names and files are invented.
 */
const state = vi.hoisted(() => ({
  client: null as unknown,
  opened: [] as string[],
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("@/features/photos/service-store", async (original) => {
  const real = await original<typeof import("@/features/photos/service-store")>();
  return {
    ...real,
    openPhotoStorage: (id: string) => {
      state.opened.push(id);
      return real.openPhotoStorage(id);
    },
  };
});

const SITE = "https://sito.example.test";
const realFetch = globalThis.fetch;
let standIn: StandIn;
const logged: string[] = [];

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
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logged.push(args.join(" ")));
  }
});
afterAll(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await standIn.close();
});
beforeEach(() => {
  standIn.reset();
  state.opened.length = 0;
  logged.length = 0;
});

const sha = (value: string) => createHash("sha256").update(value).digest("hex");

async function connect(w: TestWedding, kind: "drive" | "b2"): Promise<string> {
  const { clientId, clientSecret, refreshToken } = STAND_IN.drive;
  const made =
    kind === "drive"
      ? await setUpDrive({ clientId, clientSecret, refreshToken }).then((r) => ({
          ...r,
          secret: { clientId, clientSecret, refreshToken },
        }))
      : await setUpB2(STAND_IN.b2.master, SITE);
  const saved = await savePhotoService({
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
  return saved.id;
}

/** A file that arrived, written straight in the database: the upload is proved elsewhere. */
function stored(
  w: TestWedding,
  service: string,
  guest: string,
  over: { state?: string; trial?: boolean; bytes?: number } = {},
): string {
  const uploader = randomUUID();
  const id = randomUUID();
  const trial = over.trial ?? false;
  sql(`insert into public.photo_uploaders (id, wedding_id, name, trial, device_hash)
       values ('${uploader}', '${w.weddingId}', '${guest.replaceAll("'", "''")}', ${trial}, '\\x${sha(uploader)}')`);
  sql(`insert into public.photos (id, wedding_id, uploader_id, service_id, state, trial, kind, mime,
         declared_bytes, real_bytes, fingerprint, remote_ref, finished_at, created_at)
       values ('${id}', '${w.weddingId}', '${uploader}', '${service}', '${over.state ?? "ready"}', ${trial},
         'photo', 'image/jpeg', ${over.bytes ?? 1000}, ${over.bytes ?? 1000}, '${sha(id)}',
         'ref-${id}', now(), '2027-06-12T16:40:00Z')`);
  return id;
}

async function world() {
  const w = await createWedding();
  const drive = await connect(w, "drive");
  const b2 = await connect(w, "b2");
  state.client = w.founderClient;
  return { w, drive, b2 };
}

const page = (w: TestWedding, client: TestClient = w.founderClient) =>
  loadDownload(client, w.weddingId);

describe("Scarica tutto (AC14)", () => {
  it("counts the arrived files, hidden ones too, never a trial, and names them", async () => {
    const { w, drive, b2 } = await world();
    stored(w, drive, "Anna", { bytes: 2000 });
    stored(w, b2, "Zoë d'Este", { state: "hidden" });
    stored(w, b2, "Prova", { trial: true });
    stored(w, b2, "Uscente", { state: "deleting" });
    const found = await page(w);
    expect(found.files.map((f) => [f.space, f.bytes])).toEqual([
      ["drive", 2000],
      ["b2", 1000],
    ]);
    expect(found.files[0]!.name).toMatch(/^2027-06-12_18-40_Anna_\d{4,}\.jpg$/);
    expect(found.files[1]!.name).toMatch(/^2027-06-12_18-40_Zoë-d-Este_\d{4,}\.jpg$/);
    expect(found).toMatchObject({ hidden: 1, left: 0 });
    expect(found.driveUrl).toMatch(/^https:\/\/drive\.google\.com\/drive\/folders\//);
    // the page holds no address and no key
    expect(JSON.stringify(found)).not.toMatch(/ref-|finto-access|X-Amz/);

    const version = await w.founderClient
      .from("photo_services")
      .select("version")
      .eq("kind", "drive")
      .single();
    const off = await w.founderClient.rpc("photo_service_disconnect", {
      p_kind: "drive",
      p_version: version.data!.version,
    });
    expect(off.error).toBeNull();
    expect(await page(w)).toMatchObject({ left: 1, driveUrl: null });
  });

  it("gives where to read each file: a signed address for Backblaze, a key for Drive", async () => {
    const { w, drive, b2 } = await world();
    const inDrive = stored(w, drive, "Anna");
    const inB2 = stored(w, b2, "Luca");
    const entries = (await downloadBatch([inB2, inDrive]))!;
    expect(entries.map((e) => e.id)).toEqual([inB2, inDrive]);
    const [far, google] = entries;
    if (!("url" in far!) || !("url" in google!)) throw new Error("no address");
    expect(new URL(far.url).hostname).toMatch(/backblazeb2\.com$/);
    expect(far.url).toContain("X-Amz-Expires=3600");
    expect(far.headers).toBeUndefined();
    expect(google.url).toContain(`/drive/v3/files/ref-${inDrive}?alt=media`);
    expect(google.headers!["authorization"]).toMatch(/^Bearer finto-access-/);
    expect(google.url).not.toContain("finto-access");
    expect(logged.join("\n")).toBe("");
  });

  it("opens no space that has nothing to give: no key of Google", async () => {
    const { w, drive, b2 } = await world();
    stored(w, drive, "Anna");
    const inB2 = stored(w, b2, "Luca");
    await downloadBatch([inB2]);
    expect(state.opened).toEqual([b2]);
  });

  it("gives nothing of a trial, of a file going away, or of another wedding", async () => {
    const other = await world();
    const theirs = stored(other.w, other.drive, "Altrui");
    const { w, drive } = await world();
    const trial = stored(w, drive, "Prova", { trial: true });
    const going = stored(w, drive, "Uscente", { state: "deleting" });
    const entries = (await downloadBatch([theirs, trial, going]))!;
    expect(entries.every((e) => !("url" in e))).toBe(true);
    expect(state.opened).toEqual([]);
  });

  it("refuses who cannot write, and who is not signed in", async () => {
    const { w, drive } = await world();
    const id = stored(w, drive, "Anna");
    const partner = await addPartnerB(w);
    // Both partners write today: a reader is one the database says no to.
    state.client = new Proxy(partner.client, {
      get: (target, key) =>
        key === "rpc"
          ? () => Promise.resolve({ data: false, error: null })
          : Reflect.get(target, key),
    });
    expect(await downloadBatch([id])).toEqual([{ id, reason: "Serve il permesso di modifica" }]);
    state.client = anonClient();
    const anonymous = await downloadBatch([id]);
    expect(anonymous === null || anonymous.every((e) => !("url" in e))).toBe(true);
    expect(state.opened).toEqual([]);
  });

  it("answers at most 20 ids, and only ids", async () => {
    const { w, drive } = await world();
    const id = stored(w, drive, "Anna");
    expect(await downloadBatch(Array.from({ length: 21 }, () => id))).toBeNull();
    expect(await downloadBatch([])).toBeNull();
    expect(await downloadBatch(["x' or 1=1"])).toBeNull();
    expect(await downloadBatch("x" as unknown as string[])).toBeNull();
    expect(state.opened).toEqual([]);
  });

  it("says a space that does not answer in our words, with no key anywhere", async () => {
    const { w, drive } = await world();
    const id = stored(w, drive, "Anna");
    // the consent no longer holds: a key that Google refuses
    const { clientId, clientSecret } = STAND_IN.drive;
    const secret = { clientId, clientSecret, refreshToken: "finto-consenso-scaduto" };
    const { account, config } = await setUpDrive({
      clientId,
      clientSecret,
      refreshToken: STAND_IN.drive.refreshToken,
    });
    await savePhotoService({
      actorId: w.founder.id,
      kind: "drive",
      action: "activate",
      fields: {
        account_key: sha(account),
        config,
        way: "direct",
        space_used: 0,
      },
      box: sealStorageSecret(secret, w.weddingId, "drive"),
    });
    const entries = await downloadBatch([id]);
    expect(entries).toEqual([{ id, reason: "Lo spazio online non risponde" }]);
    expect(logged.join("\n")).not.toMatch(/consenso|finto-refresh|finto-access|client-secret/);
  });
});
