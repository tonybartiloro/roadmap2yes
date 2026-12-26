import { beforeAll, describe, expect, it } from "vitest";
import { removeCategory, seedDefaultCategories } from "@/features/budget/data";
import { addOption, chooseOption, loadDecisionDetail } from "@/features/decisions/data";
import type { OptionInput } from "@/features/decisions/types";
import { setEstimate } from "@/features/location-costs/data";
import {
  createCost,
  deleteCost,
  restoreCost,
  updateCost,
  type Db,
} from "@/features/other-costs/data";
import {
  loadCostsPage,
  loadCostsSummary,
  OtherCostsLoadError,
  probeCostsReady,
  totalOf,
} from "@/features/other-costs/reads";
import type { CostInput } from "@/features/other-costs/types";
import {
  addPartnerB,
  createUser,
  createWedding,
  serviceClient,
  signInAs,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";

/**
 * T3: reads and writes of the estimated costs against the real database, with the users' own clients
 * (RLS and the guard decide). The only fakes: a proxy for an old schema, for an outage and for a
 * missing `decisions/read` (the roles of the real stack cannot have budget/read without it).
 */
const TODAY = "2026-11-24";
const place = (title: string): OptionInput => ({
  title,
  comune: "Lucca",
  link: null,
  notes: null,
  pros: [],
  cons: [],
  pricePerPerson: { adultCents: null, childCents: null, infantCents: null },
  costItems: [],
});

/** A client whose `other_costs` reads answer with `error`, or whose `has_permission` for `decisions` is false. */
function fake(
  real: Db,
  mode: { table: { code?: string; message: string } } | { noDecisions: true },
): Db {
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "from" && "table" in mode) {
        return (t: string) => {
          if (t !== "other_costs") return target.from(t as "weddings");
          const chain: Record<string, unknown> = {};
          const fail = { data: null, error: mode.table };
          for (const m of ["select", "eq", "is", "order", "limit"]) chain[m] = () => chain;
          chain["then"] = (ok: (v: unknown) => unknown) => Promise.resolve(fail).then(ok);
          return chain;
        };
      }
      if (prop === "rpc" && "noDecisions" in mode) {
        return (fn: string, args: { p_area?: string }) =>
          fn === "has_permission" && args.p_area === "decisions"
            ? Promise.resolve({ data: false, error: null })
            : (target.rpc as (f: string, a: unknown) => unknown)(fn, args);
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as Db;
}

const one = (categoryId: string, patch: Partial<CostInput> = {}): CostInput => ({
  name: "Fotografo",
  categoryId,
  kind: "one_off",
  amountCents: 250_000,
  childAmountCents: null,
  quantity: null,
  included: true,
  ...patch,
});

describe("other costs: reads and writes", () => {
  let wedding: TestWedding;
  let partner: TestPartnerB;
  let family: Db;
  let cats: { id: string; name: string; version: number }[];
  const db = () => wedding.founderClient as Db;
  const uid = () => wedding.founder.id;

  async function created(input: CostInput = one(cats[0]!.id)) {
    const r = await createCost(db(), input);
    if (!r.ok) throw new Error(`createCost failed: ${r.message}`);
    return r.data;
  }

  beforeAll(async () => {
    wedding = await createWedding();
    partner = await addPartnerB(wedding);
    const done = await wedding.founderClient.rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    if (done.error) throw new Error(`complete_onboarding failed: ${done.error.message}`);
    await seedDefaultCategories(db(), wedding.weddingId);
    const rows = await wedding.founderClient
      .from("budget_categories")
      .select("id, name, version")
      .eq("wedding_id", wedding.weddingId)
      .order("sort_order");
    cats = rows.data ?? [];
    const fam = await createUser();
    await serviceClient()
      .from("memberships")
      .insert({ wedding_id: wedding.weddingId, user_id: fam.id, role: "family" });
    family = (await signInAs(fam)) as Db;
  }, 90_000);

  it("reads: an empty page is ready, with the live categories and the permission", async () => {
    const page = await loadCostsPage(db());
    expect(page).toMatchObject({ ready: true, costs: [], canReadDecisions: true });
    if (!page.ready) return;
    expect(page.categories.length).toBe(cats.length);
    expect(page.context).not.toBeNull();
  });

  it("create, update, delete and restore round-trip; the version moves", async () => {
    const { id, version } = await created(one(cats[0]!.id, { name: "Fiori" }));
    const upd = await updateCost(db(), uid(), {
      ...one(cats[1]!.id, { name: "Fiori ai tavoli", kind: "per_unit", quantity: 12 }),
      id,
      version,
    });
    expect(upd).toMatchObject({ ok: true });
    const page = await loadCostsPage(db());
    expect(page.ready && page.costs.find((c) => c.id === id)).toMatchObject({
      name: "Fiori ai tavoli",
      categoryId: cats[1]!.id,
      kind: "per_unit",
      quantity: 12,
      childAmountCents: null,
    });
    const v2 = upd.ok ? upd.data.version : 0;
    expect(page.ready && page.costs.find((c) => c.id === id)?.version).toBe(v2);
    const del = await deleteCost(db(), uid(), { id, version: v2 });
    expect(del).toMatchObject({ ok: true });
    const gone = await loadCostsPage(db());
    expect(gone.ready && gone.costs.some((c) => c.id === id)).toBe(false);
    const v3 = del.ok ? del.data.version : 0;
    expect(await restoreCost(db(), uid(), { id, version: v3 })).toMatchObject({ ok: true });
    const back = await loadCostsPage(db());
    expect(back.ready && back.costs.some((c) => c.id === id)).toBe(true);
  });

  it("a stale update is a conflict that names who changed it and never overwrites (AC13)", async () => {
    const { id, version } = await created(one(cats[0]!.id, { name: "Musica" }));
    const theirs = await updateCost(partner.client as Db, partner.user.id, {
      ...one(cats[0]!.id, { name: "Musica dal vivo", amountCents: 300_000 }),
      id,
      version,
    });
    expect(theirs.ok).toBe(true);
    const mine = await updateCost(db(), uid(), {
      ...one(cats[0]!.id, { name: "DJ" }),
      id,
      version,
    });
    expect(mine).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { current: { name: "Musica dal vivo", amountCents: 300_000, included: true } },
    });
    const page = await loadCostsPage(db());
    expect(page.ready && page.costs.find((c) => c.id === id)?.name).toBe("Musica dal vivo");
  });

  it("an update after the other partner deleted the cost is a conflict, not a silent restore", async () => {
    const { id, version } = await created(one(cats[0]!.id, { name: "Torta" }));
    await deleteCost(partner.client as Db, partner.user.id, { id, version });
    const mine = await updateCost(db(), uid(), { ...one(cats[0]!.id), id, version });
    expect(mine).toMatchObject({ ok: false, code: "conflict" });
    const page = await loadCostsPage(db());
    expect(page.ready && page.costs.some((c) => c.id === id)).toBe(false);
  });

  it("two costs created together both stay", async () => {
    const [a, b] = await Promise.all([
      createCost(db(), one(cats[0]!.id, { name: "Gemello A" })),
      createCost(partner.client as Db, one(cats[0]!.id, { name: "Gemello B" })),
    ]);
    expect(a.ok && b.ok).toBe(true);
  });

  it("without budget/write the guard says 42501 and the text is 'Non puoi modificare i costi.'", async () => {
    const r = await createCost(family, one(cats[0]!.id));
    expect(r).toMatchObject({
      ok: false,
      code: "forbidden",
      message: "Non puoi modificare i costi.",
    });
  });

  it("the 100th live cost is the last: the 101st and a restore at 100 say 'Hai raggiunto i 100 costi.' (AC3)", async () => {
    const w = await createWedding();
    const onboard = await w.founderClient.rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    if (onboard.error) throw new Error(onboard.error.message);
    const fdb = w.founderClient as Db;
    await seedDefaultCategories(fdb, w.weddingId);
    const cat = (
      await fdb.from("budget_categories").select("id").eq("wedding_id", w.weddingId).limit(1)
    ).data?.[0]?.id;
    if (!cat) throw new Error("no category");
    const first = await createCost(fdb, one(cat, { name: "Primo" }));
    if (!first.ok) throw new Error(first.message);
    // "Primo" + 99 = 100 live; deleting "Primo" leaves room for exactly one more
    const rows = Array.from({ length: 99 }, (_, i) => ({
      wedding_id: w.weddingId,
      category_id: cat,
      name: `Costo ${i}`,
      kind: "one_off",
      amount_cents: 100,
    }));
    const bulk = await serviceClient().from("other_costs").insert(rows);
    expect(bulk.error).toBeNull();
    const del = await deleteCost(fdb, w.founder.id, {
      id: first.data.id,
      version: first.data.version,
    });
    if (!del.ok) throw new Error(del.message);
    const filler = await createCost(fdb, one(cat, { name: "Ultimo" }));
    const over = await createCost(fdb, one(cat, { name: "Troppo" }));
    expect(filler.ok).toBe(true);
    expect(over).toMatchObject({
      ok: false,
      code: "too_many_costs",
      message: "Hai raggiunto i 100 costi.",
    });
    expect(
      await restoreCost(fdb, w.founder.id, { id: first.data.id, version: del.data.version }),
    ).toMatchObject({ ok: false, code: "too_many_costs", message: "Hai raggiunto i 100 costi." });
    const page = await loadCostsPage(fdb);
    expect(page.ready && page.costs.length).toBe(100);
  }, 60_000);

  it("a deleted category: no new cost, no change of fields, delete and move out are fine (P8)", async () => {
    const cat = cats[cats.length - 1]!;
    const { id, version } = await created(one(cat.id, { name: "Abito" }));
    const other = await created(one(cat.id, { name: "Anello" }));
    const removed = await removeCategory(db(), uid(), { categoryId: cat.id, version: cat.version });
    expect(removed.ok).toBe(true);
    const into = await createCost(db(), one(cat.id, { name: "Nuovo" }));
    expect(into).toMatchObject({ ok: false, code: "category_deleted" });
    expect(into.ok ? "" : into.message).toBe("Scegli una nuova categoria");
    const page = await loadCostsPage(db());
    if (!page.ready) throw new Error("not ready");
    expect(page.categories.some((c) => c.id === cat.id)).toBe(false);
    expect(page.costs.find((c) => c.id === id)?.categoryId).toBe(cat.id);
    const same = await updateCost(db(), uid(), {
      ...one(cat.id, { name: "Abito 2" }),
      id,
      version,
    });
    expect(same).toMatchObject({ ok: false, code: "category_deleted" });
    const moved = await updateCost(db(), uid(), {
      ...one(cats[0]!.id, { name: "Abito" }),
      id,
      version,
    });
    expect(moved.ok).toBe(true);
    // delete and restore stay possible inside a deleted category
    const del = await deleteCost(db(), uid(), { id: other.id, version: other.version });
    expect(del).toMatchObject({ ok: true });
    const v2 = del.ok ? del.data.version : 0;
    expect(await restoreCost(db(), uid(), { id: other.id, version: v2 })).toMatchObject({
      ok: true,
    });
  });

  it("the old schema is 'not ready'; any other error is a loading error, never 'not ready' (QA-1)", async () => {
    for (const code of ["PGRST205", "42P01"]) {
      expect(await loadCostsPage(fake(db(), { table: { code, message: "missing" } }))).toEqual({
        ready: false,
      });
    }
    const broken = fake(db(), { table: { code: "XX000", message: "boom" } });
    await expect(loadCostsPage(broken)).rejects.toBeInstanceOf(OtherCostsLoadError);
    const net = fake(db(), { table: { message: "fetch failed" } });
    await expect(loadCostsPage(net)).rejects.toMatchObject({ infra: "unreachable" });
  });

  it("the card loader never throws: old schema 'off', failure 'error' (Budget stays open)", async () => {
    const old = await loadCostsSummary(fake(db(), { table: { code: "PGRST205", message: "m" } }));
    expect(old).toEqual({ status: "off" });
    const bad = await loadCostsSummary(fake(db(), { table: { code: "XX000", message: "m" } }));
    expect(bad).toEqual({ status: "error" });
  });

  it("first use: no costs and no location is 'to_enter' with no figure, never '0' (REV-1, AC1)", async () => {
    const w = await createWedding();
    const onboard = await w.founderClient.rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    if (onboard.error) throw new Error(onboard.error.message);
    const fdb = w.founderClient as Db;
    await seedDefaultCategories(fdb, w.weddingId);
    const cat = (
      await fdb.from("budget_categories").select("id").eq("wedding_id", w.weddingId).limit(1)
    ).data?.[0]?.id;
    if (!cat) throw new Error("no category");
    const empty = {
      status: "ready",
      count: 0,
      state: "to_enter",
      totalCents: null,
      sources: [],
      staleCount: 0,
    };
    expect(await loadCostsSummary(fdb)).toEqual(empty);
    await createCost(fdb, one(cat, { included: false }));
    expect(await loadCostsSummary(fdb)).toEqual({ ...empty, count: 1 });
  }, 60_000);

  it("the cheap probe: table missing is false, any other error throws (REV-4)", async () => {
    expect(await probeCostsReady(db())).toBe(true);
    expect(await probeCostsReady(fake(db(), { table: { code: "PGRST205", message: "m" } }))).toBe(
      false,
    );
    await expect(
      probeCostsReady(fake(db(), { table: { code: "XX000", message: "m" } })),
    ).rejects.toBeInstanceOf(OtherCostsLoadError);
  });

  it("the probe sees a REAL missing table (404 from PostgREST) as not ready (QA-1)", async () => {
    // Same server, a table that does not exist: the error has to come over the wire, not from a fake.
    const missing = new Proxy(db(), {
      get(target, prop) {
        if (prop === "from")
          return (t: string) =>
            target.from(t === "other_costs" ? ("no_such_costs" as "weddings") : (t as "weddings"));
        const value = Reflect.get(target, prop);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as Db;
    expect(await probeCostsReady(missing)).toBe(false);
    expect(await loadCostsSummary(missing)).toEqual({ status: "off" });
  });

  it("without decisions/read: no context, no headcount, no location, never a fallback number (D5)", async () => {
    const page = await loadCostsPage(fake(db(), { noDecisions: true }));
    if (!page.ready) throw new Error("not ready");
    expect(page).toMatchObject({
      canReadDecisions: false,
      context: null,
      headcount: null,
      locations: [],
    });
    const gt = totalOf(page);
    expect(gt.state).toBe("no_location_access");
    expect(gt.total).toBeNull();
    const card = await loadCostsSummary(fake(db(), { noDecisions: true }));
    expect(card).toMatchObject({ status: "ready", state: "no_location_access", totalCents: null });
  });

  it("with a chosen location and a number: the total is location + counted costs, as a string (AC7, AC10)", async () => {
    const w = await createWedding();
    const onboard = await w.founderClient.rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    if (onboard.error) throw new Error(onboard.error.message);
    const fdb = w.founderClient as Db;
    await seedDefaultCategories(fdb, w.weddingId);
    const cat = (
      await fdb.from("budget_categories").select("id").eq("wedding_id", w.weddingId).limit(1)
    ).data?.[0]?.id;
    if (!cat) throw new Error("no category");
    const view = await loadDecisionDetail(fdb, "location", { userId: w.founder.id, today: TODAY });
    if (!view) throw new Error("no location decision");
    const added = await addOption(fdb, { decisionId: view.id, option: place("Villa Finta") });
    if (!added.ok) throw new Error("addOption failed");
    const patched = await fdb
      .from("decision_options")
      .update({ price_adult_cents: 10_000 })
      .eq("id", added.data.optionId);
    expect(patched.error).toBeNull();
    const fresh = await loadDecisionDetail(fdb, "location", { userId: w.founder.id, today: TODAY });
    const chosen = await chooseOption(fdb, w.founder.id, {
      decisionId: view.id,
      optionId: added.data.optionId,
      expectedVersion: fresh?.version ?? 1,
    });
    if (!chosen.ok) throw new Error(chosen.message);
    const est = await setEstimate(fdb, {
      weddingId: w.weddingId,
      source: "manual",
      manual: { adults: 10, children: 0, infants: 0 },
    });
    expect(est.ok).toBe(true);
    await createCost(fdb, one(cat, { amountCents: 50_000 }));
    await createCost(fdb, one(cat, { name: "Extra", amountCents: 7_000, included: false }));
    const page = await loadCostsPage(fdb);
    if (!page.ready) throw new Error("not ready");
    expect(page.locations.map((l) => l.title)).toEqual(["Villa Finta"]);
    expect(page.headcount?.main.adults).toBe(10);
    const gt = totalOf(page);
    expect(gt).toMatchObject({ state: "complete", total: 150_000n, withExtras: 157_000n });
    expect(await loadCostsSummary(fdb)).toEqual({
      status: "ready",
      count: 2,
      state: "complete",
      totalCents: "150000",
      // the optional extra is not an expense
      sources: [
        { id: added.data.optionId, cents: 100_000 },
        { id: page.costs[0]!.id, cents: 50_000 },
      ],
      staleCount: 0,
    });
  }, 60_000);
});
