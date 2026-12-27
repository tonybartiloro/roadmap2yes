import { beforeEach, describe, expect, it, vi } from "vitest";

const claims = vi.fn();
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2026-12-24T10:00:00Z") }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getClaims: claims } }) }));
vi.mock("./prepare", () => ({ prepareTest: vi.fn(async () => ({ ok: false, why: "no_couple" })) }));
import { prepareTestAction } from "./actions";
import type { TestScreen } from "./contract";
import { prepareTest } from "./prepare";

const screen: TestScreen = {
  event: "wedding",
  style: "ceralacca",
  palette: 1,
  time: null,
  music: null,
  first: 1,
  texts: { phrase: null, chat: null, subject: null, email: null },
  guestIds: null,
};

beforeEach(() => {
  vi.mocked(prepareTest).mockClear();
  claims.mockResolvedValue({ data: { claims: { sub: "u1", email: "tito@example.test" } } });
});

describe("prepareTestAction", () => {
  it("passes who is asking", async () => {
    await prepareTestAction(screen);
    expect(prepareTest).toHaveBeenCalledWith(expect.anything(), screen, { userId: "u1", email: "tito@example.test" }, expect.any(Date));
  });

  it("without a session nothing is read", async () => {
    claims.mockResolvedValue({ data: null });
    expect(await prepareTestAction(screen)).toEqual({ ok: false, why: "session" });
    expect(prepareTest).not.toHaveBeenCalled();
  });

  it.each([
    { style: "nero-oro" },
    { palette: 6 },
    { time: "25:00" },
    { guestIds: [] },
    { guestIds: ["Marta"] },
    { names: ["Marta"] },
    { texts: { ...screen.texts, phrase: "x".repeat(5001) } },
  ])("refuses %o", async (patch) => {
    expect(await prepareTestAction({ ...screen, ...patch } as TestScreen)).toEqual({ ok: false, why: "unavailable" });
    expect(prepareTest).not.toHaveBeenCalled();
  });
});
