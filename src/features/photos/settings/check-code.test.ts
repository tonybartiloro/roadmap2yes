import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  saveCheckCode: vi.fn(),
  checkStart: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/app/(app)/altro/foto-ospiti/log", () => ({ logCode: vi.fn() }));
vi.mock("./session", () => ({
  getWriter: async () => ({ db: {}, weddingId: "w", userId: "u" }),
}));
vi.mock("./check", async (original) => ({
  ...(await original<typeof import("./check")>()),
  saveCheckCode: mocks.saveCheckCode,
  checkStart: mocks.checkStart,
}));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2027-01-10T10:00:00Z") }));

import { startCheck } from "./actions";

beforeEach(() => vi.resetAllMocks());

/** The pages the router keeps for 30 s must not show the state of before a failed check. */
describe("a failed step of the connection check", () => {
  it("forgets the kept page once the code is saved", async () => {
    mocks.checkStart.mockResolvedValue({ ok: false, code: "B1-401" });
    await startCheck("b2");
    expect(mocks.saveCheckCode).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/altro/foto-ospiti");
  });

  it("leaves it when nothing was saved", async () => {
    mocks.checkStart.mockResolvedValue({ ok: true });
    await startCheck("b2");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
