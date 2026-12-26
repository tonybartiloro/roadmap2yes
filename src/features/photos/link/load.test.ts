import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const signal = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: (...args: unknown[]) => ({
      abortSignal: (s: AbortSignal) => {
        signal(s);
        return rpc(...args);
      },
    }),
  }),
}));

const { photoCard, PHOTOS_CARD_TIMEOUT_MS } = await import("../public-rpc");

const input = { token: "C".repeat(43), now: new Date("2027-06-12T10:00:00Z") };
const answer = { ok: true, state: "open", opens_on: "2027-06-11", gallery: null, files: 0 };

beforeEach(() => {
  rpc.mockReset();
  signal.mockReset();
});

describe("photo_card (AC12)", () => {
  it("reads state, day and gallery, and waits 3 seconds at most", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    rpc.mockResolvedValue({
      data: { ...answer, gallery: { last_day: "2027-09-12" } },
      error: null,
    });
    expect(await photoCard(input)).toEqual({ state: "open", opensOn: "2027-06-11", gallery: true });
    expect(PHOTOS_CARD_TIMEOUT_MS).toBe(3000);
    expect(timeout).toHaveBeenCalledWith(3000);
    expect(signal).toHaveBeenCalledOnce();
    timeout.mockRestore();
  });

  it.each([
    ["the feature off", { data: { ok: false }, error: null }],
    ["the function missing", { data: null, error: { code: "PGRST202" } }],
    ["an error", { data: null, error: { code: "XX000" } }],
    ["a state we do not know", { data: { ...answer, state: "boh" }, error: null }],
  ])("%s = no card", async (_, result) => {
    rpc.mockResolvedValue(result);
    expect(await photoCard(input)).toBeNull();
  });

  it("aborted = no card; a malformed address asks nothing", async () => {
    rpc.mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    expect(await photoCard(input)).toBeNull();
    rpc.mockClear();
    expect(await photoCard({ ...input, token: "x" })).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});
