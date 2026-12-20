import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ loadReservations: vi.fn() }));

vi.mock("@/features/gifts/data", () => {
  class GiftsLoadError extends Error {
    code = "unknown";
    infra: "paused" | "unreachable" | null;
    constructor(infra: "paused" | "unreachable" | null = null) {
      super("x");
      this.infra = infra;
    }
  }
  return {
    GiftsLoadError,
    loadGifts: async () => ({ items: [], received: [] }),
    canWriteGifts: async () => true,
    loadGiverSuggestions: async () => [],
  };
});
vi.mock("@/features/gifts/reservations", () => ({ loadReservations: mocks.loadReservations }));
vi.mock("@/features/gifts/GiftsScreen", () => ({
  GiftsLoadFailure: () => null,
  GiftsScreen: () => null,
}));
vi.mock("@/features/guests/server", () => ({
  pageContext: async () => ({
    db: {
      from: () => ({
        select: () => ({
          limit: () => ({ maybeSingle: async () => ({ data: { id: "w" }, error: null }) }),
        }),
      }),
      rpc: async () => ({ data: true }),
    },
  }),
}));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2027-03-10T10:00:00Z") }));

import { GiftsLoadError } from "@/features/gifts/data";
import GiftsRoute from "./page";

type Err = new (infra?: "paused" | "unreachable" | null) => Error;
const Load = GiftsLoadError as unknown as Err;

describe("/regali page: guests' choices are optional (REV-8)", () => {
  it("a non-infra load error degrades to the not-ready snapshot, the list stays", async () => {
    mocks.loadReservations.mockRejectedValue(new Load(null));
    const el = (await GiftsRoute()) as { props: { reservations: unknown } };
    expect(el.props.reservations).toEqual({ ready: false, visible: false, rows: [] });
  });

  it("an infra error is rethrown", async () => {
    mocks.loadReservations.mockRejectedValue(new Load("unreachable"));
    await expect(GiftsRoute()).rejects.toBeInstanceOf(Load);
  });
});
