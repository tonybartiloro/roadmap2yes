import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addPartnerB,
  createWedding,
  serviceClient,
  type TestClient,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";

/**
 * FEAT-2026-034 / T3: the writes of Fornitori. The server actions run for real (shape check, session, data layer,
 * RPCs, RLS) against the local stack; only the cookie client and `revalidatePath` are replaced. Invented data.
 */
const state = vi.hoisted(() => ({ client: null as unknown, revalidate: [] as unknown[][] }));

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => {
    state.revalidate.push(args);
  },
}));

import {
  deleteSupplierAction,
  restoreSupplierAction,
  saveSupplierAction,
  updateSupplierAction,
} from "@/features/suppliers/actions";
import { saveSupplier } from "@/features/suppliers/data";
import {
  DEPOSIT_AMOUNT_REQUIRED,
  DEPOSIT_OVER_PRICE,
  DEPOSITS_OVER_PRICE,
  PRICE_FOR_DEPOSIT,
  PRICE_REQUIRED,
  parseSupplierForm,
} from "@/features/suppliers/model";
import { loadOffer, loadSupplierOffers } from "@/features/suppliers/offers";
import { MONEY_ERROR_MESSAGE } from "@/lib/money";
import type {
  DepositValues,
  SaveSupplierInput,
  SupplierContacts,
  SupplierFormContext,
  SupplierFormValues,
} from "@/features/suppliers/types";

const contacts = (name: string): SupplierContacts => ({
  name,
  contactName: "Referente Finto",
  phone: "333 0000000",
  email: "fornitore@example.test",
  site: "https://fornitore.example.test",
  notes: "Nota finta",
});
const fresh = (name: string): SaveSupplierInput["supplier"] => ({
  kind: "new",
  requestKey: randomUUID(),
  contacts: contacts(name),
});
const save = (
  supplier: SaveSupplierInput["supplier"],
  item: SaveSupplierInput["item"] = null,
  money: Partial<Pick<SaveSupplierInput, "deposits" | "balance">> = {},
): SaveSupplierInput => ({ supplier, item, deposits: [], balance: null, ...money });

describe("parseSupplierForm: what the sheet sends", () => {
  const values = (extra: Partial<SupplierFormValues> = {}): SupplierFormValues => ({
    name: "  Fiorista Prova ",
    price: "",
    categoryId: "",
    deposits: [],
    balanceAmount: "",
    balanceDue: "",
    phone: "",
    email: "",
    contactName: "",
    site: "",
    notes: "",
    agreeAgain: false,
    ...extra,
  });
  const context = (extra: Partial<SupplierFormContext> = {}): SupplierFormContext => ({
    requestKey: "k",
    existing: null,
    item: null,
    source: null,
    plannedCents: null,
    today: "2027-03-01",
    ...extra,
  });
  const typed = (amount: string, extra: Partial<DepositValues> = {}): DepositValues => ({
    key: 0,
    amount,
    due: "",
    paid: false,
    paidOn: "",
    ...extra,
  });
  const there = { id: "i", version: 3, status: "planned", hasPayments: false } as const;
  const parsed = (v: Partial<SupplierFormValues>, c: Partial<SupplierFormContext> = {}) => {
    const result = parseSupplierForm(values(v), context(c));
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    return result.input;
  };
  const errors = (v: Partial<SupplierFormValues>, c: Partial<SupplierFormContext> = {}) => {
    const result = parseSupplierForm(values(v), context(c));
    return result.ok ? {} : result.errors;
  };

  it("only the name: contacts, trimmed, blanks as null, the site with its scheme", () => {
    const input = parsed({ site: "fiori.example.test" });
    expect(input).toMatchObject({ item: null, deposits: [], balance: null });
    expect(input.supplier).toEqual({
      kind: "new",
      requestKey: "k",
      contacts: {
        name: "Fiorista Prova",
        contactName: null,
        phone: null,
        email: null,
        site: "https://fiori.example.test",
        notes: null,
      },
    });
  });

  it("errors beside each field", () => {
    expect(errors({ name: " ", phone: "abc", email: "no", site: "javascript:alert(1)" })).toEqual({
      name: "Scrivete il nome.",
      phone: expect.any(String),
      email: expect.any(String),
      site: expect.any(String),
    });
    expect(errors({ price: "tanto" }).price).toContain("importo");
    expect(errors({ price: "100" }).categoryId).toBeDefined();
    expect(errors({ deposits: [typed("100")] }).price).toBe(PRICE_FOR_DEPOSIT);
    expect(errors({ deposits: [typed("", { due: "2027-04-01" })] }).price).toBe(PRICE_FOR_DEPOSIT);
    expect(errors({ deposits: [typed("", { paid: true })] }).price).toBe(PRICE_FOR_DEPOSIT);
    expect(errors({ balanceAmount: "100" }).price).toBe(PRICE_REQUIRED);
    expect(errors({ balanceAmount: "100" }, { item: there }).price).toBe(PRICE_REQUIRED);
    expect(errors({ deposits: [typed("100")] }, { item: there }).price).toBe(PRICE_FOR_DEPOSIT);
  });

  it("deposit over the price, and payments over the price, are refused beside the field", () => {
    const base = { price: "100", categoryId: "c" };
    expect(errors({ ...base, deposits: [typed("101")] }).deposits).toEqual([
      { amount: DEPOSIT_OVER_PRICE },
    ]);
    expect(errors({ ...base, deposits: [typed("60"), typed("41"), typed("")] }).deposits).toEqual([
      {},
      { amount: DEPOSITS_OVER_PRICE },
      {},
    ]);
    expect(
      errors({ ...base, deposits: [typed("30"), typed("30")], balanceAmount: "41" }).balanceAmount,
    ).toBeDefined();
  });

  it("each deposit has its own errors; an empty row makes none", () => {
    const base = { price: "100", categoryId: "c" };
    expect(
      errors({
        ...base,
        deposits: [
          typed("10"),
          typed("tanto", { due: "2027-13-01" }),
          typed("", { due: "2027-04-01" }),
          typed("", { paid: true }),
          typed("5", { paid: true, paidOn: "ieri" }),
        ],
      }).deposits,
    ).toEqual([
      {},
      { amount: MONEY_ERROR_MESSAGE, due: "Controllate la data." },
      { amount: DEPOSIT_AMOUNT_REQUIRED },
      { amount: DEPOSIT_AMOUNT_REQUIRED },
      { paidOn: "Controllate la data." },
    ]);
    expect(parsed({ ...base, deposits: [typed(""), typed("0")] }).deposits).toEqual([]);
  });

  it("a paid deposit is dated today if untouched and has no due date; an emptied balance makes none", () => {
    const input = parsed({
      price: "1.900",
      categoryId: "c",
      deposits: [typed("600", { paid: true, due: "2027-04-01" })],
    });
    expect(input.deposits).toEqual([
      { amountCents: 60_000, paid: true, paidOn: "2027-03-01", dueDate: null },
    ]);
    expect(input.balance).toBeNull();
    expect(parsed({ price: "100", categoryId: "c", balanceAmount: "100" }).balance).toEqual({
      amountCents: 10_000,
      dueDate: null,
    });
  });

  it("no price: a complete estimate keeps a Previsto item, an incomplete one only the contacts", () => {
    const source = { kind: "cost", otherCostId: "o" } as const;
    expect(parsed({ categoryId: "c" }, { source, plannedCents: 500 }).item).toEqual({
      mode: "new",
      categoryId: "c",
      agreedCents: null,
      source,
      expectedCents: 500,
    });
    expect(parsed({ categoryId: "c" }, { source, plannedCents: null }).item).toBeNull();
  });

  it("an item already in Soldi: the mode follows its state", () => {
    const link = { mode: "link", itemId: "i", itemVersion: 3 };
    expect(parsed({}, { item: there }).item).toEqual(link);
    expect(parsed({ price: "1" }, { item: there }).item).toMatchObject({
      mode: "agree",
      agreedCents: 100,
    });
    expect(parsed({ price: "1" }, { item: { ...there, status: "agreed" } }).item).toEqual(link);
    expect(parsed({ price: "1" }, { item: { ...there, status: "cancelled" } }).item).toEqual(link);
    expect(
      parsed(
        { price: "1", agreeAgain: true, deposits: [typed("1")] },
        {
          item: { ...there, status: "cancelled", hasPayments: true },
        },
      ),
    ).toMatchObject({ item: { mode: "agree" }, deposits: [], balance: null });
    expect(parsed({ price: "1" }, { item: { ...there, hasPayments: true } }).item).toEqual(link);
  });

  it('"Aggiungi il prezzo": the price is required, contacts are not asked, old payments stay', () => {
    const existing = { id: "s", version: 2 };
    expect(errors({ name: "" }, { existing, item: there }).price).toBeDefined();
    const input = parsed(
      { name: "", price: "5", balanceAmount: "5" },
      { existing, item: { ...there, hasPayments: true } },
    );
    expect(input).toMatchObject({
      supplier: { kind: "existing", ...existing },
      item: { mode: "agree" },
      balance: null,
    });
  });
});

describe("supplier server actions", () => {
  let w: TestWedding;
  let b: TestPartnerB;
  let category: string;
  let cost: string;
  let notCounted: string;
  let location: string;

  const db = () => w.founderClient;
  const addCost = async (name: string, included = true) => {
    const row = await db()
      .from("other_costs")
      .insert({
        wedding_id: w.weddingId,
        category_id: category,
        name,
        kind: "one_off",
        amount_cents: 250_000,
        included,
      })
      .select("id")
      .single();
    if (row.error) throw new Error(row.error.message);
    return row.data.id;
  };
  const items = async (supplierId: string) => {
    const rows = await db()
      .from("budget_items")
      .select(
        "id, version, description, status, planned_cents, agreed_cents, location_option_id, other_cost_id",
      )
      .eq("supplier_id", supplierId);
    return rows.data!;
  };
  const payments = async (itemId: string) =>
    (
      await db()
        .from("payments")
        .select("kind, amount_cents, paid")
        .eq("item_id", itemId)
        .order("kind")
        .order("amount_cents")
    ).data;
  const count = async () =>
    (await db().from("suppliers").select("id", { count: "exact", head: true })).count;
  const saved = async (input: SaveSupplierInput) => {
    const result = await saveSupplierAction(input);
    if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
    return result.data;
  };
  const fromCost = (
    otherCostId: string,
    agreedCents: number | null,
    expectedCents: number | null,
  ) => ({
    mode: "new" as const,
    categoryId: category,
    agreedCents,
    source: { kind: "cost" as const, otherCostId },
    expectedCents,
  });

  beforeAll(async () => {
    w = await createWedding();
    b = await addPartnerB(w);
    const done = await db().rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2031-06-12", label: "Giugno" }],
      p_tasks: [],
    });
    if (done.error) throw new Error(done.error.message);
    const row = await db()
      .from("budget_categories")
      .insert({ wedding_id: w.weddingId, name: "Fiori" })
      .select("id")
      .single();
    category = row.data!.id;
    cost = await addCost("Arco finto");
    notCounted = await addCost("Forse", false);
    await db().from("location_estimates").insert({
      wedding_id: w.weddingId,
      source: "manual",
      manual_adults: 10,
      manual_children: 0,
      manual_infants: 0,
    });
    const decision = await db().from("decisions").select("id").eq("key", "location").single();
    const option = await db()
      .from("decision_options")
      .insert({
        wedding_id: w.weddingId,
        decision_id: decision.data!.id,
        title: "Villa Prova",
        price_adult_cents: 10_000,
        price_child_cents: 5_000,
        price_infant_cents: 0,
        party_price_adult_cents: 0,
        party_price_child_cents: 0,
        party_price_infant_cents: 0,
      })
      .select("id")
      .single();
    location = option.data!.id;
    const chosen = await db().rpc("choose_option", {
      p_decision_id: decision.data!.id,
      p_option_id: location,
    });
    if (chosen.error) throw new Error(chosen.error.message);
  }, 60_000);

  beforeEach(() => {
    state.client = w.founderClient as TestClient;
    state.revalidate = [];
  });

  it("the same save sent twice writes once (AC3)", async () => {
    const input = save(
      fresh("Fiorista Prova"),
      {
        mode: "new",
        categoryId: category,
        agreedCents: 190_000,
        source: null,
        expectedCents: null,
      },
      {
        deposits: [
          { amountCents: 60_000, paid: true, paidOn: "2027-01-10", dueDate: null },
          { amountCents: 50_000, paid: false, paidOn: null, dueDate: "2027-03-01" },
        ],
        balance: { amountCents: 80_000, dueDate: "2027-05-01" },
      },
    );
    const first = await saved(input);
    expect(first.repeated).toBe(false);
    expect(state.revalidate).toContainEqual(["/budget/fornitori", "layout"]);
    expect(await saved(input)).toEqual({
      supplierId: first.supplierId,
      itemId: null,
      repeated: true,
    });
    const [item, ...rest] = await items(first.supplierId);
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      description: "Fiori",
      status: "agreed",
      planned_cents: 190_000,
      agreed_cents: 190_000,
    });
    expect(await payments(item!.id)).toEqual([
      { kind: "balance", amount_cents: 80_000, paid: false },
      { kind: "deposit", amount_cents: 50_000, paid: false },
      { kind: "deposit", amount_cents: 60_000, paid: true },
    ]);
  });

  it("the server refuses a deposit over the price and payments without one: nothing is written", async () => {
    const before = await count();
    const item = {
      mode: "new",
      categoryId: category,
      agreedCents: 100,
      source: null,
      expectedCents: null,
    } as const;
    const over = await saveSupplierAction(
      save(fresh("No"), item, {
        deposits: [{ amountCents: 101, paid: false, paidOn: null, dueDate: null }],
      }),
    );
    expect(over).toEqual({ ok: false, code: "invalid", message: DEPOSIT_OVER_PRICE });
    const sum = await saveSupplierAction(
      save(fresh("No"), item, {
        deposits: [
          { amountCents: 30, paid: false, paidOn: null, dueDate: null },
          { amountCents: 30, paid: false, paidOn: null, dueDate: null },
        ],
        balance: { amountCents: 41, dueDate: null },
      }),
    );
    expect(sum).toMatchObject({ ok: false, code: "invalid" });
    const bare = await saveSupplierAction(
      save(fresh("No"), null, { balance: { amountCents: 1, dueDate: null } }),
    );
    expect(bare).toMatchObject({ ok: false, code: "invalid" });
    expect(await count()).toBe(before);
    expect(state.revalidate).toEqual([]);
  });

  it('previsto and description are the server\'s; a changed estimate is refused; then "Aggiungi il prezzo"', async () => {
    const before = await count();
    expect(await saveSupplierAction(save(fresh("No"), fromCost(cost, null, 1)))).toMatchObject({
      ok: false,
      code: "amount_changed",
      message: expect.stringContaining("€ 2.500"),
    });
    expect(await count()).toBe(before);

    const { supplierId, itemId } = await saved(
      save(fresh("Arco Fornitore"), fromCost(cost, null, 250_000)),
    );
    expect(await items(supplierId)).toMatchObject([
      {
        description: "Arco finto",
        status: "planned",
        planned_cents: 250_000,
        agreed_cents: null,
        other_cost_id: cost,
      },
    ]);

    // the estimate moves while the item is "Previsto": agreeing writes the one it is agreed on
    const moved = await db().from("other_costs").update({ amount_cents: 260_000 }).eq("id", cost);
    expect(moved.error).toBeNull();
    const [item] = await items(supplierId);
    const priced = await saved(
      save(
        { kind: "existing", id: supplierId, version: 1 },
        { mode: "agree", itemId: itemId!, itemVersion: item!.version, agreedCents: 300_000 },
        { balance: { amountCents: 300_000, dueDate: null } },
      ),
    );
    expect(priced.itemId).toBe(itemId);
    expect(await items(supplierId)).toMatchObject([
      { status: "agreed", planned_cents: 260_000, agreed_cents: 300_000 },
    ]);
  });

  it("the source is checked again: not counted, already in Soldi, not chosen", async () => {
    const before = await count();
    expect(
      await saveSupplierAction(save(fresh("No"), fromCost(notCounted, 1, null))),
    ).toMatchObject({
      ok: false,
      code: "cost_not_countable",
    });
    expect(await saveSupplierAction(save(fresh("No"), fromCost(cost, 1, null)))).toMatchObject({
      ok: false,
      code: "already_linked",
      message: "È già in Soldi.",
    });
    expect(
      await saveSupplierAction(
        save(fresh("No"), {
          mode: "new",
          categoryId: category,
          agreedCents: 1,
          source: { kind: "location", locationOptionId: randomUUID() },
          expectedCents: null,
        }),
      ),
    ).toMatchObject({ ok: false, code: "location_not_chosen" });
    expect(await count()).toBe(before);
  });

  it("the chosen location offers its title and complete estimate, and the save uses them", async () => {
    const offer = await loadOffer(db(), { kind: "location", locationOptionId: location });
    if (!offer.ok) throw new Error(offer.code);
    expect(offer.offer.description).toBe("Location: Villa Prova");
    const site = async (link: string | null) => {
      const done = await db().from("decision_options").update({ link }).eq("id", location);
      expect(done.error).toBeNull();
      const again = await loadOffer(db(), { kind: "location", locationOptionId: location });
      return again.ok ? again.offer.site : again.code;
    };
    expect(await site("https://villa.example.test/sala")).toBe("https://villa.example.test/sala");
    expect(await site("https://senzapunto")).toBeNull(); // a link, but not a site of a supplier
    expect(await site(null)).toBeNull();
    expect(offer.offer.estimateCents).toBeGreaterThan(0);
    expect((await loadSupplierOffers(db())).map((o) => o.title)).toEqual([
      "Villa Prova",
      "Arco finto",
    ]);
    const { supplierId } = await saved(
      save(fresh("Villa Fornitrice"), {
        mode: "new",
        categoryId: category,
        agreedCents: 1_234,
        source: offer.offer.source,
        expectedCents: offer.offer.estimateCents,
      }),
    );
    expect(await items(supplierId)).toMatchObject([
      {
        description: "Location: Villa Prova",
        planned_cents: offer.offer.estimateCents,
        agreed_cents: 1_234,
        location_option_id: location,
      },
    ]);
  });

  it("the chosen location without a price: contacts only with no cost, else one linked Previsto item, also from a partial total", async () => {
    // the item of the test above gives the location back
    const free = async () => {
      const removed = await serviceClient()
        .from("budget_items")
        .update({ deleted_at: new Date().toISOString() })
        .eq("location_option_id", location)
        .is("deleted_at", null);
      expect(removed.error).toBeNull();
    };
    const costs = async (patch: object) => {
      const done = await db().from("decision_options").update(patch).eq("id", location);
      expect(done.error).toBeNull();
    };
    const add = async (name: string) => {
      const found = await loadOffer(db(), { kind: "location", locationOptionId: location });
      if (!found.ok) throw new Error(found.code);
      const { estimateCents, plannedCents, source } = found.offer;
      const { supplierId } = await saved(
        save(
          fresh(name),
          plannedCents === null
            ? null
            : {
                mode: "new",
                categoryId: category,
                agreedCents: null,
                source,
                expectedCents: plannedCents,
              },
        ),
      );
      return { estimateCents, plannedCents, supplierId, rows: await items(supplierId) };
    };
    const linked = (planned_cents: number) => [
      {
        description: "Location: Villa Prova",
        status: "planned",
        planned_cents,
        agreed_cents: null,
        location_option_id: location,
      },
    ];
    const prices = await db()
      .from("decision_options")
      .select(
        "price_adult_cents, price_child_cents, price_infant_cents, party_price_adult_cents, party_price_child_cents, party_price_infant_cents",
      )
      .eq("id", location)
      .single();
    const nothing = Object.fromEntries(Object.keys(prices.data!).map((key) => [key, null]));
    await free();
    await costs(nothing);
    expect(await add("Villa Senza Costi")).toMatchObject({
      estimateCents: null,
      plannedCents: null,
      rows: [],
    });

    const hall = {
      id: randomUUID(),
      name: "Sala finta",
      kind: "one_off",
      amountCents: 40_000,
      childAmountCents: null,
      included: true,
    };
    await costs({ cost_items: [hall] });
    const partial = await add("Villa Parziale");
    expect(partial).toMatchObject({ estimateCents: null, plannedCents: 40_000 });
    expect(partial.rows).toMatchObject(linked(40_000));

    // the total grows, still partial: a price agreed now stops the previsto at the figure shown
    await costs({ cost_items: [{ ...hall, amountCents: 940_000 }] });
    const item = await db()
      .from("budget_items")
      .select("id, version")
      .eq("location_option_id", location)
      .is("deleted_at", null)
      .single();
    await saved(
      save(
        { kind: "existing", id: partial.supplierId, version: 1 },
        {
          mode: "agree",
          itemId: item.data!.id,
          itemVersion: item.data!.version,
          agreedCents: 1_000_000,
        },
      ),
    );
    const agreed = await db()
      .from("budget_items")
      .select("status, planned_cents, agreed_cents")
      .eq("id", item.data!.id)
      .single();
    expect(agreed.data).toEqual({
      status: "agreed",
      planned_cents: 940_000,
      agreed_cents: 1_000_000,
    });

    await free();
    await costs({ ...prices.data, cost_items: [] });
    const full = await add("Villa Completa");
    expect(full.estimateCents).toBeGreaterThan(0);
    expect(full.plannedCents).toBe(full.estimateCents);
    expect(full.rows).toMatchObject(linked(full.estimateCents!));
  });

  it("two partners on one supplier: a conflict, never an overwrite (AC12)", async () => {
    const { supplierId } = await saved(save(fresh("Condiviso")));
    state.client = b.client;
    expect(
      await updateSupplierAction({
        supplierId,
        version: 1,
        contacts: { ...contacts("Condiviso"), phone: "333 1111111" },
      }),
    ).toEqual({ ok: true, data: { version: 2 } });
    state.client = w.founderClient;
    const late = await updateSupplierAction({
      supplierId,
      version: 1,
      contacts: contacts("Sovrascritto"),
    });
    expect(late).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { current: { name: "Condiviso", phone: "333 1111111", version: 2 } },
    });
  });

  it("two partners on one item's link: the second is told the item changed", async () => {
    const item = await db()
      .from("budget_items")
      .insert({ wedding_id: w.weddingId, category_id: category, description: "Torta finta" })
      .select("id, version")
      .single();
    const link = { mode: "link", itemId: item.data!.id, itemVersion: item.data!.version } as const;
    state.client = b.client;
    await saved(save(fresh("Pasticceria Uno"), link));
    state.client = w.founderClient;
    const before = await count();
    expect(await saveSupplierAction(save(fresh("Pasticceria Due"), link))).toMatchObject({
      ok: false,
      code: "item_changed",
    });
    expect(await count()).toBe(before);
  });

  it('delete and "Annulla" (AC11): same contacts, new id, so a sheet left open cannot overwrite', async () => {
    const { supplierId, itemId } = await saved(
      save(fresh("Da eliminare"), {
        mode: "new",
        categoryId: category,
        agreedCents: 100,
        source: null,
        expectedCents: null,
      }),
    );
    const deleted = await deleteSupplierAction({ supplierId, version: 1 });
    if (!deleted.ok) throw new Error(deleted.code);
    expect(deleted.data).toMatchObject({ contacts: contacts("Da eliminare"), itemIds: [itemId] });

    const tampered = {
      ...deleted.data,
      contacts: { ...deleted.data.contacts, site: "javascript:alert(1)" },
    };
    expect(await restoreSupplierAction(tampered)).toMatchObject({ ok: false, code: "invalid" });

    const back = await restoreSupplierAction(deleted.data);
    if (!back.ok) throw new Error(back.code);
    expect(back.data.relinked).toBe(1);
    expect(back.data.supplierId).not.toBe(supplierId);

    const stale = await updateSupplierAction({
      supplierId,
      version: 1,
      contacts: contacts("Vecchio"),
    });
    expect(stale).toMatchObject({ ok: false, code: "supplier_gone" });
    expect(
      await saveSupplierAction(save({ kind: "existing", id: supplierId, version: 1 })),
    ).toMatchObject({
      ok: false,
      code: "supplier_gone",
    });
    expect(await deleteSupplierAction({ supplierId, version: 1 })).toMatchObject({
      code: "supplier_gone",
    });
  });

  it("a database refusal logs its code, never a contact", async () => {
    const logged: string[] = [];
    const spy = vi
      .spyOn(console, "error")
      .mockImplementation((...args) => void logged.push(args.join(" ")));
    // Past the action's shape check on purpose: the column check is the last word.
    const result = await saveSupplier(db(), save(fresh("x".repeat(121))));
    spy.mockRestore();
    expect(result).toMatchObject({ ok: false, code: "invalid" });
    expect(logged).toEqual(["suppliers: save failed: 23514"]);
  });

  it("replaces the supplier of an item with a new one, only from the one that has it (REV-5, AC7)", async () => {
    const item = await db()
      .from("budget_items")
      .insert({ wedding_id: w.weddingId, category_id: category, description: "Torta sostituita" })
      .select("id, version")
      .single();
    const itemId = item.data!.id;
    const first = await saved(
      save(fresh("Dolci Prova"), { mode: "link", itemId, itemVersion: item.data!.version }),
    );
    const [linked] = await items(first.supplierId);
    const link = { mode: "link", itemId, itemVersion: linked!.version } as const;

    const before = await count();
    expect(await saveSupplierAction(save(fresh("No"), link))).toMatchObject({
      ok: false,
      code: "item_changed",
    });
    expect(
      await saveSupplierAction(save(fresh("No"), { ...link, fromSupplierId: randomUUID() })),
    ).toMatchObject({
      ok: false,
      code: "item_changed",
    });
    expect(await count()).toBe(before);

    const second = await saved(
      save(fresh("Forno Prova"), { ...link, fromSupplierId: first.supplierId }),
    );
    expect(await items(second.supplierId)).toMatchObject([{ id: itemId }]);
    expect(await items(first.supplierId)).toEqual([]);
  });

  it("offers are read once, and a failed read gives none instead of the error page (REV-12)", async () => {
    const asked: string[] = [];
    const through = (broken?: string) =>
      new Proxy(db(), {
        get(target, prop) {
          if (prop === "from") {
            return (table: string) => {
              asked.push(table);
              return target.from((table === broken ? "missing_table" : table) as "tasks");
            };
          }
          const value = Reflect.get(target, prop, target) as unknown;
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    await addCost("Secondo finto");
    expect((await loadSupplierOffers(through())).map((o) => o.title)).toContain("Secondo finto");
    expect(asked.filter((t) => t === "other_costs")).toHaveLength(1);
    expect(asked.filter((t) => t === "budget_categories")).toHaveLength(1);

    const logged: string[] = [];
    const spy = vi
      .spyOn(console, "error")
      .mockImplementation((...args) => void logged.push(args.join(" ")));
    expect(await loadSupplierOffers(through("other_costs"))).toEqual([]);
    spy.mockRestore();
    expect(logged).toEqual(["suppliers: offers failed: PGRST205"]);
  });
});
