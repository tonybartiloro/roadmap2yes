// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => ({ take: vi.fn(), giveBack: vi.fn(), play: vi.fn(), list: vi.fn() }));
const open = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("./public-rpc", () => ({
  photoGallery: rpc.list,
  photoGalleryGiveBack: rpc.giveBack,
  photoGalleryTake: rpc.take,
  photoPlay: rpc.play,
  photoReport: vi.fn(),
}));
vi.mock("@/features/photos/service-store", () => ({
  openPhotoStorage: open,
  noteStorageFailure: vi.fn(),
}));

import { deviceHash, newDevice } from "./device";
import { listGallery, playVideo, sharedBytes } from "./gallery";

const NOW = new Date("2031-06-12T16:00:00Z");
const ID = "11111111-1111-4111-8111-111111111111";
const taken = { ok: true, serviceId: "s", ref: "r", mime: "image/jpeg", bytes: 3, start: 0 };

beforeEach(() => {
  vi.resetAllMocks();
  rpc.take.mockResolvedValue({ ...taken, total: 3 });
});

describe("a run of a shared address (SEC2-8)", () => {
  const read = vi.fn();
  const storage = () => open.mockResolvedValue({ storage: { read }, service: {} });

  it("is kept when the bytes arrive", async () => {
    storage();
    read.mockResolvedValue(new Response("abc"));
    expect(await sharedBytes(ID, "s", 0, NOW)).toMatchObject({ ok: true });
    expect(rpc.giveBack).not.toHaveBeenCalled();
  });

  it.each([
    ["the service fails", () => read.mockRejectedValue(new Error("limit")), 502],
    ["the answer is short", () => read.mockResolvedValue(new Response("ab")), 502],
  ])("is given back when %s", async (_, arrange, status) => {
    storage();
    arrange();
    expect(await sharedBytes(ID, "piece", 2, NOW)).toEqual({ ok: false, status });
    expect(rpc.giveBack).toHaveBeenCalledExactlyOnceWith(ID, "piece", 2, NOW);
  });

  it("is given back when the service cannot be opened", async () => {
    open.mockRejectedValue(new Error("off"));
    expect(await sharedBytes(ID, "m", 0, NOW)).toEqual({ ok: false, status: 404 });
    expect(rpc.giveBack).toHaveBeenCalledExactlyOnceWith(ID, "m", 0, NOW);
  });
});

describe("too many calls (SEC2-2)", () => {
  const device = newDevice();
  const guest = { token: "t", ip: null, device, now: NOW };

  it("the list and 'Guarda' answer busy", async () => {
    rpc.list.mockResolvedValue({ ok: false, reason: "busy" });
    rpc.play.mockResolvedValue({ ok: false, reason: "busy" });
    expect(await listGallery(guest, { mine: false })).toEqual({ ok: false, reason: "busy" });
    expect(await playVideo(guest, ID)).toEqual({ ok: false, reason: "busy" });
  });

  it("'Guarda' says which phone it is", async () => {
    rpc.play.mockResolvedValue({ ok: true, how: "none" });
    await playVideo(guest, ID);
    expect(rpc.play).toHaveBeenCalledWith(
      expect.objectContaining({ device: deviceHash(device), ipKey: null, id: ID }),
    );
  });
});
