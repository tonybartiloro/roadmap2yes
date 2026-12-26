import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  addGuest,
  addGuestGroup,
  addRsvpLink,
  chooseDate,
  romeDate,
  seedWedding,
  submitRsvp,
} from "../../e2e/support/seed";
import { divert, STAND_IN, startStandIn, type StandIn } from "../support/storage-stand-in/server";
import { stackEnv } from "../support/supabase";
import { POST as carico } from "@/app/(public)/foto/dati/carico/route";
import { loadPhotosCard } from "@/features/photos/link/load";
import { savePhotoService, sealStorageSecret } from "@/features/photos/service-store";
import { loadPhotoPage } from "@/features/photos/uploads";
import { setUpDrive } from "@/lib/storage";

/**
 * FEAT-2026-035 G9: the personal link from the card to "Chi sei?", through our code on the local database.
 * Invented data only.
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
    return /googleapis\.com$/.test(new URL(url).hostname)
      ? realFetch(divert(url, standIn.origin), init)
      : realFetch(input, init);
  });
});
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await standIn.close();
});

describe("personal link (AC12)", () => {
  it("card, the people with a yes, this phone becomes one of them", async () => {
    const w = await seedWedding({
      templateTasks: false,
      scenarios: [{ kind: "fixed", date_from: romeDate(0) }],
    });
    await chooseDate(w);
    const group = await addGuestGroup(w, "Famiglia di prova");
    const anna = await addGuest(w, { firstName: "Anna", groupId: group });
    const luca = await addGuest(w, { firstName: "Luca", groupId: group });
    const link = await addRsvpLink(w, { groupId: group });
    const now = new Date();
    // the switch needs a space: Google Drive, answered by the stand-in
    const { clientId, clientSecret, refreshToken } = STAND_IN.drive;
    const secret = { clientId, clientSecret, refreshToken };
    const { config, account } = await setUpDrive(secret);
    await savePhotoService({
      actorId: w.wedding.founder.id,
      kind: "drive",
      action: "activate",
      fields: {
        account_key: createHash("sha256").update(account).digest("hex"),
        config,
        way: "direct",
        space_limit: 16_000_000_000,
        space_used: 0,
      },
      box: sealStorageSecret(secret, w.weddingId, "drive"),
    });
    const load = () =>
      loadPhotosCard({
        token: link.token,
        people: [{ status: "yes" } as never],
        now,
      });

    expect(await load()).toBeNull(); // the feature is off
    const saved = await (
      w.wedding.founderClient.rpc as never as (
        name: string,
        args: object,
      ) => Promise<{ error: unknown }>
    ).call(w.wedding.founderClient, "photo_settings_save", {
      p_version: null,
      p_fields: { enabled: true },
    });
    expect(saved.error).toBeNull();
    expect(await load()).toBeNull(); // nobody said yes yet
    await submitRsvp(link, [
      { id: anna, status: "yes" },
      { id: luca, status: "no" },
    ]);
    expect(await load()).toEqual({
      text: "Mandaci le foto della giornata.",
      button: { label: "Carica le foto", href: `/foto/${link.token}` },
      open: true,
    });

    const guest = { token: link.token, ip: null, device: null, now };
    const first = await loadPhotoPage(guest);
    expect(first).toMatchObject({
      state: "ok",
      page: { via: "link", people: [{ id: anna, name: "Anna" }], me: null },
    });

    const choose = (person: string) =>
      carico(
        new Request(`${SITE}/foto/dati/carico`, {
          method: "POST",
          headers: { origin: SITE },
          body: JSON.stringify({ op: "choose", token: link.token, person, notice: true }),
        }),
      );
    expect(await (await choose(luca)).json()).toEqual({ ok: false, reason: "no_name" });
    const chosen = await choose(anna);
    expect(await chosen.json()).toEqual({ ok: true, name: "Anna", blocked: false });
    const cookie = /r2y-foto=([^;]+)/.exec(chosen.headers.get("set-cookie") ?? "")?.[1];
    expect(cookie).toBeTruthy();
    expect(await loadPhotoPage({ ...guest, device: cookie! })).toMatchObject({
      page: { me: { name: "Anna", notice: true } },
    });
  });
});
