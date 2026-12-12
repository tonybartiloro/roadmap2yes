import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedDefaultCategories } from "@/features/budget/data";
import { schemas } from "@/features/other-costs/schemas";
import {
  bringCostToBudget,
  loadCostLinks,
  loadCostsSummary,
  probeCostLinkReady,
  type Db,
} from "@/features/other-costs/data";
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
  bringCostToBudgetAction,
  categoryItemsAction,
  updatePlannedFromCostAction,
  createCostAction,
  deleteCostAction,
  restoreCostAction,
  updateCostAction,
} from "@/features/other-costs/actions";

const UUID = "00000000-0000-4000-8000-000000000000";
const PATHS = [
  ["/budget"],
  ["/budget/costi"],
  ["/budget/[id]", "page"],
  ["/scelte/[key]", "page"],
];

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

  describe("the link to the Budget (AC11, AC12, AC14)", () => {
    const db = () => wedding.founderClient as Db;
    const make = async (patch: Record<string, unknown> = {}) => {
      const made = await createCostAction(cost(patch));
      if (!made.ok) throw new Error(made.message);
      return made.data;
    };
    const bring = (costId: string, cat: string = categoryId, expectedCents = 250_000) =>
      bringCostToBudgetAction({ costId, categoryId: cat, expectedCents });
    const linkOf = async (costId: string) =>
      (await loadCostLinks(db(), wedding.weddingId)).links.find((l) => l.otherCostId === costId);

    it("brings a counted cost: amount and name from the server, a client amount is ignored, 23505 on the second", async () => {
      const { id } = await make({ name: "Fiori", amountCents: 123_400 });
      state.revalidate = [];
      const r = await bringCostToBudgetAction({
        costId: id,
        categoryId,
        expectedCents: 123_400,
        plannedCents: 1,
        description: "Altro",
      });
      expect(r).toMatchObject({ ok: true, data: { categoryId, plannedCents: 123_400 } });
      expect(state.revalidate).toEqual(PATHS);
      expect(await linkOf(id)).toMatchObject({
        description: "Fiori",
        status: "planned",
        plannedCents: 123_400,
        categoryId,
      });
      state.revalidate = [];
      expect(await bring(id, categoryId, 123_400)).toMatchObject({
        ok: false,
        code: "already_linked",
        message: "È già nel Budget.",
      });
      expect(state.revalidate).toEqual([]);
    });

    it("BR4: an amount different from the server's is refused with the new one, nothing is created (REV-12)", async () => {
      const { id } = await make({ amountCents: 50_000 });
      state.revalidate = [];
      expect(await bring(id, categoryId, 40_000)).toMatchObject({
        ok: false,
        code: "amount_changed",
        message: expect.stringMatching(/ora è €\s500\./),
      });
      expect(await linkOf(id)).toBeUndefined();
      expect(state.revalidate).toEqual([]);
      expect(await bring(id, categoryId, 50_000)).toMatchObject({ ok: true });
    });

    it("refuses what the calculation blocks: optional, no people, too large, deleted cost, deleted category", async () => {
      const optional = await make({ included: false });
      expect(await bring(optional.id)).toMatchObject({
        ok: false,
        code: "not_counted",
        message: "Prima contalo nel totale",
      });
      const nobody = await make({ kind: "per_person" });
      // per person with nobody to count: blocked, never brought as 0, even if "0" is what was sent (REV-18)
      for (const shown of [250_000, 0]) {
        expect(await bring(nobody.id, categoryId, shown)).toMatchObject({
          ok: false,
          code: "no_people",
          message: "Persone da indicare",
        });
      }
      expect(await linkOf(nobody.id)).toBeUndefined();
      const gone = await make();
      const del = await deleteCostAction({ id: gone.id, version: gone.version });
      expect(del.ok).toBe(true);
      expect(await bring(gone.id)).toMatchObject({ ok: false, code: "cost_not_countable" });
      expect(await bring(UUID)).toMatchObject({ ok: false, code: "cost_not_countable" });
      const cat = await db()
        .from("budget_categories")
        .insert({ wedding_id: wedding.weddingId, name: "Da togliere", sort_order: 99 })
        .select("id")
        .single();
      const { id } = await make();
      await db()
        .from("budget_categories")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", cat.data?.id ?? "");
      expect(await bring(id, cat.data?.id ?? "")).toMatchObject({
        ok: false,
        code: "category_deleted",
      });
      expect(await linkOf(id)).toBeUndefined();
    });

    it("the Budget's conflict and not_planned: 'Aggiorna il previsto' follows the cost only while planned (AC12)", async () => {
      const made = await make({ amountCents: 10_000 });
      const brought = await bring(made.id, categoryId, 10_000);
      if (!brought.ok) throw new Error(brought.message);
      const item = brought.data;
      const upd = await updateCostAction({ ...cost({ amountCents: 20_000 }), ...made });
      if (!upd.ok) throw new Error(upd.message);
      const summary = await loadCostsSummary(db());
      expect(summary).toMatchObject({ status: "ready", staleCount: 1 });
      state.revalidate = [];
      // BR4 (REV-17): a confirmed amount that is not the server's is refused, the item is untouched
      expect(
        await updatePlannedFromCostAction({
          itemId: item.itemId,
          version: item.version,
          plannedCents: 15_000,
        }),
      ).toMatchObject({
        ok: false,
        code: "amount_changed",
        message: expect.stringMatching(/ora è €\s200\./),
      });
      expect((await linkOf(made.id))?.plannedCents).toBe(10_000);
      expect(state.revalidate).toEqual([]);
      const stale = await updatePlannedFromCostAction({
        itemId: item.itemId,
        version: item.version + 1,
        plannedCents: 20_000,
      });
      expect(stale).toMatchObject({ ok: false, code: "conflict" });
      expect(state.revalidate).toEqual([]);
      const ok = await updatePlannedFromCostAction({
        itemId: item.itemId,
        version: item.version,
        plannedCents: 20_000,
      });
      expect(ok).toMatchObject({ ok: true });
      expect(state.revalidate).toEqual(PATHS);
      expect(await loadCostsSummary(db())).toMatchObject({ staleCount: 0 });
      // "Concordato": no longer follows the cost, no notice
      const patched = await db()
        .from("budget_items")
        .update({ status: "agreed", agreed_cents: 15_000 })
        .eq("id", item.itemId)
        .select("version")
        .single();
      await updateCostAction({
        ...cost({ amountCents: 30_000 }),
        id: made.id,
        version: upd.data.version,
      });
      expect(await loadCostsSummary(db())).toMatchObject({ staleCount: 0 });
      expect(
        await updatePlannedFromCostAction({
          itemId: item.itemId,
          version: patched.data?.version ?? 0,
          plannedCents: 30_000,
        }),
      ).toMatchObject({ ok: false, code: "not_planned" });
    });

    it("a plain item (not from a cost) is not_planned; malformed input is rejected; no session", async () => {
      const plain = await db()
        .from("budget_items")
        .insert({
          wedding_id: wedding.weddingId,
          category_id: categoryId,
          description: "Libero",
          status: "planned",
          planned_cents: 100,
        })
        .select("id, version")
        .single();
      expect(
        await updatePlannedFromCostAction({
          itemId: plain.data?.id,
          version: plain.data?.version,
          plannedCents: 5,
        }),
      ).toMatchObject({ ok: false, code: "not_planned" });
      state.revalidate = [];
      for (const bad of [
        await bringCostToBudgetAction({ costId: "nope", categoryId }),
        await bringCostToBudgetAction({ costId: UUID, categoryId }),
        await bringCostToBudgetAction({ costId: UUID, categoryId, expectedCents: -1 }),
        await updatePlannedFromCostAction({ itemId: UUID, version: 1, plannedCents: -1 }),
        await categoryItemsAction({ categoryId: "x" }),
      ]) {
        expect(bad).toMatchObject({ ok: false, code: "invalid" });
      }
      state.client = anonClient();
      for (const r of [
        await bringCostToBudgetAction({ costId: UUID, categoryId, expectedCents: 1 }),
        await updatePlannedFromCostAction({ itemId: UUID, version: 1, plannedCents: 1 }),
        await categoryItemsAction({ categoryId }),
      ]) {
        expect(r).toMatchObject({ ok: false, code: "session" });
      }
      expect(state.revalidate).toEqual([]);
    });

    it("family cannot bring a cost; the items of the chosen category are listed (PO-2)", async () => {
      const { id } = await make();
      state.client = family;
      state.revalidate = [];
      expect(await bring(id)).toMatchObject({ ok: false, code: "cost_not_countable" });
      expect(state.revalidate).toEqual([]);
      state.client = wedding.founderClient;
      expect(await linkOf(id)).toBeUndefined();
      const listed = await categoryItemsAction({ categoryId });
      expect(listed.ok).toBe(true);
      if (listed.ok) {
        expect(listed.data.items.map((i) => i.description)).toContain("Libero");
      }
      expect(state.revalidate).toEqual([]);
    });

    it("old schema: no column means not ready and 'no_schema'; another error is an error, not false", async () => {
      const failing = (code: string) =>
        new Proxy(db(), {
          get(target, prop) {
            if (prop !== "from") return Reflect.get(target, prop);
            return (t: string) => {
              if (t !== "budget_items") return target.from(t as "weddings");
              const chain: unknown = new Proxy(() => undefined, {
                get: (_t, p) =>
                  p === "then"
                    ? (res: (v: unknown) => void) =>
                        res({ data: null, error: { message: "x", code } })
                    : chain,
                apply: () => chain,
              });
              return chain;
            };
          },
        }) as Db;
      expect(await probeCostLinkReady(failing("42703"))).toBe(false);
      await expect(probeCostLinkReady(failing("XX000"))).rejects.toThrow();
      expect(await probeCostLinkReady(db())).toBe(true);
      const { id } = await make();
      expect(
        await bringCostToBudget(failing("42703"), {
          costId: id,
          categoryId,
          expectedCents: 250_000,
        }),
      ).toMatchObject({
        ok: false,
        code: "no_schema",
        message: "Per ora non si può portare nel Budget.",
      });
    });
  });
});
