import { describe, expect, it } from "vitest";
import {
  canAddOperator,
  countedOperators,
  limitCount,
  type OperatorRecord,
  type OperatorSupplier,
} from "@/domain/other-costs";
import {
  addPartnerB,
  anonClient,
  createWedding,
  serviceClient,
  type TestClient,
  type TestWedding,
} from "../support/supabase";

/**
 * QA T9 (FEAT-2026-015, step S1), HTTP level: the operators of the estimated costs.
 *  - QA-14 parity: the same rows go through the domain mirror (`countedOperators`, `limitCount`) and through the
 *    real `location_operator_count()` over PostgREST, across the whole state space (supplier live/deleted x
 *    counted/optional x operator live/deleted) and after every mutation.
 *  - AC13: the number for the partners, nothing for anon, never another wedding's.
 *  - AC2/AC4/AC14: the atomic RPC `create_other_cost_with_operators` over HTTP, its rollback and the limit of 99.
 * Fake data only. Every test makes its own wedding.
 */

type Couple = { w: TestWedding; a: TestClient; b: TestClient; category: string };

async function newCouple(): Promise<Couple> {
  const w = await createWedding();
  const done = await w.founderClient.rpc("complete_onboarding", { p_scenarios: [], p_tasks: [] });
  if (done.error) throw new Error(`onboarding: ${done.error.message}`);
  const b = await addPartnerB(w);
  const cat = await serviceClient()
    .from("budget_categories")
    .insert({ wedding_id: w.weddingId, name: "Fornitori finti" })
    .select("id")
    .single();
  if (cat.error) throw new Error(`category: ${cat.error.message}`);
  return { w, a: w.founderClient, b: b.client, category: cat.data.id };
}

async function addCost(c: Couple, name: string, included = true): Promise<string> {
  const r = await serviceClient()
    .from("other_costs")
    .insert({
      wedding_id: c.w.weddingId,
      category_id: c.category,
      name,
      kind: "one_off",
      amount_cents: 1000,
      included,
    })
    .select("id")
    .single();
  if (r.error) throw new Error(`cost: ${r.error.message}`);
  return r.data.id;
}

async function addOps(c: Couple, costId: string, roles: string[]): Promise<string[]> {
  const r = await serviceClient()
    .from("other_cost_operators")
    .insert(roles.map((role) => ({ wedding_id: c.w.weddingId, other_cost_id: costId, role })))
    .select("id");
  if (r.error) throw new Error(`operators: ${r.error.message}`);
  return r.data.map((x) => x.id);
}

const count = async (who: TestClient): Promise<number | null> => {
  const r = await who.rpc("location_operator_count");
  if (r.error) throw new Error(`count: ${r.error.message}`);
  return r.data as number | null;
};

/** The wedding's rows as the domain sees them (read with the secret key: nothing filtered). */
async function snapshot(
  c: Couple,
): Promise<{ suppliers: OperatorSupplier[]; operators: OperatorRecord[] }> {
  const costs = await serviceClient()
    .from("other_costs")
    .select("id,name,included,deleted_at")
    .eq("wedding_id", c.w.weddingId);
  const ops = await serviceClient()
    .from("other_cost_operators")
    .select("id,other_cost_id,role,deleted_at")
    .eq("wedding_id", c.w.weddingId);
  if (costs.error || ops.error)
    throw new Error(`snapshot: ${costs.error?.message ?? ops.error?.message}`);
  return {
    suppliers: costs.data.map((x) => ({
      id: x.id,
      name: x.name,
      included: x.included,
      deleted: x.deleted_at !== null,
    })),
    operators: ops.data.map((o) => ({
      id: o.id,
      otherCostId: o.other_cost_id,
      role: o.role,
      deleted: o.deleted_at !== null,
    })),
  };
}

async function parity(c: Couple, label: string, expected: number): Promise<void> {
  const { suppliers, operators } = await snapshot(c);
  expect(countedOperators(suppliers, operators), `${label}: domain`).toBe(expected);
  expect(await count(c.a), `${label}: RPC (partner A)`).toBe(expected);
  expect(await count(c.b), `${label}: RPC (partner B)`).toBe(expected);
}

describe("QA-14: the domain count equals location_operator_count() over the state space", () => {
  it("every supplier x operator combination, then every mutation", async () => {
    const c = await newCouple();
    const live = await addCost(c, "Vivo contato");
    const opt = await addCost(c, "Vivo facoltativo", false);
    const delIncluded = await addCost(c, "Eliminato contato");
    const delOptional = await addCost(c, "Eliminato facoltativo", false);
    const none = await addCost(c, "Senza operatori");
    const liveDead = (await addOps(c, live, ["Fotografo", "Assistente"]))[1]!;
    await addOps(c, opt, ["Tecnico"]);
    await addOps(c, delIncluded, ["Cuoco"]);
    await addOps(c, delOptional, ["Barista"]);
    await serviceClient()
      .from("other_cost_operators")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", liveDead);
    for (const id of [delIncluded, delOptional]) {
      const r = await serviceClient()
        .from("other_costs")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", id);
      expect(r.error).toBeNull();
    }
    await parity(c, "baseline (one live operator of a live counted supplier)", 1);

    const toggle = async (
      table: "other_costs" | "other_cost_operators",
      id: string,
      patch: { deleted_at?: string | null; included?: boolean },
    ) => {
      const r =
        table === "other_costs"
          ? await serviceClient().from("other_costs").update(patch).eq("id", id)
          : await serviceClient()
              .from("other_cost_operators")
              .update({ deleted_at: patch.deleted_at })
              .eq("id", id);
      expect(r.error).toBeNull();
    };
    const now = () => new Date().toISOString();
    await toggle("other_cost_operators", liveDead, { deleted_at: null });
    await parity(c, "restored operator", 2);
    await toggle("other_costs", opt, { included: true });
    await parity(c, "optional supplier turned counted", 3);
    await toggle("other_costs", opt, { included: false });
    await parity(c, "and back to optional", 2);
    await toggle("other_costs", delIncluded, { deleted_at: null });
    await parity(c, "deleted supplier restored", 3);
    await toggle("other_costs", live, { deleted_at: now() });
    await parity(c, "counted supplier deleted (operators untouched)", 1);
    await toggle("other_costs", live, { deleted_at: null });
    await parity(c, "restored again, operators unchanged", 3);
    await addOps(c, none, ["Nuovo"]);
    await parity(c, "operator on a supplier that had none", 4);
    // limitCount is the guard's mirror: live operators of live suppliers, optional included (never the deleted ones)
    const { suppliers, operators } = await snapshot(c);
    expect(limitCount(suppliers, operators)).toBe(5);
  });

  it("AC13: another wedding has its own number; its rows never leak into this one", async () => {
    const c = await newCouple();
    const other = await newCouple();
    await addOps(c, await addCost(c, "Mio"), ["Uno", "Due"]);
    await addOps(other, await addCost(other, "Loro"), ["Uno", "Due", "Tre", "Quattro", "Cinque"]);
    expect(await count(c.a)).toBe(2);
    expect(await count(other.a)).toBe(5);
    const direct = await c.a
      .from("other_cost_operators")
      .select("id")
      .eq("wedding_id", other.w.weddingId);
    expect(direct.data).toEqual([]);
  });

  it("AC13: anon gets no number and no rows; the function takes no argument", async () => {
    const c = await newCouple();
    await addOps(c, await addCost(c, "Mio"), ["Uno"]);
    const anon = await anonClient().rpc("location_operator_count");
    expect(anon.data).toBeNull();
    expect(anon.error?.code).toBe("42501");
    const noArg = await c.a.rpc("location_operator_count", { p_wedding: c.w.weddingId } as never);
    expect(noArg.error).not.toBeNull();
    const rows = await anonClient().from("other_cost_operators").select("id");
    expect(rows.data ?? []).toEqual([]);
  });
});

const cost = (c: Couple, name: string) => ({
  wedding_id: c.w.weddingId,
  category_id: c.category,
  name,
  kind: "one_off",
  amount_cents: 1000,
});

describe("AC2, AC14: create_other_cost_with_operators over HTTP", () => {
  it("creates the cost and its roles in one call; both partners see them", async () => {
    const c = await newCouple();
    const r = await c.a.rpc("create_other_cost_with_operators", {
      p_cost: cost(c, "Banda finta"),
      p_roles: ["Cantante", "Chitarrista", "Fonico"],
    });
    expect(r.error).toBeNull();
    const seen = await c.b
      .from("other_cost_operators")
      .select("role")
      .eq("other_cost_id", r.data as string);
    expect(seen.data?.map((x) => x.role).sort()).toEqual(["Cantante", "Chitarrista", "Fonico"]);
    expect(await count(c.b)).toBe(3);
  });

  it("an invalid role or cost creates nothing (not even the cost)", async () => {
    const c = await newCouple();
    const bad = await c.a.rpc("create_other_cost_with_operators", {
      p_cost: cost(c, "Mezzo creato"),
      p_roles: ["Valido", "   "],
    });
    expect(bad.error?.code).toBe("23514");
    const badCost = await c.a.rpc("create_other_cost_with_operators", {
      p_cost: { ...cost(c, "Costo storto"), kind: "boh" },
      p_roles: ["Valido"],
    });
    expect(badCost.error?.code).toBe("23514");
    const rows = await serviceClient()
      .from("other_costs")
      .select("id")
      .eq("wedding_id", c.w.weddingId);
    expect(rows.data).toEqual([]);
    expect((await snapshot(c)).operators).toEqual([]);
  });

  it("another wedding and anon cannot use it on this wedding", async () => {
    const c = await newCouple();
    const other = await newCouple();
    const x = await other.a.rpc("create_other_cost_with_operators", {
      p_cost: cost(c, "Intruso"),
      p_roles: ["Ruolo"],
    });
    expect(x.error?.code).toBe("42501");
    const y = await anonClient().rpc("create_other_cost_with_operators", {
      p_cost: cost(c, "Anonimo"),
      p_roles: ["Ruolo"],
    });
    expect(y.error?.code).toBe("42501");
    expect((await snapshot(c)).suppliers).toEqual([]);
  });
});

describe("AC2, AC4, QA-11: the limit of 99, optional ones inside", () => {
  it("the mirror says 98 and the database agrees; a call crossing 99 is refused whole", async () => {
    const c = await newCouple();
    const live = await addCost(c, "Banchetto");
    const opt = await addCost(c, "Facoltativo", false);
    await addOps(
      c,
      live,
      Array.from({ length: 60 }, (_, i) => `Op ${i + 1}`),
    );
    await addOps(
      c,
      opt,
      Array.from({ length: 38 }, (_, i) => `Fac ${i + 1}`),
    );
    const { suppliers, operators } = await snapshot(c);
    expect(limitCount(suppliers, operators)).toBe(98);
    expect(countedOperators(suppliers, operators)).toBe(60);
    expect(canAddOperator(98)).toBe(true);
    expect(await count(c.a)).toBe(60);

    const mid = await c.a.rpc("create_other_cost_with_operators", {
      p_cost: cost(c, "A meta"),
      p_roles: ["Uno", "Due", "Tre"],
    });
    expect(mid.error?.code).toBe("P0001");
    expect(mid.error?.message).toBe("too_many_operators");
    expect((await snapshot(c)).suppliers.map((s) => s.name).sort()).toEqual([
      "Banchetto",
      "Facoltativo",
    ]);

    const ok = await c.a.rpc("create_other_cost_with_operators", {
      p_cost: cost(c, "Ultimo"),
      p_roles: ["Novantanovesimo"],
    });
    expect(ok.error).toBeNull();
    const after = await snapshot(c);
    expect(limitCount(after.suppliers, after.operators)).toBe(99);
    expect(canAddOperator(99)).toBe(false);
    const hundred = await c.b
      .from("other_cost_operators")
      .insert({ wedding_id: c.w.weddingId, other_cost_id: live, role: "Centesimo" });
    expect(hundred.error?.code).toBe("P0001");
    expect(hundred.error?.message).toBe("too_many_operators");
  });

  it("at 99 an edit, a delete and a restore still pass; a delete frees one place", async () => {
    const c = await newCouple();
    const live = await addCost(c, "Pieno");
    const ids = (await addOps(
      c,
      live,
      Array.from({ length: 99 }, (_, i) => `Op ${i + 1}`),
    )) as [string, string, ...string[]];
    const edit = await c.a
      .from("other_cost_operators")
      .update({ role: "Rinominato" })
      .eq("id", ids[0])
      .select("version")
      .single();
    expect(edit.error).toBeNull();
    const del = await c.a
      .from("other_cost_operators")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", ids[1])
      .select("id");
    expect(del.error).toBeNull();
    const add = await c.b
      .from("other_cost_operators")
      .insert({ wedding_id: c.w.weddingId, other_cost_id: live, role: "Subentrato" });
    expect(add.error).toBeNull();
    const restore = await c.a
      .from("other_cost_operators")
      .update({ deleted_at: null })
      .eq("id", ids[1])
      .select("id");
    expect(restore.error).toBeNull();
    const { suppliers, operators } = await snapshot(c);
    expect(limitCount(suppliers, operators)).toBe(100);
    expect(canAddOperator(100)).toBe(false);
    const over = await c.a
      .from("other_cost_operators")
      .insert({ wedding_id: c.w.weddingId, other_cost_id: live, role: "Oltre" });
    expect(over.error?.message).toBe("too_many_operators");
  });
});
