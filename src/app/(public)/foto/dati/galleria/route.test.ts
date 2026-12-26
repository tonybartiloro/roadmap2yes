// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const gallery = vi.hoisted(() => ({ list: vi.fn(), play: vi.fn(), report: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/features/photos/gallery", () => ({
  listGallery: gallery.list,
  playVideo: gallery.play,
  reportFile: gallery.report,
}));

import { DEVICE_COOKIE } from "@/features/photos/contract";
import { newDevice } from "@/features/photos/device";
import { POST } from "./route";

const SITE = "https://sito.example.test";
const ask = (cookie = "") =>
  POST(
    new Request(`${SITE}/foto/dati/galleria`, {
      method: "POST",
      headers: { origin: SITE, host: "sito.example.test", cookie },
      body: JSON.stringify({ op: "list", token: "A".repeat(43), mine: false }),
    }),
  );

beforeEach(() => gallery.list.mockResolvedValue({ ok: true, files: [] }));

/** SEC2-2: a phone that only looks gets a cookie, so that its calls and videos are counted as its own. */
describe("the list gives a phone without a cookie one", () => {
  it("the first time", async () => {
    expect((await ask()).headers.get("set-cookie")).toMatch(
      new RegExp(`^${DEVICE_COOKIE}=[\\w-]{43}; Path=/foto;.*HttpOnly.*Secure$`),
    );
  });

  it("not to who has one, and not on a refusal", async () => {
    expect((await ask(`${DEVICE_COOKIE}=${newDevice()}`)).headers.get("set-cookie")).toBeNull();
    gallery.list.mockResolvedValue({ ok: false, reason: "busy" });
    expect((await ask()).headers.get("set-cookie")).toBeNull();
  });
});
