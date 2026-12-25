import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The gate of `/foto/{token}` (FEAT-2026-035), and that it touches no other path. Guards: the real ones. */
const getClaims = vi.fn();
vi.mock("@supabase/ssr", () => ({ createServerClient: vi.fn(() => ({ auth: { getClaims } })) }));
const rsvp = { rsvpGate: vi.fn(), rsvpLoadPage: vi.fn() };
vi.mock("@/features/rsvp/public-rpc", () => rsvp);
const photo = { photoGate: vi.fn(), photoPage: vi.fn() };
vi.mock("@/features/photos/public-rpc", () => photo);
vi.mock("server-only", () => ({}));

const { proxy } = await import("./proxy");

const TOKEN = "a".repeat(43);
const get = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  proxy(new NextRequest(new URL(path, "http://localhost:3000"), init));
const theme = (response: Response) => response.headers.get("x-middleware-request-x-r2y-theme");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54421");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fake");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_fake");
  getClaims.mockReset().mockResolvedValue({ data: null, error: null });
  rsvp.rsvpGate.mockReset();
  photo.photoGate
    .mockReset()
    .mockResolvedValue({ blocked: false, retryAfterSeconds: 0, themeId: "giardino" });
  photo.photoPage.mockReset().mockResolvedValue({ state: "neutral" });
});

describe("proxy: the guests' photo page", () => {
  it("lets a working address through without a session, with its theme, same-origin and no-store", async () => {
    const response = await get(`/foto/${TOKEN}`);
    expect(response.headers.get("location")).toBeNull();
    expect(theme(response)).toBe("giardino");
    expect(response.headers.get("referrer-policy")).toBe("same-origin");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(photo.photoPage).not.toHaveBeenCalled();
    expect(rsvp.rsvpGate).not.toHaveBeenCalled();
  });

  it("answers the neutral 404 to a dead address, counted once by the page function", async () => {
    photo.photoGate.mockResolvedValue({ blocked: false, retryAfterSeconds: 0, themeId: null });
    const response = await get(`/foto/${TOKEN}`);
    expect(response.status).toBe(404);
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(photo.photoPage).toHaveBeenCalledOnce();
  });

  it.each(["/foto/abc", "/foto/%zz"])(
    "%s: neutral 404 without asking the database",
    async (path) => {
      expect((await get(path)).status).toBe(404);
      expect(photo.photoGate).not.toHaveBeenCalled();
    },
  );

  it("answers 429 to a blocked IP", async () => {
    photo.photoGate.mockResolvedValue({ blocked: true, retryAfterSeconds: 60, themeId: null });
    const response = await get(`/foto/${TOKEN}`);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
  });

  it("never takes a theme from the client, and goes on when the database does not answer", async () => {
    photo.photoGate.mockResolvedValue(null);
    const response = await get(`/foto/${TOKEN}`, { headers: { "x-r2y-theme": "giardino" } });
    expect(response.status).toBe(200);
    expect(theme(response)).toBeNull();
  });

  it("does not gate other paths, and keeps the private ones private", async () => {
    for (const path of ["/invitati/foto", "/altro/foto-ospiti", "/fotografie"]) {
      const response = await get(path);
      expect(response.headers.get("location"), path).toBe("http://localhost:3000/accesso");
    }
    expect(photo.photoGate).not.toHaveBeenCalled();
  });
});
