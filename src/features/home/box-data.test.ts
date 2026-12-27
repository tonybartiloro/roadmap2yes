import { beforeEach, describe, expect, it, vi } from "vitest";

const costs = vi.hoisted(() => ({ loadCostsPage: vi.fn(), sourcesOf: vi.fn(), totalOf: vi.fn() }));
vi.mock("@/features/other-costs/reads", () => costs);

import { answersOf, loadMoney, type People } from "./box-data";

const db = {
  from: () => ({
    select: async () => ({
      data: [{ id: "v", total_cents: 4_850_000, created_at: "2026-11-01T00:00:00Z" }],
      error: null,
    }),
  }),
} as never;

beforeEach(() => {
  costs.loadCostsPage.mockResolvedValue({ ready: true, categories: [], costs: [] });
});

describe("estimate (REV-3)", () => {
  it.each([
    [{ state: "no_location", total: 280_000n }, "no_location"],
    [{ state: "incomplete", total: null }, "partial"],
    [{ state: "no_people", total: null }, "partial"],
    [{ state: "no_number", total: null }, "partial"],
    [{ state: "no_location_access", total: null }, "partial"],
    [{ state: "to_enter", total: null }, "none"],
  ])("%o is never a complete figure", async (grand, state) => {
    costs.totalOf.mockReturnValue(grand);
    expect(await loadMoney(db)).toEqual({
      budgetCents: 4_850_000,
      estimate: { state },
      categories: [],
    });
  });
});

describe("who answers (REV-5)", () => {
  const person = (id: string, spouse: "A" | "B" | null) => ({
    id,
    spouse,
    deletedAt: null,
    category: "adult",
  });

  it("the couple are not counted, in any number", () => {
    const people = {
      live: [person("a", "A"), person("b", "B"), person("c", null), person("d", null)],
      recipients: [],
      rsvp: null,
      tables: [],
      now: new Date("2026-11-24T10:00:00Z"),
    } as unknown as People;
    expect(answersOf(people)).toEqual({
      total: 2,
      yes: 0,
      no: 0,
      pending: 2,
      latest: [],
      // whose "sì" this device has seen
      wedding: "a",
    });
  });
});
