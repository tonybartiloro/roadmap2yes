import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { DEVICE_COOKIE } = await import("./contract");
const { deviceCookie, deviceHash, newDevice, photoIpKey, readDeviceCookie } =
  await import("./device");
const { openOauthCookie, openStorageSecret, sealOauthCookie, sealStorageSecret } =
  await import("./service-store");
const {
  originalUrl,
  previewUrl,
  readSharedTicket,
  readTicket,
  sealTicket,
  sharedPreviewUrl,
  videoPieceUrls,
} = await import("./tickets");
const { VIDEO_PIECE_BYTES, VIDEO_PIECES_MAX_BYTES } = await import("./contract");
const { joinPieces } = await import("./public/video-pieces");
const {
  byDay,
  closedGalleryText,
  countText,
  dayOf,
  dayTitle,
  durationText,
  lastGalleryDay,
  seenByText,
  untilChoices,
  whenText,
} = await import("@/domain/photos");
const { derivePhotoToken, isPhotoTokenShape, newPhotoAddress } = await import("./tokens");

const ID = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
const OTHER = "6fa459ea-ee8a-4ca4-894e-db77e160355e";
const NOW = new Date("2027-06-12T18:10:00Z");
const HOUR = 3600_000;

describe("addresses", () => {
  it("derives a 43 character token, different for the QR and the trial of the same id", () => {
    const qr = derivePhotoToken("s".repeat(32), "qr", ID);
    expect(isPhotoTokenShape(qr)).toBe(true);
    expect(derivePhotoToken("s".repeat(32), "trial", ID)).not.toBe(qr);
  });

  it("gives what the database stores (a hash, never the token) with the address to show", () => {
    const made = newPhotoAddress("qr", {
      NEXT_PUBLIC_SITE_URL: "https://sito.example.test",
      RSVP_LINK_SECRET: "s".repeat(32),
    });
    expect(made.url).toMatch(/^https:\/\/sito\.example\.test\/foto\/[A-Za-z0-9_-]{43}$/);
    expect(made.hash).toMatch(/^\\x[0-9a-f]{64}$/);
    expect(made.hash).not.toContain(made.url.split("/").pop()!);
  });
});

describe("tickets", () => {
  it("opens only for its purpose, until it expires", () => {
    const ticket = sealTicket("u", ID, NOW);
    expect(readTicket(ticket, ["u"], NOW)).toEqual({ purpose: "u", id: ID });
    expect(readTicket(ticket, ["o", "s", "m"], NOW)).toBeNull();
    expect(readTicket(ticket, ["u"], new Date(NOW.getTime() + 24 * HOUR))).not.toBeNull();
    expect(readTicket(ticket, ["u"], new Date(NOW.getTime() + 25 * HOUR))).toBeNull();
    const view = sealTicket("o", ID, NOW);
    expect(readTicket(view, ["o"], new Date(NOW.getTime() + 13 * HOUR))).toBeNull();
  });

  it("refuses anything altered or of another file", () => {
    const ticket = sealTicket("s", ID, NOW);
    const [p, , exp, mac] = ticket.split("~");
    for (const forged of [
      `${p}~${OTHER}~${exp}~${mac}`,
      `m~${ID}~${exp}~${mac}`,
      `${p}~${ID}~${Number(exp) + 3600}~${mac}`,
      `${ticket}~x`,
      ticket.slice(0, -1),
      "",
    ]) {
      expect(readTicket(forged, ["s", "m"], NOW), forged).toBeNull();
    }
  });

  it("builds addresses under /foto/dati", () => {
    expect(previewUrl(ID, "m", NOW)).toMatch(/^\/foto\/dati\/m\/m~.+\.jpg$/);
    expect(originalUrl(ID, NOW, { download: true })).toMatch(/^\/foto\/dati\/o\/o~.+\?scarica=1$/);
  });
});

describe("phone and address of a guest", () => {
  it("keeps only the hash of the cookie", () => {
    const value = newDevice();
    expect(deviceHash(value)).toMatch(/^\\x[0-9a-f]{64}$/);
    expect(deviceHash("short")).toBeNull();
    expect(readDeviceCookie(`a=1; ${DEVICE_COOKIE}=${value}; b=2`)).toBe(value);
    expect(readDeviceCookie(`${DEVICE_COOKIE}=<script>`)).toBeNull();
    expect(deviceCookie(value, true)).toBe(
      `${DEVICE_COOKIE}=${value}; Path=/foto; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure`,
    );
  });

  it("keys the IP with its own context", () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_fake");
    expect(photoIpKey(null)).toBeNull();
    expect(photoIpKey("192.0.2.7")).toMatch(/^\\x[0-9a-f]{64}$/);
    expect(photoIpKey("2001:db8:1:2::1")).toBe(photoIpKey("2001:db8:1:2::ffff"));
    vi.unstubAllEnvs();
  });
});

describe("sealed values", () => {
  it("a storage box opens only for its wedding and service", () => {
    const box = sealStorageSecret({ keyId: "finto", key: "finta" }, ID, "b2").toString("base64");
    expect(openStorageSecret(box, ID, "b2")).toEqual({ keyId: "finto", key: "finta" });
    expect(() => openStorageSecret(box, OTHER, "b2")).toThrow("secret_unreadable");
    expect(() => openStorageSecret(box, ID, "drive")).toThrow("secret_unreadable");
  });

  it("the consent cookie lasts ten minutes and is not taken for a key box", () => {
    const data = { state: "s".repeat(32), verifier: "v".repeat(64) };
    const cookie = sealOauthCookie(data, ID, NOW);
    expect(openOauthCookie(cookie, ID, NOW)).toEqual(data);
    expect(openOauthCookie(cookie, OTHER, NOW)).toBeNull();
    expect(openOauthCookie(cookie, ID, new Date(NOW.getTime() + 11 * 60_000))).toBeNull();
    const box = sealStorageSecret({ keyId: "a", key: "b" }, ID, "drive").toString("base64url");
    expect(openOauthCookie(box, ID, NOW)).toBeNull();
  });
});

describe("shared addresses of the gallery", () => {
  const at = (time: string) => new Date(`2027-06-12T${time}Z`);
  const next = (time: string) => new Date(`2027-06-13T${time}Z`);

  it("are the same for everybody from 04:00 UTC to the next 04:00", () => {
    const morning = sharedPreviewUrl(ID, "s", at("04:00:00"));
    expect(morning).toMatch(/^\/foto\/dati\/g\/ps~[^/]+\.jpg$/);
    expect(sharedPreviewUrl(ID, "s", at("23:59:59"))).toBe(morning);
    expect(sharedPreviewUrl(ID, "s", next("03:59:59"))).toBe(morning);
    expect(sharedPreviewUrl(ID, "s", next("04:00:00"))).not.toBe(morning);
    expect(sharedPreviewUrl(ID, "s", at("03:59:59"))).not.toBe(morning);
    expect(sharedPreviewUrl(ID, "m", at("04:00:00"))).toMatch(/\/pm~/);
    expect(sharedPreviewUrl(OTHER, "s", at("04:00:00"))).not.toBe(morning);
  });

  it("end at 06:00 UTC, and never stay in a cache longer than they live", () => {
    const ticket = sealTicket("ps", ID, at("04:00:00"));
    expect(readSharedTicket(ticket, ["ps", "pm"], at("04:00:00"))).toEqual({
      purpose: "ps",
      id: ID,
      maxAge: 26 * 3600,
    });
    expect(readSharedTicket(ticket, ["ps"], next("05:59:58.500"))?.maxAge).toBe(1);
    expect(readSharedTicket(ticket, ["ps"], next("06:00:00"))).toBeNull();
    const late = sealTicket("pm", ID, next("03:59:00"));
    expect(readSharedTicket(late, ["pm"], next("03:59:00"))?.maxAge).toBe(2 * 3600 + 60);
  });

  it("do not open the private routes, nor the other way round", () => {
    const shared = sealTicket("ps", ID, NOW);
    expect(readTicket(shared, ["s", "m", "gs", "gm"], NOW)).toBeNull();
    expect(readSharedTicket(shared, ["pv"], NOW)).toBeNull();
    for (const purpose of ["s", "gs", "o"] as const) {
      expect(readSharedTicket(sealTicket(purpose, ID, NOW), ["ps", "pm", "pv"], NOW)).toBeNull();
    }
    const [p, id, exp, mac] = shared.split("~");
    expect(readSharedTicket(`${p}~${id}~0${exp}~${mac}`, ["ps"], NOW)).toBeNull();
  });

  it("gives one address per piece of a video", () => {
    const urls = videoPieceUrls(ID, 2 * VIDEO_PIECE_BYTES + 1, NOW);
    expect(urls).toHaveLength(3);
    urls.forEach((url, n) => expect(url).toMatch(new RegExp(`^/foto/dati/v/pv~[^/]+/${n}$`)));
    expect(videoPieceUrls(ID, VIDEO_PIECE_BYTES, NOW)).toHaveLength(1);
  });
});

describe("joining the pieces of a video", () => {
  const LAST = 3;
  const bytes = 4 * VIDEO_PIECE_BYTES + LAST;
  const pieces = ["0", "1", "2", "3", "4"];
  const video = { pieces, bytes, mime: "video/mp4" };
  const full = new Uint8Array(VIDEO_PIECE_BYTES);
  const piece = (n: number) => new Response(n === 4 ? full.slice(0, LAST) : full);
  const server = (answer: (n: number) => Response = piece) =>
    vi.fn(async (url: string | URL | Request) => answer(Number(url)));

  it("joins them in order, three at a time, telling how far it is", async () => {
    let flying = 0;
    let most = 0;
    const seen: number[] = [];
    const fetch = vi.fn(async (url: string | URL | Request) => {
      most = Math.max(most, ++flying);
      await new Promise((done) => setTimeout(done, 5 - Number(url)));
      flying--;
      return piece(Number(url));
    });
    const result = await joinPieces(video, { fetch, onProgress: (p) => seen.push(p) });
    expect(result.ok && result.blob.size).toBe(bytes);
    expect(result.ok && result.blob.type).toBe("video/mp4");
    expect(most).toBe(3);
    expect(seen.at(-1)).toBe(100);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });

  it("gives up on a missing piece, without asking for the rest", async () => {
    const fetch = server((n) => (n === 1 ? new Response(null, { status: 404 }) : piece(n)));
    expect(await joinPieces(video, { fetch })).toEqual({ ok: false, reason: "unavailable" });
    expect(fetch.mock.calls.length).toBeLessThan(pieces.length);
    const offline = vi.fn(async () => Promise.reject(new TypeError("network")));
    expect(await joinPieces(video, { fetch: offline })).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("refuses a piece, or a promise, of the wrong size", async () => {
    const short = server((n) => (n === 0 ? new Response(full.slice(1)) : piece(n)));
    expect(await joinPieces(video, { fetch: short })).toEqual({ ok: false, reason: "size" });
    const fetch = server();
    for (const wrong of [
      { ...video, pieces: pieces.slice(1) },
      { ...video, bytes: 0, pieces: [] },
      { ...video, bytes: VIDEO_PIECES_MAX_BYTES + 1 },
    ]) {
      expect(await joinPieces(wrong, { fetch })).toEqual({ ok: false, reason: "size" });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stops when the person says so, downloads included", async () => {
    const before = new AbortController();
    before.abort();
    const none = server();
    expect(await joinPieces(video, { fetch: none, signal: before.signal })).toEqual({
      ok: false,
      reason: "stopped",
    });
    expect(none).not.toHaveBeenCalled();

    const during = new AbortController();
    const signals: AbortSignal[] = [];
    const hanging = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
      signals.push(init!.signal!);
      return new Promise<Response>((_, reject) =>
        init!.signal!.addEventListener("abort", () => reject(new Error("aborted"))),
      );
    });
    const running = joinPieces(video, { fetch: hanging, signal: during.signal });
    during.abort();
    expect(await running).toEqual({ ok: false, reason: "stopped" });
    expect(hanging).toHaveBeenCalledTimes(3);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });
});

describe("days and words of the gallery", () => {
  it("uses the days of Rome", () => {
    expect(dayOf("2027-06-12T22:30:00Z")).toBe("2027-06-13");
    expect(dayTitle("2027-06-12")).toBe("Sabato 12 giugno");
    expect(whenText("2027-06-12T19:42:00Z")).toBe("sabato 12 giugno, 21:42");
    const files = ["2027-06-12T22:30:00Z", "2027-06-12T19:00:00Z", "2027-06-12T08:00:00Z"].map(
      (at) => ({ at }),
    );
    expect(byDay(files).map((d) => [d.title, d.files.length])).toEqual([
      ["Domenica 13 giugno", 1],
      ["Sabato 12 giugno", 2],
    ]);
  });

  it("counts and times", () => {
    expect(countText(248, 12)).toBe("248 foto e 12 video");
    expect(countText(1, 0)).toBe("1 foto");
    expect(countText(0, 1)).toBe("1 video");
    expect(countText(0, 0)).toBe("");
    expect(durationText(18_200)).toBe("0:18");
    expect(durationText(725_000)).toBe("12:05");
  });

  it("offers four ends after the wedding, clamped to the month", () => {
    expect(untilChoices("2027-06-12").map((c) => c.day)).toEqual([
      "2027-07-12",
      "2027-09-12",
      "2027-12-12",
      "2028-06-12",
    ]);
    expect(untilChoices("2027-11-30")[1]?.day).toBe("2028-02-29");
  });

  it("shows until the end of the uploads or later, never beyond a year", () => {
    const base = { wedding: "2027-06-12", closesOn: "2027-07-12" };
    expect(lastGalleryDay({ ...base, guestsUntil: null })).toBe("2027-07-12");
    expect(lastGalleryDay({ ...base, guestsUntil: "2027-07-01" })).toBe("2027-07-12");
    expect(lastGalleryDay({ ...base, guestsUntil: "2027-09-12" })).toBe("2027-09-12");
    expect(lastGalleryDay({ ...base, guestsUntil: "2030-01-01" })).toBe("2028-06-12");
    expect(seenByText("2027-07-12")).toContain("fino al 12 luglio. Gli sposi");
    expect(closedGalleryText("2027-09-08")).toBe("Puoi guardare le foto fino all'8 settembre.");
  });
});
