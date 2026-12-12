import { beforeAll, describe, expect, it } from "vitest";
import { seedDefaultCategories } from "@/features/budget/data";
import { createCost, deleteCost, restoreCost, type Db } from "@/features/other-costs/data";
import {
  addOperator,
  createCostWithOperators,
  deleteOperator,
  restoreOperator,
  updateOperatorRole,
} from "@/features/other-costs/operators-data";
import { loadCostsPage, loadOperators, OtherCostsLoadError } from "@/features/other-costs/reads";
import type { CostInput } from "@/features/other-costs/types";
import {
  addPartnerB,
  createWedding,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";

/**
 * T4 (FEAT-2026-015): operators of the estimated costs against the real database, with the users' own
 * clients (RLS, the guard and the limit decide). The only fake: a proxy for an old schema and an outage.
 */
const LIMIT_TEXT = "Hai già 99 operatori: il massimo è 99.";

function fakeOperatorsTable(real: Db, error: { code?: string; message: string }): Db {
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "from") {
        return (t: string) => {
          if (t !== "other_cost_operators") return target.from(t as "weddings");
          const chain: Record<string, unknown> = {};
          for (const m of ["select", "eq", "is", "order", "limit"]) chain[m] = () => chain;
          chain["then"] = (ok: (v: unknown) => unknown) =>
            Promise.resolve({ data: null, error }).then(ok);
          return chain;
        };
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as Db;
}

const one = (categoryId: string, name = "Fotografo", included = true): CostInput => ({
  name,
  categoryId,
  kind: "one_off",
  amountCents: 250_000,
  childAmountCents: null,
  quantity: null,
  included,
});

async function setup() {
  const wedding: TestWedding = await createWedding();
  const partner: TestPartnerB = await addPartnerB(wedding);
  const done = await wedding.founderClient.rpc("complete_onboarding", {
    p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
  });
  if (done.error) throw new Error(`complete_onboarding failed: ${done.error.message}`);
  const founder = wedding.founderClient as Db;
  await seedDefaultCategories(founder, wedding.weddingId);
  const cats = await founder
    .from("budget_categories")
    .select("id")
    .eq("wedding_id", wedding.weddingId)
    .order("sort_order");
  return {
    wedding,
    founder,
    partner: partner.client as Db,
    uid: wedding.founder.id,
    categoryId: cats.data![0]!.id,
  };
}

describe("operators: writes and reads", () => {
  let s: Awaited<ReturnType<typeof setup>>;
  async function supplier(name = "Fotografo", included = true) {
    const r = await createCost(s.founder, one(s.categoryId, name, included));
    if (!r.ok) throw new Error(r.message);
    return r.data;
  }
  async function operator(costId: string, role = "Fotografo") {
    const r = await addOperator(s.founder, { costId, role });
    if (!r.ok) throw new Error(r.message);
    return r.data;
  }

  beforeAll(async () => {
    s = await setup();
  });

  it("adds, edits the role, deletes and restores, each with its version", async () => {
    const cost = await supplier();
    const op = await operator(cost.id, "DJ");
    const edited = await updateOperatorRole(s.founder, s.uid, {
      id: op.id,
      version: op.version,
      role: "Videomaker",
    });
    expect(edited).toEqual({ ok: true, data: { version: op.version + 1 } });
    const del = await deleteOperator(s.founder, s.uid, { id: op.id, version: op.version + 1 });
    expect(del.ok).toBe(true);
    const gone = await loadOperators(s.founder, s.wedding.weddingId);
    expect(gone.operators.find((o) => o.id === op.id)).toBeUndefined();
    const back = await restoreOperator(s.founder, s.uid, { id: op.id, version: op.version + 2 });
    expect(back.ok).toBe(true);
    const page = await loadCostsPage(s.founder);
    expect(page.ready && page.operatorsReady).toBe(true);
    const got = page.ready ? (page.operators ?? []).find((o) => o.id === op.id) : undefined;
    expect(got).toMatchObject({ otherCostId: cost.id, role: "Videomaker", deleted: false });
  });

  it("Annulla after the other partner edited the role is a conflict, never an overwrite", async () => {
    const cost = await supplier("Musica");
    const op = await operator(cost.id, "DJ");
    const del = await deleteOperator(s.founder, s.uid, { id: op.id, version: op.version });
    expect(del.ok).toBe(true);
    // The partner edits the (deleted) row's role meanwhile: the version moves on.
    const theirs = await updateOperatorRole(s.partner, s.wedding.founder.id, {
      id: op.id,
      version: op.version + 1,
      role: "Band",
    });
    // A deleted cost row is allowed to change only by delete; the operator row itself is editable.
    expect(theirs.ok).toBe(true);
    const restored = await restoreOperator(s.founder, s.uid, {
      id: op.id,
      version: op.version + 1,
    });
    expect(restored).toMatchObject({ ok: false, code: "conflict" });
    const rows = await s.founder
      .from("other_cost_operators")
      .select("role, deleted_at")
      .eq("id", op.id)
      .single();
    expect(rows.data).toMatchObject({ role: "Band" });
    expect(rows.data?.deleted_at).not.toBeNull();
  });

  it("on a deleted cost: add, edit and restore say supplier_deleted, delete passes; the restore of the cost brings them back", async () => {
    const cost = await supplier("Fiori");
    const op = await operator(cost.id, "Fiorista");
    const del = await deleteCost(s.founder, s.uid, { id: cost.id, version: cost.version });
    expect(del.ok).toBe(true);
    const add = await addOperator(s.founder, { costId: cost.id, role: "Aiuto" });
    expect(add).toMatchObject({ ok: false, code: "supplier_deleted" });
    const edit = await updateOperatorRole(s.founder, s.uid, {
      id: op.id,
      version: op.version,
      role: "Altro",
    });
    expect(edit).toMatchObject({ ok: false, code: "supplier_deleted" });
    const removal = await deleteOperator(s.founder, s.uid, { id: op.id, version: op.version });
    expect(removal.ok).toBe(true);
    const rest = await restoreOperator(s.founder, s.uid, { id: op.id, version: op.version + 1 });
    expect(rest).toMatchObject({ ok: false, code: "supplier_deleted" });
    expect(
      (await restoreCost(s.founder, s.uid, { id: cost.id, version: cost.version + 1 })).ok,
    ).toBe(true);
  });

  it("the table missing hides the feature; any other error is a loading error (QA-15)", async () => {
    for (const code of ["PGRST205", "42P01"]) {
      const old = fakeOperatorsTable(s.founder, { code, message: "missing" });
      const page = await loadCostsPage(old);
      expect(page.ready && page.operatorsReady).toBe(false);
      expect(page.ready && page.operators).toEqual([]);
    }
    const broken = fakeOperatorsTable(s.founder, { code: "XX000", message: "boom" });
    await expect(loadCostsPage(broken)).rejects.toBeInstanceOf(OtherCostsLoadError);
  });

  it("two simultaneous adds below the limit both land (QA-16)", async () => {
    const cost = await supplier("Servizio");
    const [a, b] = await Promise.all([
      addOperator(s.founder, { costId: cost.id, role: "Barista" }),
      addOperator(s.partner, { costId: cost.id, role: "Cameriere" }),
    ]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    const list = await loadOperators(s.founder, s.wedding.weddingId);
    const roles = list.operators
      .filter((o) => o.otherCostId === cost.id)
      .map((o) => o.role)
      .sort();
    expect(roles).toEqual(["Barista", "Cameriere"]);
  });

  describe("create with operators (P5, D14)", () => {
    it("creates the cost and its roles together", async () => {
      const r = await createCostWithOperators(s.founder, {
        ...one(s.categoryId, "Band"),
        roles: ["Chitarra", "Voce", "Batteria"],
      });
      expect(r).toMatchObject({ ok: true, data: { version: 1 } });
      if (!r.ok) return;
      const list = await loadOperators(s.founder, s.wedding.weddingId);
      // One transaction = one `created_at`: the order inside it is not defined, the set is.
      const roles = list.operators.filter((o) => o.otherCostId === r.data.id).map((o) => o.role);
      expect(roles.sort()).toEqual(["Batteria", "Chitarra", "Voce"]);
    });

    it("a bad role in the middle creates nothing, not even the cost", async () => {
      const r = await createCostWithOperators(s.founder, {
        ...one(s.categoryId, "Atomico"),
        roles: ["Valido", "", "Altro"],
      });
      expect(r).toMatchObject({ ok: false, code: "unknown" });
      const found = await s.founder.from("other_costs").select("id").eq("name", "Atomico");
      expect(found.data).toEqual([]);
    });

    it("a deleted category gives category_deleted and creates nothing", async () => {
      const cat = await s.founder
        .from("budget_categories")
        .insert({ wedding_id: s.wedding.weddingId, name: "Da togliere", sort_order: 99 })
        .select("id, version")
        .single();
      expect(cat.error).toBeNull();
      await s.founder
        .from("budget_categories")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", cat.data!.id);
      const r = await createCostWithOperators(s.founder, {
        ...one(cat.data!.id, "Senza categoria"),
        roles: ["Ruolo"],
      });
      expect(r).toMatchObject({ ok: false, code: "category_deleted" });
      const found = await s.founder.from("other_costs").select("id").eq("name", "Senza categoria");
      expect(found.data).toEqual([]);
    });
  });
});

describe("operators: the limit of 99 (QA-11)", () => {
  let s: Awaited<ReturnType<typeof setup>>;
  let costId: string;

  beforeAll(async () => {
    s = await setup();
    const c = await createCost(s.founder, one(s.categoryId, "Tutti"));
    if (!c.ok) throw new Error(c.message);
    costId = c.data.id;
    const rows = Array.from({ length: 98 }, (_, i) => ({
      wedding_id: s.wedding.weddingId,
      other_cost_id: costId,
      role: `Ruolo ${i}`,
    }));
    const filled = await s.founder.from("other_cost_operators").insert(rows);
    if (filled.error) throw new Error(`fill failed: ${filled.error.message}`);
  });

  it("at 98 two clients add at once: exactly one lands, the other gets the limit text", async () => {
    const [a, b] = await Promise.all([
      addOperator(s.founder, { costId, role: "Uno" }),
      addOperator(s.partner, { costId, role: "Due" }),
    ]);
    const results = [a, b];
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({
      ok: false,
      code: "too_many_operators",
      message: LIMIT_TEXT,
    });
    expect((await loadOperators(s.founder, s.wedding.weddingId)).operators).toHaveLength(99);
  });

  it("at 99 an RPC create with roles is refused whole; edit, delete and restore still pass", async () => {
    const r = await createCostWithOperators(s.founder, {
      ...one(s.categoryId, "Oltre"),
      roles: ["X"],
    });
    expect(r).toMatchObject({ ok: false, code: "too_many_operators", message: LIMIT_TEXT });
    const none = await s.founder.from("other_costs").select("id").eq("name", "Oltre");
    expect(none.data).toEqual([]);

    const { operators } = await loadOperators(s.founder, s.wedding.weddingId);
    const op = operators[0]!;
    const edit = await updateOperatorRole(s.founder, s.uid, {
      id: op.id,
      version: op.version,
      role: "Nuovo",
    });
    expect(edit.ok).toBe(true);
    const del = await deleteOperator(s.founder, s.uid, { id: op.id, version: op.version + 1 });
    expect(del.ok).toBe(true);
    const back = await restoreOperator(s.founder, s.uid, { id: op.id, version: op.version + 2 });
    expect(back.ok).toBe(true);
  });
});
