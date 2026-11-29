import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schemas } from "@/features/location-costs/schemas";
import {
  anonClient,
  createUser,
  createWedding,
  serviceClient,
  signInAs,
  type TestClient,
  type TestWedding,
} from "../support/supabase";

/**
 * REV-12: the server actions of the location costs are the trust boundary. They run for real (zod,
 * session, data layer, RLS) against the local stack; only the cookie client and `revalidatePath` change.
 */
const state = vi.hoisted(() => ({ client: null as unknown, revalidate: [] as unknown[][] }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => {
    state.revalidate.push(args);
  },
}));

import {
  bringToBudgetAction,
  setEstimateAction,
  updatePlannedFromEstimateAction,
} from "@/features/location-costs/actions";

const UUID = "00000000-0000-4000-8000-000000000000";
const PATHS = [["/scelte/[key]", "page"], ["/budget"], ["/budget/[id]", "page"], ["/"]];

/** A client whose reads of `table` fail like the network does; the session calls stay real. */
function outage(real: TestClient, table: string): TestClient {
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "from") {
        return (t: string) =>
          t === table
            ? {
                select: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({ data: null, error: { message: "fetch failed" } }),
                  }),
                }),
              }
            : target.from(t as "weddings");
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

describe("location-costs server actions", () => {
  let wedding: TestWedding;
  let family: TestClient;

  beforeAll(async () => {
    wedding = await createWedding();
    const fam = await createUser();
    await serviceClient()
      .from("memberships")
      .insert({ wedding_id: wedding.weddingId, user_id: fam.id, role: "family" });
    family = await signInAs(fam);
  }, 60_000);

  beforeEach(() => {
    state.client = wedding.founderClient;
    state.revalidate = [];
  });

  it("rejects malformed input before touching the database, and revalidates nothing", async () => {
    const bad = [
      await setEstimateAction({
        source: "manual",
        manual: { adults: 10_000, children: 0, infants: 0 },
      }),
      await setEstimateAction({ source: "sky" }),
      await bringToBudgetAction({ optionId: "nope", description: "x", plannedCents: 1 }),
      await bringToBudgetAction({ optionId: UUID, description: "  ", plannedCents: 1 }),
      await bringToBudgetAction({
        optionId: UUID,
        description: "x",
        plannedCents: 100_000_000_001,
      }),
      await updatePlannedFromEstimateAction({ itemId: UUID, version: 0, plannedCents: 1 }),
      await updatePlannedFromEstimateAction({ itemId: "nope", version: 1, plannedCents: 1 }),
    ];
    for (const r of bad) expect(r).toMatchObject({ ok: false, code: "invalid" });
    expect(state.revalidate).toEqual([]);
  });

  it("the Budget cap itself is accepted by the schema, one cent more is not", () => {
    const base = { optionId: UUID, description: "x" };
    expect(schemas.bring.safeParse({ ...base, plannedCents: 100_000_000_000 }).success).toBe(true);
    expect(schemas.bring.safeParse({ ...base, plannedCents: 100_000_000_001 }).success).toBe(false);
    expect(
      schemas.updatePlanned.safeParse({ itemId: UUID, version: 1, plannedCents: 100_000_000_000 })
        .success,
    ).toBe(true);
  });

  it("without a session: 'session' and no revalidation", async () => {
    state.client = anonClient();
    const results = [
      await setEstimateAction({ source: "guest_list" }),
      await bringToBudgetAction({ optionId: UUID, description: "x", plannedCents: 1 }),
      await updatePlannedFromEstimateAction({ itemId: UUID, version: 1, plannedCents: 1 }),
    ];
    for (const r of results) expect(r).toMatchObject({ ok: false, code: "session" });
    expect(state.revalidate).toEqual([]);
  });

  it("revalidates the four paths on success only", async () => {
    state.client = family;
    expect(await setEstimateAction({ source: "guest_list" })).toMatchObject({
      ok: false,
      code: "forbidden",
    });
    expect(state.revalidate).toEqual([]);
    state.client = wedding.founderClient;
    expect(
      await setEstimateAction({ source: "manual", manual: { adults: 5, children: 0, infants: 0 } }),
    ).toMatchObject({ ok: true });
    expect(state.revalidate).toEqual(PATHS);
  });

  it("an outage is not shown as a missing permission (REV-14)", async () => {
    state.client = outage(wedding.founderClient, "weddings");
    expect(await setEstimateAction({ source: "guest_list" })).toMatchObject({
      ok: false,
      code: "unreachable",
    });
    expect(state.revalidate).toEqual([]);
  });

  it("a role without access to the location gets the uniform 'location_not_chosen' from bring", async () => {
    state.client = family;
    expect(
      await bringToBudgetAction({ optionId: UUID, description: "x", plannedCents: 1 }),
    ).toMatchObject({
      ok: false,
      code: "location_not_chosen",
    });
    expect(state.revalidate).toEqual([]);
  });
});
