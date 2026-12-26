import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_BUDGET_CATEGORIES } from "@/content/budget-categories";
import { budgetTotals, budgetWarnings, upcomingPayments } from "@/domain/budget";
import {
  addCategory,
  addItem,
  addPayment,
  BudgetLoadError,
  loadBudget,
  moveAndDeleteCategory,
  removeCategory,
  removeItem,
  removePayment,
  restoreCategory,
  restoreItem,
  seedDefaultCategories,
  setTotal,
  type Db,
  updateItemSupplier,
  updateCategory,
  updateItem,
  updateItemPlanned,
  updatePayment,
} from "@/features/budget/data";
import { budgetInput, withSupplierNames } from "@/features/budget/model";
import type { ItemInput, PaymentInput } from "@/features/budget/types";
import {
  addOption,
  chooseOption,
  loadDecisionDetail,
  removeOption,
  reopenDecision,
} from "@/features/decisions/data";
import { loadHomeData } from "@/features/home/data";
import { bringToBudget } from "@/features/location-costs/data";
import { bringCostToBudget, createCost, deleteCost, updateCost } from "@/features/other-costs/data";
import { loadSupplierNames } from "@/features/suppliers/reads";
import {
  addPartnerB,
  createWedding,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";

/**
 * T13: the Budget data layer against the local stack, with the users' own clients (RLS is the only
 * authorization). Nothing here imports Next.js.
 */
describe("budget data", () => {
  let wedding: TestWedding;
  let partnerB: TestPartnerB;
  const db = () => wedding.founderClient;
  const me = () => ({ userId: wedding.founder.id });

  const item = (overrides: Partial<ItemInput> = {}): ItemInput => ({
    description: "Menu",
    status: "planned",
    plannedCents: 100_000,
    agreedCents: null,
    ...overrides,
  });
  const payment = (overrides: Partial<PaymentInput> = {}): PaymentInput => ({
    kind: "deposit",
    amountCents: 20_000,
    dueDate: "2027-01-15",
    paid: false,
    paidOn: null,
    ...overrides,
  });

  async function category(key: string) {
    const snapshot = await loadBudget(db(), me());
    const found = snapshot.categories.find((c) => c.defaultKey === key);
    if (!found) throw new Error(`missing category ${key}`);
    return found;
  }

  beforeAll(async () => {
    wedding = await createWedding();
    partnerB = await addPartnerB(wedding);
    await seedDefaultCategories(wedding.founderClient);
  });

  it("seedDefaultCategories is idempotent, even when both partners run it together", async () => {
    await Promise.all([
      seedDefaultCategories(db()),
      seedDefaultCategories(partnerB.client),
      seedDefaultCategories(db()),
    ]);
    const a = await loadBudget(db(), me());
    const rows = await db()
      .from("budget_categories")
      .select("default_key")
      .eq("wedding_id", a.weddingId);
    const keys = (rows.data ?? []).map((r) => r.default_key);
    expect(keys).toHaveLength(DEFAULT_BUDGET_CATEGORIES.length);
    expect(new Set(keys).size).toBe(keys.length);
    expect(a.categories.map((c) => c.name)).toContain("Catering");
  });

  it("a plain read writes nothing; only the overview's lazy fallback seeds an old wedding", async () => {
    const old = await createWedding();
    const ctx = { userId: old.founder.id };
    expect((await loadBudget(old.founderClient, ctx)).categories).toEqual([]);
    const seeded = await loadBudget(old.founderClient, { ...ctx, seedMissing: true });
    expect(seeded.categories).toHaveLength(DEFAULT_BUDGET_CATEGORIES.length);
  });

  it("a seed refused by the database is an error, not an empty page", async () => {
    const refusing = {
      from: () => ({
        select: () => ({
          eq: () => ({ not: async () => ({ data: [], error: null }) }),
        }),
        insert: async () => ({ error: { code: "42501", message: "denied" } }),
      }),
    } as unknown as Db;
    await expect(seedDefaultCategories(refusing, "w")).rejects.toBeInstanceOf(BudgetLoadError);
  });

  it("after the move, a failure says the items were moved and asks for a refresh", async () => {
    const failing = {
      rpc: async () => ({ data: 2, error: null }),
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: { message: "fetch failed" } }),
          }),
        }),
      }),
    } as unknown as Db;
    const result = await moveAndDeleteCategory(failing, "u", { fromId: "a", toId: "b" });
    expect(result).toMatchObject({ ok: false, code: "moved_not_deleted" });
    if (!result.ok) expect(result.message).toContain("Ho spostato le voci");
  });

  it("a total is a new version: nothing is overwritten, newest first, author and reason kept", async () => {
    expect((await loadBudget(db(), me())).versions).toEqual([]);
    expect(await setTotal(db(), { totalCents: 2_500_000, reason: null })).toMatchObject({
      ok: true,
    });
    expect(
      await setTotal(partnerB.client, { totalCents: 3_000_000, reason: "Regalo dei nonni" }),
    ).toMatchObject({ ok: true });
    const { versions } = await loadBudget(db(), me());
    expect(versions.map((v) => v.totalCents)).toEqual([3_000_000, 2_500_000]);
    expect(versions[0]).toMatchObject({ reason: "Regalo dei nonni" });
    expect(versions[0]!.authorName).not.toBe("Il sistema");
    expect(versions[0]!.authorName).not.toBe(versions[1]!.authorName);
  });

  it("refuses a negative or too large total with a clean message", async () => {
    const negative = await setTotal(db(), { totalCents: -1, reason: null });
    expect(negative).toMatchObject({ ok: false, code: "invalid_amount" });
    const huge = await setTotal(db(), { totalCents: 100_000_000_001, reason: null });
    expect(huge).toMatchObject({ ok: false, code: "invalid_amount" });
    if (!negative.ok) expect(negative.message).toContain("1.500,00");
  });

  it("lowering the total below the Concordato is allowed and warns", async () => {
    const cat = await category("catering");
    const added = await addItem(db(), {
      categoryId: cat.id,
      item: item({ status: "agreed", plannedCents: 100_000, agreedCents: 400_000 }),
    });
    expect(added.ok).toBe(true);
    expect(await setTotal(db(), { totalCents: 300_000, reason: "Ridotto" })).toMatchObject({
      ok: true,
    });
    const snapshot = await loadBudget(db(), me());
    const warnings = budgetWarnings(budgetInput(snapshot));
    expect(warnings.map((w) => w.kind)).toContain("total-over");
    // Back to a comfortable total for the next tests.
    await setTotal(db(), { totalCents: 3_000_000, reason: null });
  });

  it("adds a custom category after the defaults, renames it and sets Assegnato", async () => {
    const added = await addCategory(db(), { name: "Bomboniere", assignedCents: 50_000 });
    if (!added.ok) throw new Error(added.message);
    let snapshot = await loadBudget(db(), me());
    const custom = snapshot.categories.find((c) => c.id === added.data.categoryId)!;
    expect(custom).toMatchObject({ name: "Bomboniere", assignedCents: 50_000, defaultKey: null });
    expect(snapshot.categories.at(-1)!.id).toBe(custom.id);

    const renamed = await updateCategory(db(), wedding.founder.id, {
      categoryId: custom.id,
      version: custom.version,
      name: "Bomboniere e regali",
      assignedCents: null,
    });
    expect(renamed).toMatchObject({ ok: true });
    snapshot = await loadBudget(db(), me());
    expect(snapshot.categories.find((c) => c.id === custom.id)).toMatchObject({
      name: "Bomboniere e regali",
      assignedCents: null,
    });
  });

  it("a stale category version is a conflict with the other partner's name, never an overwrite", async () => {
    const cat = await category("fiori-allestimento");
    const first = await updateCategory(partnerB.client, partnerB.user.id, {
      categoryId: cat.id,
      version: cat.version,
      assignedCents: 200_000,
    });
    expect(first).toMatchObject({ ok: true });
    const stale = await updateCategory(db(), wedding.founder.id, {
      categoryId: cat.id,
      version: cat.version,
      assignedCents: 999_900,
    });
    expect(stale).toMatchObject({ ok: false, code: "conflict" });
    if (stale.ok || !("conflict" in stale)) throw new Error("expected a conflict");
    expect(stale.conflict.current).toMatchObject({ assignedCents: 200_000 });
    expect(stale.conflict.changedByName).toBeTruthy();
    expect((await category("fiori-allestimento")).assignedCents).toBe(200_000);
  });

  it("totals: planned, agreed, paid, remaining; payments exclude deleted items; upcoming in due order", async () => {
    const cat = await category("musica");
    const dj = await addItem(db(), {
      categoryId: cat.id,
      item: item({
        description: "DJ",
        status: "agreed",
        plannedCents: 80_000,
        agreedCents: 90_000,
      }),
    });
    const cancelled = await addItem(db(), {
      categoryId: cat.id,
      item: item({ description: "Band", status: "cancelled", plannedCents: 500_000 }),
    });
    if (!dj.ok || !cancelled.ok) throw new Error("items");
    const late = await addPayment(db(), {
      itemId: dj.data.itemId,
      payment: payment({ kind: "balance", amountCents: 50_000, dueDate: "2027-08-01" }),
    });
    const early = await addPayment(db(), {
      itemId: dj.data.itemId,
      payment: payment({ amountCents: 30_000, dueDate: "2027-02-01" }),
    });
    const paid = await addPayment(db(), {
      itemId: dj.data.itemId,
      payment: payment({
        kind: "other",
        amountCents: 10_000,
        paid: true,
        paidOn: "2026-11-20",
        dueDate: null,
      }),
    });
    if (!late.ok || !early.ok || !paid.ok) throw new Error("payments");

    const snapshot = await loadBudget(db(), me());
    const input = budgetInput(snapshot);
    const totals = budgetTotals(input).categories.find((c) => c.categoryId === cat.id)!;
    expect(totals).toMatchObject({
      planned: 80_000,
      agreed: 90_000,
      paid: 10_000,
      remaining: 80_000,
    });
    expect(
      upcomingPayments(input, "2026-11-24")
        .filter((p) => p.categoryId === cat.id)
        .map((p) => p.paymentId),
    ).toEqual([early.data.paymentId, late.data.paymentId]);

    // Deleting the item hides it and its payments from every aggregate; Annulla brings them back.
    const removed = await removeItem(db(), wedding.founder.id, {
      itemId: dj.data.itemId,
      version: snapshot.items.find((i) => i.id === dj.data.itemId)!.version,
    });
    if (!removed.ok) throw new Error(removed.message);
    let after = await loadBudget(db(), me());
    expect(after.items.some((i) => i.id === dj.data.itemId)).toBe(false);
    expect(after.payments.some((p) => p.itemId === dj.data.itemId)).toBe(false);
    expect(
      upcomingPayments(budgetInput(after), "2026-11-24").some((p) => p.itemId === dj.data.itemId),
    ).toBe(false);

    const restored = await restoreItem(db(), wedding.founder.id, {
      itemId: dj.data.itemId,
      version: removed.data.version,
    });
    expect(restored).toMatchObject({ ok: true });
    after = await loadBudget(db(), me());
    expect(after.payments.filter((p) => p.itemId === dj.data.itemId)).toHaveLength(3);
  });

  it("edits an item and a payment with versions; a stale payment is a conflict", async () => {
    const cat = await category("fedi");
    const added = await addItem(db(), { categoryId: cat.id, item: item({ description: "Fedi" }) });
    if (!added.ok) throw new Error(added.message);
    let snapshot = await loadBudget(db(), me());
    const row = snapshot.items.find((i) => i.id === added.data.itemId)!;
    const agreed = await updateItem(db(), wedding.founder.id, {
      itemId: row.id,
      version: row.version,
      item: item({
        description: "Fedi",
        status: "agreed",
        plannedCents: 100_000,
        agreedCents: 120_000,
      }),
    });
    expect(agreed).toMatchObject({ ok: true });

    const pay = await addPayment(db(), { itemId: row.id, payment: payment() });
    if (!pay.ok) throw new Error(pay.message);
    snapshot = await loadBudget(db(), me());
    const p = snapshot.payments.find((x) => x.id === pay.data.paymentId)!;
    expect(
      await updatePayment(partnerB.client, partnerB.user.id, {
        paymentId: p.id,
        version: p.version,
        payment: payment({ paid: true, paidOn: "2026-11-24" }),
      }),
    ).toMatchObject({ ok: true });
    const stale = await updatePayment(db(), wedding.founder.id, {
      paymentId: p.id,
      version: p.version,
      payment: payment({ amountCents: 1 }),
    });
    expect(stale).toMatchObject({ ok: false, code: "conflict" });
    if (stale.ok || !("conflict" in stale)) throw new Error("expected a conflict");
    expect(stale.conflict.current).toMatchObject({ paid: true, paidOn: "2026-11-24" });

    // Soft delete and Annulla of a payment.
    const current = (await loadBudget(db(), me())).payments.find((x) => x.id === p.id)!;
    const removed = await removePayment(db(), wedding.founder.id, {
      paymentId: p.id,
      version: current.version,
    });
    expect(removed).toMatchObject({ ok: true });
    expect((await loadBudget(db(), me())).payments.some((x) => x.id === p.id)).toBe(false);
  });

  it("an empty category is deleted and restored; one with items is refused with a clear message", async () => {
    const added = await addCategory(db(), { name: "Da tenere" });
    if (!added.ok) throw new Error(added.message);
    const target = await category("viaggio-nozze");
    const withItem = await addItem(db(), {
      categoryId: target.id,
      item: item({ description: "Hotel" }),
    });
    expect(withItem.ok).toBe(true);

    const refused = await removeCategory(db(), wedding.founder.id, {
      categoryId: target.id,
      version: (await loadBudget(db(), me())).categories.find((c) => c.id === target.id)!.version,
    });
    expect(refused).toMatchObject({ ok: false, code: "category_not_empty" });
    if (!refused.ok) expect(refused.message).toMatch(/spostale/i);

    const fresh = (await loadBudget(db(), me())).categories.find(
      (c) => c.id === added.data.categoryId,
    )!;
    const removed = await removeCategory(db(), wedding.founder.id, {
      categoryId: fresh.id,
      version: fresh.version,
    });
    if (!removed.ok) throw new Error(removed.message);
    expect(
      (await loadBudget(db(), me())).categories.some((c) => c.id === added.data.categoryId),
    ).toBe(false);
    const restored = await restoreCategory(db(), wedding.founder.id, {
      categoryId: fresh.id,
      version: removed.data.version,
    });
    expect(restored).toMatchObject({ ok: true });
    expect(
      (await loadBudget(db(), me())).categories.some((c) => c.id === added.data.categoryId),
    ).toBe(true);
  });

  it("'Sposta in…' moves the items, resets Assegnato of the source and deletes it; Annulla restores it empty", async () => {
    const from = await addCategory(db(), { name: "Da svuotare", assignedCents: 700_000 });
    const to = await addCategory(db(), { name: "Destinazione", assignedCents: 100_000 });
    if (!from.ok || !to.ok) throw new Error("categories");
    for (const description of ["Uno", "Due"]) {
      const added = await addItem(db(), {
        categoryId: from.data.categoryId,
        item: item({ description }),
      });
      if (!added.ok) throw new Error(added.message);
    }

    const moved = await moveAndDeleteCategory(db(), wedding.founder.id, {
      fromId: from.data.categoryId,
      toId: to.data.categoryId,
    });
    if (!moved.ok) throw new Error(moved.message);
    expect(moved.data.moved).toBe(2);

    const snapshot = await loadBudget(db(), me());
    expect(snapshot.categories.some((c) => c.id === from.data.categoryId)).toBe(false);
    expect(snapshot.items.filter((i) => i.categoryId === to.data.categoryId)).toHaveLength(2);
    // The destination keeps its own Assegnato.
    expect(snapshot.categories.find((c) => c.id === to.data.categoryId)!.assignedCents).toBe(
      100_000,
    );

    const restored = await restoreCategory(db(), wedding.founder.id, {
      categoryId: from.data.categoryId,
      version: moved.data.version,
    });
    expect(restored).toMatchObject({ ok: true });
    const again = await loadBudget(db(), me());
    const back = again.categories.find((c) => c.id === from.data.categoryId)!;
    expect(back.assignedCents).toBeNull();
    expect(again.items.filter((i) => i.categoryId === from.data.categoryId)).toHaveLength(0);
  });

  it("moving into the same or a missing category fails with an allowlisted message", async () => {
    const cat = await category("catering");
    const same = await moveAndDeleteCategory(db(), wedding.founder.id, {
      fromId: cat.id,
      toId: cat.id,
    });
    expect(same).toMatchObject({ ok: false, code: "same_category" });
    const missing = await moveAndDeleteCategory(db(), wedding.founder.id, {
      fromId: cat.id,
      toId: "00000000-0000-4000-8000-000000000000",
    });
    expect(missing).toMatchObject({ ok: false, code: "category_not_found" });
  });

  it("two partners change an item's supplier: conflict, never an overwrite; the name reaches Home", async () => {
    const { weddingId, categories } = await loadBudget(db(), me());
    const supplier = async (name: string) => {
      const row = await db()
        .from("suppliers")
        .insert({ wedding_id: weddingId, name })
        .select("id")
        .single();
      if (row.error) throw row.error;
      return row.data.id;
    };
    const flowers = await supplier("Fiori Prova");
    const photos = await supplier("Foto Prova");
    const added = await addItem(db(), {
      categoryId: categories[0]!.id,
      item: item({ description: "Bouquet", status: "agreed", agreedCents: 60_000 }),
    });
    if (!added.ok) throw new Error(added.message);
    const { itemId } = added.data;
    const paid = await addPayment(db(), {
      itemId,
      payment: payment({ dueDate: "2027-01-02" }),
    });
    if (!paid.ok) throw new Error(paid.message);

    const given = await updateItemSupplier(db(), wedding.founder.id, {
      itemId,
      version: 1,
      supplierId: flowers,
    });
    expect(given).toMatchObject({ ok: true, data: { version: 2 } });

    const stale = { itemId, version: 1 };
    expect(
      await updateItemSupplier(partnerB.client, partnerB.user.id, { ...stale, supplierId: photos }),
    ).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { current: { supplierId: flowers } },
    });
    // the same choice as the other partner: already saved
    expect(
      await updateItemSupplier(partnerB.client, partnerB.user.id, {
        ...stale,
        supplierId: flowers,
      }),
    ).toEqual({ ok: true, data: { version: 2 } });

    const names = await loadSupplierNames(db());
    const snapshot = withSupplierNames(await loadBudget(db(), me()), names);
    expect(snapshot.items.find((i) => i.id === itemId)?.supplierId).toBe(flowers);
    const upcoming = upcomingPayments(budgetInput(snapshot), "2027-01-01");
    expect(upcoming.find((p) => p.itemId === itemId)?.supplierName).toBe("Fiori Prova");

    const home = await loadHomeData(db(), wedding.founder.id, { today: "2027-01-01" });
    if (!home?.payments.ok) throw new Error("Home without payments");
    expect(home.payments.data.open.find((p) => p.itemId === itemId)?.supplierName).toBe(
      "Fiori Prova",
    );

    expect(
      await updateItemSupplier(db(), wedding.founder.id, { itemId, version: 2, supplierId: null }),
    ).toMatchObject({ ok: true });

    // deleted by the partner meanwhile: nothing is written
    expect(
      await removeItem(partnerB.client, partnerB.user.id, { itemId, version: 3 }),
    ).toMatchObject({ ok: true });
    for (const version of [3, 4]) {
      expect(
        await updateItemSupplier(db(), wedding.founder.id, { itemId, version, supplierId: photos }),
      ).toMatchObject({ ok: false, code: "not_found" });
    }
  });

  it("another wedding sees and writes nothing of this one", async () => {
    const other = await createWedding();
    const theirs = await loadBudget(other.founderClient, { userId: other.founder.id });
    expect(theirs.weddingId).not.toBe((await loadBudget(db(), me())).weddingId);
    expect(theirs.versions).toEqual([]);
    expect(theirs.items).toEqual([]);
    const cat = await category("catering");
    const attempt = await addItem(other.founderClient, {
      categoryId: cat.id,
      item: item({ description: "Intruso" }),
    });
    expect(attempt).toMatchObject({ ok: false });
    const rename = await updateCategory(other.founderClient, other.founder.id, {
      categoryId: cat.id,
      version: cat.version,
      name: "Hackerata",
    });
    expect(rename).toMatchObject({ ok: false });
    expect((await category("catering")).name).toBe("Catering");
  });
});

/** FEAT-2026-006 T10: the Budget side of the location link, against the real database. */
describe("budget data: linked location items", () => {
  let wedding: TestWedding;
  let partnerB: TestPartnerB;
  const db = () => wedding.founderClient;
  const me = () => ({ userId: wedding.founder.id });

  async function category(key: string) {
    const found = (await loadBudget(db(), me())).categories.find((c) => c.defaultKey === key);
    if (!found) throw new Error(`missing category ${key}`);
    return found;
  }

  async function locationView() {
    const view = await loadDecisionDetail(db(), "location", {
      userId: wedding.founder.id,
      today: "2026-11-24",
    });
    if (!view) throw new Error("location decision missing");
    return view;
  }

  beforeAll(async () => {
    wedding = await createWedding();
    partnerB = await addPartnerB(wedding);
    const done = await db().rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    if (done.error) throw new Error(`complete_onboarding failed: ${done.error.message}`);
    await seedDefaultCategories(db());
  }, 60_000);

  it("without linked items loadBudget carries no location data; items have no link", async () => {
    await addItem(db(), {
      categoryId: (await loadBudget(db(), me())).categories[0]!.id,
      item: { description: "Menu", status: "planned", plannedCents: 100, agreedCents: null },
    });
    const s = await loadBudget(db(), me());
    expect(s.linkedLocations).toBeUndefined();
    expect(s.estimateContext).toBeUndefined();
    expect(s.items.every((i) => i.locationOptionId === null)).toBe(true);
  });

  it("a linked item brings its location and the estimate context; the states follow the location", async () => {
    const detail = await locationView();
    const added = await addOption(db(), {
      decisionId: detail.id,
      option: {
        title: "Villa Bella",
        comune: null,
        link: null,
        notes: null,
        pros: [],
        cons: [],
        pricePerPerson: { adultCents: 10_000, childCents: null, infantCents: null },
        costItems: [],
      },
    });
    if (!added.ok) throw new Error("addOption failed");
    const optionId = added.data.optionId;
    const fresh = await locationView();
    const chosen = await chooseOption(db(), wedding.founder.id, {
      decisionId: fresh.id,
      optionId,
      expectedVersion: fresh.version,
    });
    expect(chosen.ok).toBe(true);
    const brought = await bringToBudget(db(), {
      optionId,
      description: "Location: Villa Bella",
      plannedCents: 123_400,
    });
    expect(brought.ok).toBe(true);

    const s = await loadBudget(db(), { ...me(), withLinkedLocations: true });
    const linked = s.items.find((i) => i.locationOptionId === optionId)!;
    expect(linked).toMatchObject({ description: "Location: Villa Bella", plannedCents: 123_400 });
    expect(s.linkedLocations).toEqual([
      expect.objectContaining({
        id: optionId,
        title: "Villa Bella",
        status: "chosen",
        deletedAt: null,
        prices: { adultCents: 10_000, childCents: null, infantCents: null },
      }),
    ]);
    expect(s.estimateContext).toMatchObject({ writesReady: true });

    // reopened: the location is a candidate again, the item stays
    const reopened = await reopenDecision(db(), wedding.founder.id, {
      decisionId: fresh.id,
      reason: "Ripensamento",
      expectedVersion: (await locationView()).version,
    });
    expect(reopened.ok).toBe(true);
    expect(
      (await loadBudget(db(), { ...me(), withLinkedLocations: true })).linkedLocations?.[0]?.status,
    ).toBe("candidate");
    // deleted: still readable, with `deletedAt`
    const opt = (await locationView()).options.find((o) => o.id === optionId)!;
    await removeOption(db(), wedding.founder.id, { optionId, version: opt.version });
    const after = await loadBudget(db(), { ...me(), withLinkedLocations: true });
    expect(after.linkedLocations?.[0]?.deletedAt).not.toBeNull();
    expect(after.items.find((i) => i.id === linked.id)).toBeDefined();
  }, 60_000);

  it("the location data is opt-in (REV-35) and 'Annulla' of a removed linked item says the location is already there (REV-33)", async () => {
    const detail = await locationView();
    const added = await addOption(db(), {
      decisionId: detail.id,
      option: {
        title: "Casale",
        comune: null,
        link: null,
        notes: null,
        pros: [],
        cons: [],
        pricePerPerson: { adultCents: null, childCents: null, infantCents: null },
        costItems: [
          {
            id: "6f0c0000-0000-4000-8000-0000000000aa",
            name: "Sala",
            kind: "one_off",
            amountCents: 50_000,
            childAmountCents: null,
            included: true,
          },
        ],
      },
    });
    if (!added.ok) throw new Error("addOption failed");
    const optionId = added.data.optionId;
    const fresh = await locationView();
    const chosen = await chooseOption(db(), wedding.founder.id, {
      decisionId: fresh.id,
      optionId,
      expectedVersion: fresh.version,
    });
    expect(chosen.ok).toBe(true);
    const bring = () =>
      bringToBudget(db(), { optionId, description: "Location: Casale", plannedCents: 50_000 });
    const first = await bring();
    if (!first.ok) throw new Error(`bring failed: ${first.message}`);

    // the overview and Home do not load the locations; only the category page asks for them
    const plain = await loadBudget(db(), me());
    expect(plain.items.some((i) => i.locationOptionId === optionId)).toBe(true);
    expect(plain.linkedLocations).toBeUndefined();
    expect(
      (await loadBudget(db(), { ...me(), withLinkedLocations: true })).linkedLocations,
    ).toEqual(expect.arrayContaining([expect.objectContaining({ id: optionId })]));

    const removed = await removeItem(db(), wedding.founder.id, {
      itemId: first.data.itemId,
      version: first.data.version,
    });
    if (!removed.ok) throw new Error("removeItem failed");
    expect((await bring()).ok).toBe(true);
    expect(
      await restoreItem(db(), wedding.founder.id, {
        itemId: first.data.itemId,
        version: removed.data.version,
      }),
    ).toMatchObject({
      ok: false,
      code: "already_linked",
      message: "Questa location è già in Soldi con un'altra voce.",
    });
  }, 60_000);

  it("linked costs are opt-in, follow the cost, and 'Annulla' of a removed linked item says the cost is already there (FEAT-2026-013)", async () => {
    const cat = await category("foto-video");
    const made = await createCost(db(), {
      name: "Fotografo",
      categoryId: cat.id,
      kind: "one_off",
      amountCents: 200_000,
      childAmountCents: null,
      quantity: null,
      included: true,
    });
    if (!made.ok) throw new Error(`createCost failed: ${made.message}`);
    const costId = made.data.id;
    const bring = () =>
      bringCostToBudget(db(), { costId, categoryId: cat.id, expectedCents: 200_000 });
    const first = await bring();
    if (!first.ok) throw new Error(`bring failed: ${first.message}`);

    const plain = await loadBudget(db(), { ...me(), withCostCounts: true });
    expect(plain.items.find((i) => i.id === first.data.itemId)?.otherCostId).toBe(costId);
    expect(plain.linkedCosts).toBeUndefined();
    const withCosts = await loadBudget(db(), { ...me(), withLinkedLocations: true });
    expect(withCosts.linkedCosts).toEqual([
      {
        id: costId,
        name: "Fotografo",
        included: true,
        perPerson: false,
        deletedAt: null,
        cents: "200000",
      },
    ]);

    // the cost changes: the page carries the new amount; deleted: it says so
    const upd = await updateCost(db(), wedding.founder.id, {
      id: costId,
      version: made.data.version,
      name: "Fotografo",
      categoryId: cat.id,
      kind: "one_off",
      amountCents: 250_000,
      childAmountCents: null,
      quantity: null,
      included: false,
    });
    if (!upd.ok) throw new Error("updateCost failed");
    expect(
      (await loadBudget(db(), { ...me(), withLinkedLocations: true })).linkedCosts?.[0],
    ).toMatchObject({ included: false, deletedAt: null, cents: "250000" });
    const gone = await deleteCost(db(), wedding.founder.id, {
      id: costId,
      version: upd.data.version,
    });
    expect(gone.ok).toBe(true);
    expect(
      (await loadBudget(db(), { ...me(), withLinkedLocations: true })).linkedCosts?.[0],
    ).toMatchObject({ id: costId, deletedAt: expect.any(String) });
  }, 60_000);

  it("restoring a removed item whose cost already has another live item is 'already linked'", async () => {
    const cat = await category("musica");
    const made = await createCost(db(), {
      name: "Band",
      categoryId: cat.id,
      kind: "one_off",
      amountCents: 90_000,
      childAmountCents: null,
      quantity: null,
      included: true,
    });
    if (!made.ok) throw new Error("createCost failed");
    const bring = () =>
      bringCostToBudget(db(), { costId: made.data.id, categoryId: cat.id, expectedCents: 90_000 });
    const first = await bring();
    if (!first.ok) throw new Error("bring failed");
    const removed = await removeItem(db(), wedding.founder.id, {
      itemId: first.data.itemId,
      version: first.data.version,
    });
    if (!removed.ok) throw new Error("removeItem failed");
    expect((await bring()).ok).toBe(true);
    expect(
      await restoreItem(db(), wedding.founder.id, {
        itemId: first.data.itemId,
        version: removed.data.version,
      }),
    ).toMatchObject({
      ok: false,
      code: "already_linked",
      message: "Questo costo è già in Soldi con un'altra voce.",
    });
  }, 60_000);

  it("updateItemPlanned writes only the planned amount; a stale write is a conflict in updateItem's shape", async () => {
    const category = (await loadBudget(db(), me())).categories[0]!;
    const added = await addItem(db(), {
      categoryId: category.id,
      item: { description: "Fiori", status: "planned", plannedCents: 1_000, agreedCents: null },
    });
    if (!added.ok) throw new Error("addItem failed");
    const row = (await loadBudget(db(), me())).items.find((i) => i.id === added.data.itemId)!;

    // the partner edits the description first
    const edited = await updateItem(partnerB.client as Db, partnerB.user.id, {
      itemId: row.id,
      version: row.version,
      item: {
        description: "Fiori e candele",
        status: "planned",
        plannedCents: 1_000,
        agreedCents: null,
      },
    });
    expect(edited.ok).toBe(true);
    const stale = await updateItemPlanned(db(), wedding.founder.id, {
      itemId: row.id,
      version: row.version,
      plannedCents: 5_000,
    });
    // same contract as the full update: same code, same `current` keys
    const staleFull = await updateItem(db(), wedding.founder.id, {
      itemId: row.id,
      version: row.version,
      item: { description: "x", status: "planned", plannedCents: 5_000, agreedCents: null },
    });
    expect(stale).toMatchObject({ ok: false, code: "conflict" });
    expect(staleFull).toMatchObject({ ok: false, code: "conflict" });
    if (!stale.ok && "conflict" in stale && !staleFull.ok && "conflict" in staleFull) {
      expect(Object.keys(stale.conflict.current ?? {}).sort()).toEqual(
        Object.keys(staleFull.conflict.current ?? {}).sort(),
      );
      expect(stale.conflict.current).toMatchObject({ description: "Fiori e candele" });
    }

    // with the current version only `planned_cents` changes: the partner's description stays
    const current = (await loadBudget(db(), me())).items.find((i) => i.id === row.id)!;
    const ok = await updateItemPlanned(db(), wedding.founder.id, {
      itemId: row.id,
      version: current.version,
      plannedCents: 5_000,
    });
    expect(ok).toEqual({ ok: true, data: { version: current.version + 1 } });
    const after = (await loadBudget(db(), me())).items.find((i) => i.id === row.id)!;
    expect(after).toMatchObject({
      description: "Fiori e candele",
      plannedCents: 5_000,
      status: "planned",
      agreedCents: null,
    });
  }, 60_000);
});
