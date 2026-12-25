import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { DEVICE_COOKIE } = await import("./contract");
const { deviceCookie, deviceHash, newDevice, photoIpKey, readDeviceCookie } =
  await import("./device");
const { openOauthCookie, openStorageSecret, sealOauthCookie, sealStorageSecret } =
  await import("./service-store");
const { originalUrl, previewUrl, readTicket, sealTicket } = await import("./tickets");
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
