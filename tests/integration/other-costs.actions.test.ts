import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedDefaultCategories } from "@/features/budget/data";
import { schemas } from "@/features/other-costs/schemas";
import type { Db } from "@/features/other-costs/data";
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
 * The server actions of the estimated costs are the trust boundary. They run for real (zod, session,
 * data layer, RLS, guard) against the local stack; only the cookie client and `revalidatePath` change.
 */
const state = vi.hoisted(() => ({ client: null as unknown, revalidate: [] as unknown[][] }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => {
    state.revalidate.push(args);
  },
}));

import {
  createCostAction,
  deleteCostAction,
  restoreCostAction,
  updateCostAction,
} from "@/features/other-costs/actions";

const UUID = "00000000-0000-4000-8000-000000000000";
const PATHS = [["/budget"], ["/budget/costi"], ["/budget/[id]", "page"]];

describe("other-costs server actions", () => {
  let wedding: TestWedding;
  let family: TestClient;
  let categoryId: string;
  const cost = (patch: Record<string, unknown> = {}) => ({
    name: "Fotografo",
    categoryId,
    kind: "one_off",
    amountCents: 250_000,
    childAmountCents: null,
    quantity: null,
    included: true,
    ...patch,
  });

  beforeAll(async () => {
    wedding = await createWedding();
    const done = await wedding.founderClient.rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    if (done.error) throw new Error(done.error.message);
    await seedDefaultCategories(wedding.founderClient as Db, wedding.weddingId);
    const cat = await wedding.founderClient
      .from("budget_categories")
      .select("id")
      .eq("wedding_id", wedding.weddingId)
      .limit(1);
    categoryId = cat.data?.[0]?.id ?? "";
    const fam = await createUser();
    await serviceClient()
      .from("memberships")
      .insert({ wedding_id: wedding.weddingId, user_id: fam.id, role: "family" });
    family = await signInAs(fam);
  }, 90_000);

  beforeEach(() => {
    state.client = wedding.founderClient;
    state.revalidate = [];
  });

  it("rejects malformed input before touching the database, and revalidates nothing", async () => {
    const bad = [
      await createCostAction(cost({ name: "   " })),
      await createCostAction(cost({ name: "x".repeat(81) })),
      await createCostAction(cost({ categoryId: "nope" })),
      await createCostAction(cost({ kind: "sky" })),
      await createCostAction(cost({ amountCents: -1 })),
      await createCostAction(cost({ amountCents: 100_000_000_001 })),
      await createCostAction(cost({ amountCents: 1.5 })),
      await createCostAction(cost({ childAmountCents: 100 })), // only per_person
      await createCostAction(cost({ kind: "per_unit", quantity: null })),
      await createCostAction(cost({ kind: "per_unit", quantity: 10_000 })),
      await createCostAction(cost({ quantity: 3 })), // only per_unit
      await updateCostAction({ ...cost(), id: UUID, version: 0 }),
      await deleteCostAction({ id: "nope", version: 1 }),
      await restoreCostAction({ id: UUID, version: 0 }),
    ];
    for (const r of bad) expect(r).toMatchObject({ ok: false, code: "invalid" });
    expect(state.revalidate).toEqual([]);
  });

  it("the money cap and the quantity limits themselves are accepted, one more is not (QA-8)", () => {
    expect(schemas.create.safeParse(cost({ amountCents: 100_000_000_000 })).success).toBe(true);
    expect(schemas.create.safeParse(cost({ amountCents: 100_000_000_001 })).success).toBe(false);
    for (const quantity of [0, 9999]) {
      expect(schemas.create.safeParse(cost({ kind: "per_unit", quantity })).success).toBe(true);
    }
    expect(
      schemas.create.safeParse(cost({ kind: "per_person", childAmountCents: 0 })).success,
    ).toBe(true);
  });

  it("without a session: 'session' and no revalidation", async () => {
    state.client = anonClient();
    const results = [
      await createCostAction(cost()),
      await updateCostAction({ ...cost(), id: UUID, version: 1 }),
      await deleteCostAction({ id: UUID, version: 1 }),
      await restoreCostAction({ id: UUID, version: 1 }),
    ];
    for (const r of results) expect(r).toMatchObject({ ok: false, code: "session" });
    expect(state.revalidate).toEqual([]);
  });

  it("create, update, delete and restore: each success revalidates /budget, /budget/costi and /budget/[id]", async () => {
    const made = await createCostAction(cost());
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(state.revalidate).toEqual(PATHS);
    state.revalidate = [];
    const upd = await updateCostAction({ ...cost({ name: "Video" }), ...made.data });
    expect(upd).toMatchObject({ ok: true });
    if (!upd.ok) return;
    const del = await deleteCostAction({ id: made.data.id, version: upd.data.version });
    expect(del).toMatchObject({ ok: true });
    if (!del.ok) return;
    const back = await restoreCostAction({ id: made.data.id, version: del.data.version });
    expect(back).toMatchObject({ ok: true });
    expect(state.revalidate).toEqual([...PATHS, ...PATHS, ...PATHS]);
  });

  it("a stale version is a conflict and revalidates nothing", async () => {
    const made = await createCostAction(cost());
    if (!made.ok) throw new Error(made.message);
    await updateCostAction({ ...cost({ name: "Prima" }), ...made.data });
    state.revalidate = [];
    const stale = await updateCostAction({ ...cost({ name: "Seconda" }), ...made.data });
    expect(stale).toMatchObject({ ok: false, code: "conflict" });
    expect(state.revalidate).toEqual([]);
  });

  it("without budget/write the database refuses: 'Non puoi modificare i costi.' (AC14)", async () => {
    state.client = family;
    const r = await createCostAction(cost());
    expect(r).toMatchObject({
      ok: false,
      code: "forbidden",
      message: "Non puoi modificare i costi.",
    });
    expect(state.revalidate).toEqual([]);
  });
});
