import { beforeAll, describe, expect, it } from "vitest";
import { countGuests, type Guest } from "@/domain/guests";
import { linkState, resolvePeople } from "@/domain/location-costs";
import { SPOUSES, existingWedding } from "../acceptance/support/sql";
import {
  seedDefaultCategories,
  removeCategory,
  removeItem,
  updateItemAgreed,
  updateItem,
} from "@/features/budget/data";
import {
  addOption,
  chooseOption,
  loadDecisionDetail,
  removeOption,
  reopenDecision,
  updateOption,
} from "@/features/decisions/data";
import type { OptionInput } from "@/features/decisions/types";
import { loadGuests } from "@/features/guests/data";
import {
  bringToBudget,
  computeEstimate,
  defaultCategoryId,
  loadBudgetLinks,
  loadEstimateContext,
  loadLinkedLocations,
  loadLiveCategories,
  LocationCostsLoadError,
  setEstimate,
  updatePlannedFromEstimate,
  type Db,
} from "@/features/location-costs/data";
import { createCost } from "@/features/other-costs/data";
import { addOperator } from "@/features/other-costs/operators-data";
import { loadCostsPage, loadOperatorsBySupplier, totalOf } from "@/features/other-costs/reads";
import { otherCostsTotal, perCandidate } from "@/domain/other-costs";
import { loadRsvp } from "@/features/rsvp/data";
import { presenceCounts, type RsvpIndex } from "@/features/rsvp/summary";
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
 * T5: the location-costs data layer against the real database, with the users' own clients (RLS and
 * the T2 triggers decide). Nothing here mocks Supabase, except the one fake that stands for an old schema.
 */
const NOW = new Date("2027-01-10T10:00:00Z");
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

async function setup() {
  const wedding = await createWedding();
  const partner = await addPartnerB(wedding);
  const done = await wedding.founderClient.rpc("complete_onboarding", {
    p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
  });
  if (done.error) throw new Error(`complete_onboarding failed: ${done.error.message}`);
  return { wedding, partner };
}

async function locationDetail(w: TestWedding) {
  const view = await loadDecisionDetail(w.founderClient, "location", {
    userId: w.founder.id,
    today: TODAY,
  });
  if (!view) throw new Error("location decision missing");
  return view;
}

/** A location with the given adult price (cents) and, optionally, chosen. */
async function newLocation(
  w: TestWedding,
  title: string,
  adultCents: number | null,
  choose = true,
) {
  const decision = await locationDetail(w);
  const added = await addOption(w.founderClient, { decisionId: decision.id, option: place(title) });
  if (!added.ok) throw new Error("addOption failed");
  const id = added.data.optionId;
  const patched = await w.founderClient
    .from("decision_options")
    .update({ price_adult_cents: adultCents })
    .eq("id", id);
  if (patched.error) throw new Error(`prices failed: ${patched.error.message}`);
  if (choose) {
    const fresh = await locationDetail(w);
    const chosen = await chooseOption(w.founderClient, w.founder.id, {
      decisionId: fresh.id,
      optionId: id,
      expectedVersion: fresh.version,
    });
    if (!chosen.ok) throw new Error(`choose failed: ${chosen.message}`);
  }
  return id;
}

const manual = (adults: number, children = 0, infants = 0) => ({ adults, children, infants });
const NOBODY = { adult: 0, child: 0, infant: 0 };
const ZERO_PEOPLE = { adults: 0, children: 0, infants: 0 };

describe("location costs: estimate context and setting", () => {
  let wedding: TestWedding;
  let partner: TestPartnerB;
  let family: Db;
  const db = () => wedding.founderClient as Db;

  beforeAll(async () => {
    ({ wedding, partner } = await setup());
    const fam = await createUser();
    await serviceClient()
      .from("memberships")
      .insert({ wedding_id: wedding.weddingId, user_id: fam.id, role: "family" });
    family = (await signInAs(fam)) as Db;
  }, 60_000);

  it("without a saved choice: no setting, zero counts, writes ready", async () => {
    const ctx = await loadEstimateContext(db(), wedding.weddingId);
    expect(ctx).toMatchObject({ setting: null, writesReady: true });
    // A new wedding has its two spouses (adults, always "yes"): they count (AC17) and are named.
    expect(ctx.counts).toEqual({
      guestList: { adult: SPOUSES, child: 0, infant: 0 },
      yes: { adult: SPOUSES, child: 0, infant: 0 },
      spouses: SPOUSES,
      guestListParty: NOBODY,
      yesParty: NOBODY,
    });
    expect(ctx.partyReady).toBe(true);
  });

  it("BR13: a list of only the spouses is empty: the band prefill applies, not the list", async () => {
    const ctx = await loadEstimateContext(db(), wedding.weddingId);
    expect(resolvePeople(null, ctx.counts, "50_80")).toMatchObject({
      isDefault: true,
      source: "manual",
      people: { main: { adults: 80, children: 0, infants: 0 }, party: ZERO_PEOPLE },
    });
  });

  it("AC28: an existing wedding (no spouses) reads the same numbers as before", async () => {
    const old = await createWedding();
    existingWedding(old.weddingId);
    const ctx = await loadEstimateContext(old.founderClient as Db, old.weddingId);
    expect(ctx.counts).toEqual({
      guestList: { adult: 0, child: 0, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
      spouses: 0,
      guestListParty: NOBODY,
      yesParty: NOBODY,
    });
    expect(resolvePeople(null, ctx.counts, "50_80").people).toEqual({
      main: { adults: 80, children: 0, infants: 0 },
      party: ZERO_PEOPLE,
    });
  });

  it("keeps the manual numbers while another source is chosen, last write wins, shows who", async () => {
    expect(
      await setEstimate(db(), {
        weddingId: wedding.weddingId,
        source: "manual",
        manual: manual(80, 10, 2),
      }),
    ).toMatchObject({ ok: true });
    expect(
      await setEstimate(db(), { weddingId: wedding.weddingId, source: "guest_list" }),
    ).toMatchObject({ ok: true });
    let ctx = await loadEstimateContext(db(), wedding.weddingId);
    expect(ctx.setting).toMatchObject({
      source: "guest_list",
      manualAdults: 80,
      manualChildren: 10,
      manualInfants: 2,
      updatedBy: wedding.founder.id,
    });
    // the partner writes without looking at a version: no conflict, their name is the writer's
    const b = await setEstimate(partner.client as Db, {
      weddingId: wedding.weddingId,
      source: "rsvp_yes",
    });
    expect(b).toEqual({ ok: true, data: { updatedBy: partner.user.id } });
    ctx = await loadEstimateContext(db(), wedding.weddingId);
    expect(ctx.setting).toMatchObject({
      source: "rsvp_yes",
      updatedBy: partner.user.id,
      manualAdults: 80,
    });
  });

  it("the first write of a wedding (insert) races safely: both partners succeed, one row (REV-3)", async () => {
    const s = await setup();
    const results = await Promise.all(
      [s.wedding.founderClient, s.partner.client, s.wedding.founderClient, s.partner.client].map(
        (c, k) =>
          setEstimate(c as Db, {
            weddingId: s.wedding.weddingId,
            source: "manual",
            manual: manual(10 + k),
          }),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const rows = await serviceClient()
      .from("location_estimates")
      .select("wedding_id")
      .eq("wedding_id", s.wedding.weddingId);
    expect(rows.data).toHaveLength(1);
  }, 60_000);

  it("refuses a number out of range and a role without decisions/write", async () => {
    const out = await setEstimate(db(), {
      weddingId: wedding.weddingId,
      source: "manual",
      manual: manual(10_000),
    });
    expect(out).toMatchObject({
      ok: false,
      code: "invalid_number",
      message: "Scrivi un numero da 0 a 9999",
    });
    const denied = await setEstimate(family, {
      weddingId: wedding.weddingId,
      source: "manual",
      manual: manual(5),
    });
    expect(denied).toMatchObject({
      ok: false,
      code: "forbidden",
      message: "Non puoi cambiare il numero.",
    });
    expect((await loadEstimateContext(db(), wedding.weddingId)).setting?.manualAdults).toBe(80);
  });

  it("a role without guests/read gets counts = null, and the estimate is unavailable (AC7)", async () => {
    const ctx = await loadEstimateContext(family, wedding.weddingId);
    expect(ctx.counts).toBeNull();
    const priced = { adultCents: 5000, childCents: null, infantCents: null };
    expect(
      computeEstimate(priced, [], {
        ...ctx,
        setting: {
          source: "guest_list",
          manualAdults: null,
          manualChildren: null,
          manualInfants: null,
          updatedBy: null,
        },
      }).state,
    ).toBe("unavailable");
  });

  it("AC8: a guest added and answered by the partner changes the numbers, nothing is saved", async () => {
    const before = await loadEstimateContext(db(), wedding.weddingId);
    const g = await serviceClient()
      .from("guests")
      .insert({ wedding_id: wedding.weddingId, first_name: "Ospite", category: "child" })
      .select("id")
      .single();
    await serviceClient()
      .from("rsvp_responses")
      .insert({ id: g.data!.id, wedding_id: wedding.weddingId, status: "yes" });
    const after = await loadEstimateContext(partner.client as Db, wedding.weddingId);
    expect(after.counts?.guestList.child).toBe(1);
    expect(after.counts?.yes.child).toBe(1);
    expect(after.setting).toEqual(before.setting);
  });

  it("old schema: only 'table missing' is the old schema, any other error is a loading error (QA-1)", async () => {
    const fake = (code: string) =>
      new Proxy(db(), {
        get(target, prop) {
          if (prop !== "from")
            return Reflect.get(target, prop).bind?.(target) ?? Reflect.get(target, prop);
          return (table: string) =>
            table === "location_estimates"
              ? {
                  select: () => ({
                    eq: () => ({
                      maybeSingle: async () => ({ data: null, error: { message: "x", code } }),
                    }),
                  }),
                }
              : target.from(table as "weddings");
        },
      }) as Db;
    for (const code of ["PGRST205", "42P01"]) {
      expect(await loadEstimateContext(fake(code), wedding.weddingId)).toMatchObject({
        writesReady: false,
        setting: null,
      });
    }
    for (const code of ["42501", "PGRST301", "XX000"]) {
      await expect(loadEstimateContext(fake(code), wedding.weddingId)).rejects.toBeInstanceOf(
        LocationCostsLoadError,
      );
    }
  });
});

describe("location costs: parity of location_estimate_counts with the guest list code", () => {
  let wedding: TestWedding;

  async function parity() {
    const db = wedding.founderClient as Db;
    const snapshot = await loadGuests(db);
    const rsvp = (await loadRsvp(db, NOW))!;
    const index: RsvpIndex = new Map(
      rsvp.responses.map((r) => [
        r.guestId,
        { presence: r.status, diet: [], dietNote: null, link: "none" as const },
      ]),
    );
    const counts = countGuests(snapshot.guests as Guest[]);
    const presence = presenceCounts(snapshot.guests, index);
    const rpc = (await loadEstimateContext(db, wedding.weddingId)).counts;
    expect(rpc).toEqual({
      guestList: { adult: counts.adult, child: counts.child, infant: counts.infant },
      yes: { adult: presence.yesAdults, child: presence.yesChildren, infant: presence.yesInfants },
      spouses: SPOUSES,
      // nobody is marked "solo al party" in this set
      guestListParty: NOBODY,
      yesParty: NOBODY,
    });
    return { snapshot, rpc: rpc! };
  }

  async function addGuests(from: number, count: number) {
    const categories = ["adult", "adult", "adult", "child", "infant"] as const;
    const rows = Array.from({ length: count }, (_, k) => {
      const i = from + k;
      return {
        wedding_id: wedding.weddingId,
        first_name: `G${i}`,
        category: categories[i % 5]!,
        deleted_at: i % 11 === 0 ? "2027-01-01T00:00:00Z" : null,
      };
    });
    const ids: string[] = [];
    for (let at = 0; at < rows.length; at += 500) {
      const res = await serviceClient()
        .from("guests")
        .insert(rows.slice(at, at + 500))
        .select("id");
      if (res.error) throw new Error(`guests: ${res.error.message}`);
      ids.push(...res.data.map((r) => r.id));
    }
    // yes / no / no answer, deleted guests with a yes included
    const answers = ids.flatMap((id, k) =>
      (from + k) % 3 === 2
        ? []
        : [{ id, wedding_id: wedding.weddingId, status: (from + k) % 3 === 0 ? "yes" : "no" }],
    );
    for (let at = 0; at < answers.length; at += 500) {
      const res = await serviceClient()
        .from("rsvp_responses")
        .insert(answers.slice(at, at + 500));
      if (res.error) throw new Error(`answers: ${res.error.message}`);
    }
  }

  beforeAll(async () => {
    wedding = (await setup()).wedding;
  }, 60_000);

  it("is the same on a small mixed set (deleted guests with a yes are out)", async () => {
    await addGuests(0, 40);
    const { snapshot, rpc } = await parity();
    expect(snapshot.guests.some((g) => g.deletedAt !== null)).toBe(true);
    expect(rpc.yes.adult + rpc.yes.child + rpc.yes.infant).toBeGreaterThan(0);
  }, 60_000);

  it("is the same above 1000 rows (no truncation)", async () => {
    await addGuests(40, 1460);
    const { snapshot, rpc } = await parity();
    expect(snapshot.guests.length).toBe(1500 + SPOUSES);
    expect(rpc.guestList.adult + rpc.guestList.child + rpc.guestList.infant).toBeGreaterThan(1000);
  }, 120_000);
});

describe("location costs: bring to Budget and link", () => {
  let wedding: TestWedding;
  let partner: TestPartnerB;
  const db = () => wedding.founderClient as Db;
  const bring = (
    optionId: string,
    extra: { plannedCents?: number; categoryId?: string | null; client?: Db } = {},
  ) =>
    bringToBudget(extra.client ?? db(), {
      optionId,
      categoryId: extra.categoryId,
      description: "Location: Villa",
      plannedCents: extra.plannedCents ?? 960_000,
    });

  beforeAll(async () => {
    ({ wedding, partner } = await setup());
    await setEstimate(db(), { weddingId: wedding.weddingId, source: "manual", manual: manual(2) });
  }, 60_000);

  it("seeds the predefined categories only with no category, and uses 'Location' (BR8, PO-2)", async () => {
    expect(await loadLiveCategories(db(), wedding.weddingId)).toEqual([]);
    const id = await newLocation(wedding, "Villa", 4_800);
    const res = await bring(id);
    expect(res.ok).toBe(true);
    const categories = await loadLiveCategories(db(), wedding.weddingId);
    expect(categories.length).toBeGreaterThan(1);
    const loc = categories.find((c) => c.defaultKey === "location")!;
    expect(defaultCategoryId(categories)).toBe(loc.id);
    if (res.ok) expect(res.data.categoryId).toBe(loc.id);
    const links = await loadBudgetLinks(db(), wedding.weddingId);
    expect(links).toEqual([
      expect.objectContaining({
        locationOptionId: id,
        status: "planned",
        plannedCents: 960_000,
        categoryId: loc.id,
      }),
    ]);
  });

  it("writes the confirmed amount, not the computed one (BR6)", async () => {
    // the estimate is 2 x 4.800 = 9.600 cents; the user confirmed 960.000: that is what is written
    const links = await loadBudgetLinks(db(), wedding.weddingId);
    expect(links[0]!.plannedCents).toBe(960_000);
  });

  it("a second bring is 'already linked' and leaves one item", async () => {
    const id = (await loadBudgetLinks(db(), wedding.weddingId))[0]!.locationOptionId;
    expect(await bring(id)).toMatchObject({
      ok: false,
      code: "already_linked",
      message: "È già in Soldi.",
    });
    expect(await loadBudgetLinks(db(), wedding.weddingId)).toHaveLength(1);
  });

  it("with the predefined 'Location' deleted: first live category, none is recreated", async () => {
    const w2 = (await setup()).wedding;
    const d2 = w2.founderClient as Db;
    await seedDefaultCategories(d2);
    const before = await loadLiveCategories(d2, w2.weddingId);
    const locRow = (
      await d2
        .from("budget_categories")
        .select("id, version")
        .eq("default_key", "location")
        .single()
    ).data!;
    expect(
      (await removeCategory(d2, w2.founder.id, { categoryId: locRow.id, version: locRow.version }))
        .ok,
    ).toBe(true);
    await setEstimate(d2, { weddingId: w2.weddingId, source: "manual", manual: manual(1) });
    const id = await newLocation(w2, "Casale", 1_000);
    const res = await bringToBudget(d2, {
      optionId: id,
      description: "Location: Casale",
      plannedCents: 1_000,
    });
    const after = await loadLiveCategories(d2, w2.weddingId);
    expect(after.map((c) => c.id)).toEqual(
      before.filter((c) => c.id !== locRow.id).map((c) => c.id),
    );
    expect(res.ok && res.data.categoryId).toBe(after[0]!.id);
    const all = await d2.from("budget_categories").select("id").eq("wedding_id", w2.weddingId);
    expect(all.data).toHaveLength(before.length);
  }, 60_000);

  it("refuses per canBring (empty, too large) and a location that is not chosen", async () => {
    const w = (await setup()).wedding;
    const d = w.founderClient as Db;
    await seedDefaultCategories(d);
    const empty = await newLocation(w, "Vuota", null, false);
    const candidate = await newLocation(w, "Candidata", 100, false);
    expect(
      await bringToBudget(d, { optionId: empty, description: "x", plannedCents: 1 }),
    ).toMatchObject({ ok: false, code: "empty" });
    const big = await newLocation(w, "Enorme", 100_000_000_000);
    await setEstimate(d, { weddingId: w.weddingId, source: "manual", manual: manual(2) });
    expect(
      await bringToBudget(d, { optionId: big, description: "x", plannedCents: 1 }),
    ).toMatchObject({ ok: false, code: "too_large" });
    await setEstimate(d, { weddingId: w.weddingId, source: "manual", manual: manual(1) });
    const limit = await bringToBudget(d, {
      optionId: big,
      description: "x",
      plannedCents: 100_000_000_000,
    });
    expect(limit.ok).toBe(true);
    expect(
      await bringToBudget(d, { optionId: candidate, description: "x", plannedCents: 100 }),
    ).toMatchObject({
      ok: false,
      code: "location_not_chosen",
      message: "Solo la location scelta si porta in Soldi.",
    });
    expect(
      await bringToBudget(d, {
        optionId: "00000000-0000-4000-8000-000000000000",
        description: "x",
        plannedCents: 1,
      }),
    ).toMatchObject({ code: "location_not_chosen" });
  }, 60_000);

  it("REV-1: a chosen location with only a party price is not 'empty': it can be brought", async () => {
    const w = (await setup()).wedding;
    const d = w.founderClient as Db;
    await seedDefaultCategories(d);
    const id = await newLocation(w, "Solo party", null);
    const patched = await d
      .from("decision_options")
      .update({ party_price_adult_cents: 4_000 })
      .eq("id", id);
    expect(patched.error).toBeNull();
    await setEstimate(d, {
      weddingId: w.weddingId,
      source: "manual",
      manual: manual(0),
      manualParty: manual(5),
    });
    const res = await bringToBudget(d, {
      optionId: id,
      description: "Party",
      plannedCents: 20_000,
    });
    expect(res).toMatchObject({ ok: true });
  }, 60_000);

  it("two partners bring together: exactly one item, the others 'already linked'; again after deleting it", async () => {
    const s = await setup();
    const w = s.wedding;
    const b = s.partner.client as Db;
    const d = w.founderClient as Db;
    await seedDefaultCategories(d);
    await setEstimate(d, { weddingId: w.weddingId, source: "manual", manual: manual(3) });
    const id = await newLocation(w, "Corsa", 100);
    for (let round = 0; round < 2; round += 1) {
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, k) =>
          bringToBudget(k % 2 ? b : d, {
            optionId: id,
            description: "Location: Corsa",
            plannedCents: 300,
          }),
        ),
      );
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.code === "already_linked")).toBe(
        true,
      );
      const links = await loadBudgetLinks(d, w.weddingId);
      expect(links).toHaveLength(1);
      if (round === 0) {
        const removed = await removeItem(d, w.founder.id, {
          itemId: links[0]!.id,
          version: links[0]!.version,
        });
        expect(removed.ok).toBe(true);
        expect(await loadBudgetLinks(d, w.weddingId)).toEqual([]);
      }
    }
  }, 60_000);

  it("updates only the planned amount with the Budget's versioned update, and conflicts like the Budget", async () => {
    const link = (await loadBudgetLinks(db(), wedding.weddingId))[0]!;
    const ok = await updatePlannedFromEstimate(db(), wedding.founder.id, {
      itemId: link.id,
      version: link.version,
      plannedCents: 1_020_000,
    });
    expect(ok).toMatchObject({ ok: true, data: { version: link.version + 1 } });
    const stale = await updatePlannedFromEstimate(partner.client as Db, partner.user.id, {
      itemId: link.id,
      version: link.version,
      plannedCents: 5,
    });
    expect(stale).toMatchObject({ ok: false, code: "conflict" });
    if (!stale.ok && "conflict" in stale) {
      expect(stale.conflict.current).toMatchObject({
        plannedCents: 1_020_000,
        description: "Location: Villa",
      });
      expect(stale.conflict.changedByName).not.toBeNull();
    }
    const now = (await loadBudgetLinks(db(), wedding.weddingId))[0]!;
    expect(now.plannedCents).toBe(1_020_000);
    expect(now.version).toBe(link.version + 1);
  });

  it("the agreed price and its estimate are written together, only on an agreed linked item", async () => {
    const read = async () => (await loadBudgetLinks(db(), wedding.weddingId))[0]!;
    const planned = await read();
    const write = (over: object) =>
      updateItemAgreed(db(), wedding.founder.id, {
        itemId: planned.id,
        version: planned.version,
        plannedCents: 1_100_000,
        agreedCents: 1_200_000,
        ...over,
      });
    expect(await write({})).toMatchObject({ ok: false, code: "not_agreed" });
    const item = { description: planned.description, plannedCents: planned.plannedCents };
    await updateItem(db(), wedding.founder.id, {
      itemId: planned.id,
      version: planned.version,
      item: { ...item, status: "agreed", agreedCents: 1_050_000 },
    });
    const agreed = await read();
    expect(await write({ version: agreed.version })).toMatchObject({ ok: true });
    expect(await read()).toMatchObject({ plannedCents: 1_100_000, agreedCents: 1_200_000 });
    // "Lascia così": the price stays; an old version is a conflict
    expect(await write({ version: agreed.version, agreedCents: null })).toMatchObject({
      ok: false,
      code: "conflict",
    });
    const now = await read();
    expect(
      await write({ version: now.version, plannedCents: 1_300_000, agreedCents: null }),
    ).toMatchObject({ ok: true });
    const last = await read();
    expect(last).toMatchObject({ plannedCents: 1_300_000, agreedCents: 1_200_000 });
    // back as it was for what follows
    await updateItem(db(), wedding.founder.id, {
      itemId: last.id,
      version: last.version,
      item: { ...item, status: "planned", agreedCents: null },
    });
  });

  it("link states: linked, stale, not chosen, deleted, none", async () => {
    const link = (await loadBudgetLinks(db(), wedding.weddingId))[0]!;
    const state = async () => {
      const { options, context } = await loadLinkedLocations(db(), wedding.weddingId, [
        link.locationOptionId,
      ]);
      const o = options[0]!;
      const est = computeEstimate(o.prices, o.costItems, context!);
      const current = (await loadBudgetLinks(db(), wedding.weddingId))[0] ?? null;
      return linkState(current, { status: o.status, deletedAt: o.deletedAt }, est);
    };
    // planned 10.200 euro, estimate 2 x 48 = 96 euro: changed
    expect(await state()).toBe("stale");
    const fresh = (await loadBudgetLinks(db(), wedding.weddingId))[0]!;
    await updatePlannedFromEstimate(db(), wedding.founder.id, {
      itemId: fresh.id,
      version: fresh.version,
      plannedCents: 9_600,
    });
    expect(await state()).toBe("linked");
    const detail = await locationDetail(wedding);
    const reopened = await reopenDecision(db(), wedding.founder.id, {
      decisionId: detail.id,
      reason: "Ripensamento",
      expectedVersion: detail.version,
    });
    expect(reopened.ok).toBe(true);
    expect(await state()).toBe("not_chosen");
    const opt = (await locationDetail(wedding)).options.find(
      (o) => o.id === link.locationOptionId,
    )!;
    expect(
      (await removeOption(db(), wedding.founder.id, { optionId: opt.id, version: opt.version })).ok,
    ).toBe(true);
    expect(await state()).toBe("deleted");
    const item = (await loadBudgetLinks(db(), wedding.weddingId))[0]!;
    await removeItem(db(), wedding.founder.id, { itemId: item.id, version: item.version });
    expect(await loadBudgetLinks(db(), wedding.weddingId)).toEqual([]);
    expect(linkState(null, { status: "chosen", deletedAt: null })).toBe("none");
  }, 60_000);
});

/** A client whose calls on `table` fail with `code` (any chain, awaited); everything else is real. */
function failing(real: Db, table: string, code: string): Db {
  const chain: unknown = new Proxy(() => undefined, {
    get: (_t, prop) =>
      prop === "then"
        ? (resolve: (v: unknown) => void) => resolve({ data: null, error: { message: "x", code } })
        : chain,
    apply: () => chain,
  });
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "from")
        return (t: string) => (t === table ? chain : target.from(t as "weddings"));
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as Db;
}

describe("location costs: old schema, read-only roles and guards of the linked item", () => {
  let wedding: TestWedding;
  const db = () => wedding.founderClient as Db;

  beforeAll(async () => {
    wedding = (await setup()).wedding;
    await seedDefaultCategories(db());
    await setEstimate(db(), { weddingId: wedding.weddingId, source: "manual", manual: manual(2) });
  }, 60_000);

  it("without the new columns: no links, no linked locations, and bring says 'no_schema'", async () => {
    expect(
      await loadBudgetLinks(failing(db(), "budget_items", "42703"), wedding.weddingId),
    ).toEqual([]);
    const linked = await loadLinkedLocations(
      failing(db(), "decision_options", "42703"),
      wedding.weddingId,
      ["00000000-0000-4000-8000-000000000000"],
    );
    expect(linked.options).toEqual([]);
    expect(linked.context).toMatchObject({ writesReady: true });
    expect(
      await bringToBudget(failing(db(), "decision_options", "42703"), {
        optionId: "00000000-0000-4000-8000-000000000000",
        description: "x",
        plannedCents: 1,
      }),
    ).toMatchObject({
      ok: false,
      code: "no_schema",
      message: "Per ora i costi si possono solo leggere.",
    });
    // any other error is a loading error, not an old schema
    await expect(
      loadBudgetLinks(failing(db(), "budget_items", "42501"), wedding.weddingId),
    ).rejects.toBeInstanceOf(LocationCostsLoadError);
  });

  it("a Budget write refused by the database is 'forbidden' (bring and update)", async () => {
    const id = await newLocation(wedding, "Villa", 1_000);
    const denied = failing(db(), "budget_items", "42501");
    expect(
      await bringToBudget(denied, { optionId: id, description: "x", plannedCents: 1 }),
    ).toMatchObject({
      ok: false,
      code: "forbidden",
      message: "Non puoi modificare il budget.",
    });
    expect(
      await updatePlannedFromEstimate(denied, wedding.founder.id, {
        itemId: id,
        version: 1,
        plannedCents: 1,
      }),
    ).toMatchObject({
      ok: false,
      code: "forbidden",
    });
  });

  it("every category deleted: 'no_category' with the design's error text, nothing is recreated", async () => {
    const w = (await setup()).wedding;
    const d = w.founderClient as Db;
    await seedDefaultCategories(d);
    for (const c of (await d.from("budget_categories").select("id, version")).data ?? []) {
      await removeCategory(d, w.founder.id, { categoryId: c.id, version: c.version });
    }
    await setEstimate(d, { weddingId: w.weddingId, source: "manual", manual: manual(1) });
    const id = await newLocation(w, "Villa", 1_000);
    expect(
      await bringToBudget(d, { optionId: id, description: "x", plannedCents: 1_000 }),
    ).toMatchObject({
      ok: false,
      code: "no_category",
      message: "Non è stato possibile portarla in Soldi. Riprova.",
    });
    expect(await loadLiveCategories(d, w.weddingId)).toEqual([]);
  }, 60_000);

  it("'Aggiorna il previsto' is refused on the server unless the linked item is still 'Previsto'", async () => {
    // a fresh wedding: the location decision of the shared one already has its chosen place
    const w = (await setup()).wedding;
    const db = () => w.founderClient as Db;
    await seedDefaultCategories(db());
    await setEstimate(db(), { weddingId: w.weddingId, source: "manual", manual: manual(2) });
    const wedding = w;
    const id = await newLocation(wedding, "Casale", 1_000);
    const res = await bringToBudget(db(), {
      optionId: id,
      description: "Location: Casale",
      plannedCents: 2_000,
    });
    if (!res.ok) throw new Error("bring failed");
    const link = (await loadBudgetLinks(db(), wedding.weddingId))[0]!;
    const agreed = await updateItem(db(), wedding.founder.id, {
      itemId: link.id,
      version: link.version,
      item: {
        description: "Location: Casale",
        status: "agreed",
        plannedCents: 2_000,
        agreedCents: 2_000,
      },
    });
    expect(agreed.ok).toBe(true);
    const fresh = await db().from("budget_items").select("version").eq("id", link.id).single();
    const refused = await updatePlannedFromEstimate(db(), wedding.founder.id, {
      itemId: link.id,
      version: fresh.data!.version,
      plannedCents: 3_000,
    });
    expect(refused).toMatchObject({ ok: false, code: "not_planned" });
    const row = await db()
      .from("budget_items")
      .select("planned_cents, version")
      .eq("id", link.id)
      .single();
    expect(row.data).toEqual({ planned_cents: 2_000, version: fresh.data!.version });
    // an unlinked item never follows an estimate either
    const plain = await db()
      .from("budget_items")
      .insert({
        wedding_id: wedding.weddingId,
        category_id: (await loadLiveCategories(db(), wedding.weddingId))[0]!.id,
        description: "Altro",
        planned_cents: 5,
      })
      .select("id, version")
      .single();
    expect(
      await updatePlannedFromEstimate(db(), wedding.founder.id, {
        itemId: plain.data!.id,
        version: plain.data!.version,
        plannedCents: 9,
      }),
    ).toMatchObject({ ok: false, code: "not_planned" });
  }, 60_000);
});

/**
 * A client on which the party columns of `location_estimates` do not exist (42703): the schema with
 * migration 1 only. Everything else is real. The probe of `partyReady` is independent of `m3`.
 */
function withoutParty(real: Db, code = "42703"): Db {
  const missing = { data: null, error: { message: "x", code } };
  const dead = { eq: () => ({ maybeSingle: async () => missing }), limit: async () => missing };
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "from") {
        return (t: string) => {
          const builder = target.from(t as "weddings");
          if (t !== "location_estimates") return builder;
          return new Proxy(builder, {
            get(b, p) {
              if (p === "select") {
                return (cols: string) =>
                  cols.includes("manual_party")
                    ? dead
                    : (b.select as (c: string) => unknown).call(b, cols);
              }
              const value = Reflect.get(b, p);
              return typeof value === "function" ? value.bind(b) : value;
            },
          });
        };
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as Db;
}

describe("location costs: party prices and party headcount (FEAT-2026-012)", () => {
  let wedding: TestWedding;
  const db = () => wedding.founderClient as Db;
  const prices = { adultCents: 10_000, childCents: null, infantCents: null };
  const party = { adultCents: 4_000, childCents: null, infantCents: null };

  async function partyColumns(optionId: string) {
    const res = await wedding.founderClient
      .from("decision_options")
      .select("party_price_adult_cents, party_price_child_cents, party_price_infant_cents")
      .eq("id", optionId)
      .single();
    if (res.error) throw new Error(res.error.message);
    return [
      res.data.party_price_adult_cents,
      res.data.party_price_child_cents,
      res.data.party_price_infant_cents,
    ];
  }

  beforeAll(async () => {
    wedding = (await setup()).wedding;
  }, 60_000);

  it("AC12: the manual party numbers are saved and read back; the context is party-ready", async () => {
    const saved = await setEstimate(db(), {
      weddingId: wedding.weddingId,
      source: "manual",
      manual: manual(80, 10, 2),
      manualParty: manual(30, 4, 1),
    });
    expect(saved).toMatchObject({ ok: true });
    const ctx = await loadEstimateContext(db(), wedding.weddingId);
    expect(ctx.partyReady).toBe(true);
    expect(ctx.setting).toMatchObject({
      manualAdults: 80,
      manualPartyAdults: 30,
      manualPartyChildren: 4,
      manualPartyInfants: 1,
    });
    expect(resolvePeople(ctx.setting, ctx.counts, ctx.band).people).toEqual({
      main: { adults: 80, children: 10, infants: 2 },
      party: { adults: 30, children: 4, infants: 1 },
    });
  });

  it("keeps the party numbers when only the source changes, refuses a number out of range", async () => {
    expect(
      await setEstimate(db(), { weddingId: wedding.weddingId, source: "guest_list" }),
    ).toMatchObject({ ok: true });
    const ctx = await loadEstimateContext(db(), wedding.weddingId);
    expect(ctx.setting).toMatchObject({ source: "guest_list", manualPartyAdults: 30 });
    expect(
      await setEstimate(db(), {
        weddingId: wedding.weddingId,
        source: "manual",
        manualParty: manual(10_000),
      }),
    ).toMatchObject({ ok: false, code: "invalid_number" });
  });

  it("AC15, AC16: an option saves its party prices on add and on update; the total counts them", async () => {
    const decision = await locationDetail(wedding);
    const added = await addOption(db(), {
      decisionId: decision.id,
      option: { ...place("Villa Rosa"), pricePerPerson: prices, partyPricePerPerson: party },
    });
    if (!added.ok) throw new Error("addOption failed");
    const id = added.data.optionId;
    expect(await partyColumns(id)).toEqual([4_000, null, null]);

    const fresh = await locationDetail(wedding);
    const version = fresh.options.find((o) => o.id === id)!.version;
    const updated = await updateOption(db(), wedding.founder.id, {
      optionId: id,
      version,
      option: {
        ...place("Villa Rosa"),
        pricePerPerson: prices,
        partyPricePerPerson: { adultCents: 5_000, childCents: 0, infantCents: null },
      },
    });
    expect(updated).toMatchObject({ ok: true });
    expect(await partyColumns(id)).toEqual([5_000, 0, null]);

    // an update that sends no party price (an old client) leaves the columns as they are (BR8)
    const again = await locationDetail(wedding);
    const noParty = await updateOption(db(), wedding.founder.id, {
      optionId: id,
      version: again.options.find((o) => o.id === id)!.version,
      option: { ...place("Villa Rosa"), pricePerPerson: prices },
    });
    expect(noParty).toMatchObject({ ok: true });
    expect(await partyColumns(id)).toEqual([5_000, 0, null]);

    // 80 + 30 people at the manual numbers: 80 x 100 + 30 x 50 (children of the party are free: 0)
    await setEstimate(db(), {
      weddingId: wedding.weddingId,
      source: "manual",
      manual: manual(80),
      manualParty: manual(30, 4),
    });
    const { options, context } = await loadLinkedLocations(db(), wedding.weddingId, [id]);
    expect(context?.partyReady).toBe(true);
    expect(options[0]!.partyPrices).toEqual({
      adultCents: 5_000,
      childCents: 0,
      infantCents: null,
    });
    const est = computeEstimate(
      options[0]!.prices,
      options[0]!.costItems,
      context!,
      options[0]!.partyPrices!,
    );
    expect(est.missing).toBeNull();
    expect(est.total).toBe(BigInt(80 * 10_000 + 30 * 5_000));
  }, 60_000);

  it("a location option shows its party prices in the detail view; none read as 'not filled in'", async () => {
    const view = await locationDetail(wedding);
    const villa = view.options.find((o) => o.title === "Villa Rosa")!;
    expect(villa.partyPricePerPerson).toEqual({
      adultCents: 5_000,
      childCents: 0,
      infantCents: null,
    });
  });

  it("migration 1 only: no party numbers, no party counts, nothing new is written or sent", async () => {
    const old = withoutParty(db());
    const ctx = await loadEstimateContext(old, wedding.weddingId);
    expect(ctx.partyReady).toBe(false);
    expect(ctx.writesReady).toBe(true);
    expect(ctx.setting?.manualPartyAdults).toBeUndefined();
    expect(ctx.counts).not.toHaveProperty("guestListParty");
    expect(ctx.counts).not.toHaveProperty("yesParty");
    expect(resolvePeople(ctx.setting, ctx.counts, ctx.band).people).toMatchObject({
      party: { adults: 0, children: 0, infants: 0 },
    });

    // the party numbers of the call are dropped, the rest is saved
    const before = (await loadEstimateContext(db(), wedding.weddingId)).setting;
    const saved = await setEstimate(old, {
      weddingId: wedding.weddingId,
      source: "manual",
      manual: manual(70),
      manualParty: manual(99),
    });
    expect(saved).toMatchObject({ ok: true });
    const after = (await loadEstimateContext(db(), wedding.weddingId)).setting;
    expect(after).toMatchObject({ manualAdults: 70, manualPartyAdults: before?.manualPartyAdults });

    // an option saved on the old schema keeps the party prices it had
    const decision = await locationDetail(wedding);
    const villa = decision.options.find((o) => o.title === "Villa Rosa")!;
    const result = await updateOption(old, wedding.founder.id, {
      optionId: villa.id,
      version: villa.version,
      option: {
        ...place("Villa Rosa"),
        pricePerPerson: prices,
        partyPricePerPerson: { adultCents: 1, childCents: 1, infantCents: 1 },
      },
    });
    expect(result).toMatchObject({ ok: true });
    expect(await partyColumns(villa.id)).toEqual([5_000, 0, null]);

    // linked locations are read without the party columns
    const linked = await loadLinkedLocations(old, wedding.weddingId, [villa.id]);
    expect(linked.options[0]!.partyPrices).toEqual({
      adultCents: null,
      childCents: null,
      infantCents: null,
    });
  }, 60_000);

  it("any other error of the party probe is a loading error, not the old schema", async () => {
    await expect(
      loadEstimateContext(withoutParty(db(), "42501"), wedding.weddingId),
    ).rejects.toBeInstanceOf(LocationCostsLoadError);
  });
});

/** A client whose `location_operator_count` fails with `code` (an old schema, or an outage). */
function withOperatorCountError(real: Db, code: string): Db {
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "rpc") {
        return (fn: string, ...rest: unknown[]) =>
          fn === "location_operator_count"
            ? Promise.resolve({ data: null, error: { message: "x", code } })
            : (target.rpc as (...a: unknown[]) => unknown).call(target, fn, ...rest);
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as Db;
}

/** A client without `budget/read` (`has_permission` says no), everything else real. */
function withoutBudgetRead(real: Db): Db {
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "rpc") {
        return (fn: string, ...rest: unknown[]) =>
          fn === "has_permission"
            ? Promise.resolve({ data: false, error: null })
            : (target.rpc as (...a: unknown[]) => unknown).call(target, fn, ...rest);
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as Db;
}

describe("location costs: operators in the estimate and the operator price (FEAT-2026-015)", () => {
  let wedding: TestWedding;
  let family: Db;
  let categoryId: string;
  let villa: string;
  const db = () => wedding.founderClient as Db;
  const prices = { adultCents: 10_000, childCents: null, infantCents: null };

  async function supplier(name: string, included: boolean, roles: string[]) {
    const cost = await createCost(db(), {
      name,
      categoryId,
      kind: "one_off",
      amountCents: 100_000,
      childAmountCents: null,
      quantity: null,
      included,
    });
    if (!cost.ok) throw new Error("createCost failed");
    for (const role of roles) {
      const op = await addOperator(db(), { costId: cost.data.id, role });
      if (!op.ok) throw new Error("addOperator failed");
    }
    return cost.data.id;
  }

  async function priceColumn(optionId: string) {
    const res = await db()
      .from("decision_options")
      .select("operator_price_cents")
      .eq("id", optionId)
      .single();
    if (res.error) throw new Error(res.error.message);
    return res.data.operator_price_cents;
  }

  async function saveOption(extra: Partial<OptionInput>) {
    const fresh = await locationDetail(wedding);
    const version = fresh.options.find((o) => o.id === villa)!.version;
    return updateOption(db(), wedding.founder.id, {
      optionId: villa,
      version,
      option: { ...place("Villa Rosa"), pricePerPerson: prices, ...extra },
    });
  }

  beforeAll(async () => {
    wedding = (await setup()).wedding;
    await seedDefaultCategories(db(), wedding.weddingId);
    categoryId = defaultCategoryId(await loadLiveCategories(db(), wedding.weddingId))!;
    const fam = await createUser();
    await serviceClient()
      .from("memberships")
      .insert({ wedding_id: wedding.weddingId, user_id: fam.id, role: "family" });
    family = (await signInAs(fam)) as Db;
    await setEstimate(db(), { weddingId: wedding.weddingId, source: "manual", manual: manual(80) });
    const decision = await locationDetail(wedding);
    const added = await addOption(db(), {
      decisionId: decision.id,
      option: { ...place("Villa Rosa"), pricePerPerson: prices },
    });
    if (!added.ok) throw new Error("addOption failed");
    villa = added.data.optionId;
  }, 60_000);

  it("AC4, AC9: with no operators the context counts 0 and the estimate is as before", async () => {
    const ctx = await loadEstimateContext(db(), wedding.weddingId);
    expect(ctx).toMatchObject({ operatorsReady: true, operators: 0 });
    // a price without operators adds nothing (N = 0): same total, no operators line
    const est = computeEstimate(prices, [], ctx, undefined, 3_500);
    expect(est.total).toBe(800_000n);
    expect(est.missingOperators).toBe(false);
    expect(est.lines.some((l) => l.kind === "operators")).toBe(false);
  });

  it("AC1, AC9: the price is saved: 0 is not empty, omitted leaves it, null clears it", async () => {
    expect(await priceColumn(villa)).toBeNull();
    expect(await saveOption({ operatorPriceCents: 3_500 })).toMatchObject({ ok: true });
    expect(await priceColumn(villa)).toBe(3_500);
    expect(await saveOption({ operatorPriceCents: 0 })).toMatchObject({ ok: true });
    expect(await priceColumn(villa)).toBe(0);
    // an old client sends no price: the column stays as it is
    expect(await saveOption({})).toMatchObject({ ok: true });
    expect(await priceColumn(villa)).toBe(0);
    expect(await saveOption({ operatorPriceCents: null })).toMatchObject({ ok: true });
    expect(await priceColumn(villa)).toBeNull();
    // the same on a new option
    const decision = await locationDetail(wedding);
    const added = await addOption(db(), {
      decisionId: decision.id,
      option: { ...place("Villa Verde"), operatorPriceCents: 0 },
    });
    if (!added.ok) throw new Error("addOption failed");
    expect(await priceColumn(added.data.optionId)).toBe(0);
  }, 60_000);

  it("AC14: the history names the field without amounts; a stale save is a conflict with the price", async () => {
    expect(await saveOption({ operatorPriceCents: 4_321 })).toMatchObject({ ok: true });
    const events = await db()
      .from("decision_events")
      .select("kind, payload")
      .eq("option_id", villa);
    const text = JSON.stringify(events.data);
    expect(text).toContain("operator_price");
    expect(text).not.toContain("4321");
    const view = await locationDetail(wedding);
    const stale = view.options.find((o) => o.id === villa)!.version - 1;
    const conflict = await updateOption(db(), wedding.founder.id, {
      optionId: villa,
      version: stale,
      option: { ...place("Villa Rosa"), pricePerPerson: prices, operatorPriceCents: 1 },
    });
    expect(conflict).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { current: { operatorPriceCents: 4_321 } },
    });
    expect(await priceColumn(villa)).toBe(4_321);
  }, 60_000);

  it("AC5, AC9, AC10: counted operators enter the estimate in every read; N x P, 0 stays a line", async () => {
    await supplier("Fotografo", true, ["Fotografo", "Aiuto fotografo"]);
    await supplier("Band", false, ["Cantante"]); // optional: not counted
    const ctx = await loadEstimateContext(db(), wedding.weddingId);
    expect(ctx.operators).toBe(2);
    const { options, context } = await loadLinkedLocations(db(), wedding.weddingId, [villa]);
    const loc = options[0]!;
    expect(loc.operatorPriceCents).toBe(4_321);
    const est = computeEstimate(
      loc.prices,
      loc.costItems,
      context!,
      loc.partyPrices,
      loc.operatorPriceCents,
    );
    expect(est.total).toBe(800_000n + 2n * 4_321n);
    const free = computeEstimate(prices, [], context!, undefined, 0);
    expect(free.total).toBe(800_000n);
    expect(free.lines.find((l) => l.kind === "operators")).toBeDefined();
    const missing = computeEstimate(prices, [], context!, undefined, null);
    expect(missing.state).toBe("incomplete");
    expect(missing.missingOperators).toBe(true);
    // the detail view carries the price and the summary: the number, and the list with budget/read
    const view = await locationDetail(wedding);
    expect(view.options.find((o) => o.id === villa)!.operatorPriceCents).toBe(4_321);
    expect(view.locationCosts?.operators).toEqual({
      count: 2,
      bySupplier: [
        expect.objectContaining({ name: "Fotografo", roles: ["Fotografo", "Aiuto fotografo"] }),
      ],
    });
  }, 60_000);

  it("AC5: without budget/read the number is there and the list is not; without decisions/read, 0", async () => {
    const noBudget = withoutBudgetRead(db());
    const ctx = await loadEstimateContext(noBudget, wedding.weddingId);
    expect(ctx.operators).toBe(2);
    expect(await loadOperatorsBySupplier(noBudget, wedding.weddingId)).toBeNull();
    // the family role has no decisions/read: the RPC says null, which counts as 0
    expect(await loadEstimateContext(family, wedding.weddingId)).toMatchObject({
      operatorsReady: true,
      operators: 0,
    });
  });

  it("AC15: function missing hides the operators and the totals are as today; other errors surface", async () => {
    const old = withOperatorCountError(db(), "PGRST202");
    const ctx = await loadEstimateContext(old, wedding.weddingId);
    expect(ctx).toMatchObject({ operatorsReady: false, operators: 0 });
    const est = computeEstimate(prices, [], ctx, undefined, 4_321);
    expect(est.total).toBe(800_000n);
    expect(est.missingOperators).toBe(false);
    // nothing about the price is read or written below the probe
    const linked = await loadLinkedLocations(old, wedding.weddingId, [villa]);
    expect(linked.options[0]!.operatorPriceCents).toBeNull();
    expect(await saveOption({ operatorPriceCents: 4_321 })).toMatchObject({ ok: true });
    const saved = await updateOption(old, wedding.founder.id, {
      optionId: villa,
      version: (await locationDetail(wedding)).options.find((o) => o.id === villa)!.version,
      option: { ...place("Villa Rosa"), pricePerPerson: prices, operatorPriceCents: 9 },
    });
    expect(saved).toMatchObject({ ok: true });
    expect(await priceColumn(villa)).toBe(4_321);
    await expect(
      loadEstimateContext(withOperatorCountError(db(), "42501"), wedding.weddingId),
    ).rejects.toBeInstanceOf(LocationCostsLoadError);
  }, 60_000);

  it("AC9: a location with only the operator price is not 'empty': it can be brought", async () => {
    const only = await newLocation(wedding, "Solo operatori", null, false);
    const decision = await locationDetail(wedding);
    const chosen = await chooseOption(db(), wedding.founder.id, {
      decisionId: decision.id,
      optionId: only,
      expectedVersion: decision.version,
    });
    if (!chosen.ok) throw new Error(`choose failed: ${chosen.message}`);
    const input = { optionId: only, description: "Location", plannedCents: 1 };
    expect(await bringToBudget(db(), input)).toMatchObject({ ok: false, code: "empty" });
    const row = await db().from("decision_options").select("version").eq("id", only).single();
    const up = await updateOption(db(), wedding.founder.id, {
      optionId: only,
      version: row.data!.version,
      option: { ...place("Solo operatori"), operatorPriceCents: 1_000 },
    });
    expect(up).toMatchObject({ ok: true });
    expect(await bringToBudget(db(), input)).toMatchObject({ ok: true });
  }, 60_000);
});

describe("location costs: operators in the grand total and Porta nel Budget (AC9, AC10, QA-3)", () => {
  let wedding: TestWedding;
  let a: string;
  let b: string;
  const db = () => wedding.founderClient as Db;
  const adult = (cents: number) => ({ adultCents: cents, childCents: null, infantCents: null });

  async function setPrice(id: string, adultCents: number, operatorPriceCents: number | null) {
    const row = await db().from("decision_options").select("version").eq("id", id).single();
    const done = await updateOption(db(), wedding.founder.id, {
      optionId: id,
      version: row.data!.version,
      option: { ...place("x"), pricePerPerson: adult(adultCents), operatorPriceCents },
    });
    if (!done.ok) throw new Error("updateOption failed");
  }

  async function page() {
    const p = await loadCostsPage(db());
    if (!p.ready) throw new Error("costs not ready");
    return p;
  }

  /** The rows of "Totale con ciascuna location", built as the page builds them. */
  async function perLocation() {
    const p = await page();
    const others = otherCostsTotal(
      p.costs,
      p.categories.map((c) => c.id),
      p.headcount,
    );
    const list = p.locations.map((l) => ({
      id: l.id,
      name: l.title,
      estimate: computeEstimate(
        l.prices,
        l.costItems,
        p.context!,
        l.partyPrices,
        l.operatorPriceCents ?? null,
      ),
      discarded: false,
      deleted: false,
    }));
    return perCandidate(list, others);
  }

  beforeAll(async () => {
    wedding = (await setup()).wedding;
    await seedDefaultCategories(db(), wedding.weddingId);
    const categoryId = defaultCategoryId(await loadLiveCategories(db(), wedding.weddingId))!;
    await setEstimate(db(), { weddingId: wedding.weddingId, source: "manual", manual: manual(80) });
    const cost = await createCost(db(), {
      name: "Fotografo",
      categoryId,
      kind: "one_off",
      amountCents: 100_000,
      childAmountCents: null,
      quantity: null,
      included: true,
    });
    if (!cost.ok) throw new Error("createCost failed");
    for (const role of ["Fotografo", "Aiuto fotografo"]) {
      await addOperator(db(), { costId: cost.data.id, role });
    }
    const decision = await locationDetail(wedding);
    const ids: string[] = [];
    for (const title of ["Villa A", "Villa B"]) {
      const added = await addOption(db(), { decisionId: decision.id, option: place(title) });
      if (!added.ok) throw new Error("addOption failed");
      ids.push(added.data.optionId);
    }
    [a, b] = ids as [string, string];
    await setPrice(a, 10_000, null);
    await setPrice(b, 9_000, 4_321);
  }, 60_000);

  it("AC10: 'Totale con ciascuna location' uses the operators row; no price is incomplete", async () => {
    const p = await page();
    expect(p.locations.find((l) => l.id === b)!.operatorPriceCents).toBe(4_321);
    expect(p.locations.find((l) => l.id === a)!.operatorPriceCents).toBeNull();
    const rows = await perLocation();
    // 80 x 90 + 2 x 43,21 + the supplier's 1.000
    expect(rows.find((r) => r.id === b)).toMatchObject({
      group: "complete",
      total: 720_000n + 2n * 4_321n + 100_000n,
    });
    expect(rows.find((r) => r.id === a)).toMatchObject({ group: "incomplete", total: null });
    // a price of 0 is a price: the line stays and the total is the base one
    await setPrice(a, 10_000, 0);
    expect((await perLocation()).find((r) => r.id === a)).toMatchObject({
      group: "complete",
      total: 800_000n + 100_000n,
    });
    await setPrice(a, 10_000, null);
  }, 60_000);

  it("AC10, AC9: the grand total of the chosen location counts N x P; without P it is incomplete", async () => {
    const decision = await locationDetail(wedding);
    const chosen = await chooseOption(db(), wedding.founder.id, {
      decisionId: decision.id,
      optionId: b,
      expectedVersion: decision.version,
    });
    if (!chosen.ok) throw new Error(`choose failed: ${chosen.message}`);
    const withPrice = totalOf(await page());
    expect(withPrice).toMatchObject({
      state: "complete",
      locationCents: 720_000n + 2n * 4_321n,
      total: 720_000n + 2n * 4_321n + 100_000n,
    });
    // QA-3: N > 0 and no price: "Porta nel Budget" is still allowed (incomplete, partial amount)
    await setPrice(b, 9_000, null);
    expect(totalOf(await page())).toMatchObject({ state: "incomplete", total: null });
    expect(
      await bringToBudget(db(), { optionId: b, description: "Villa B", plannedCents: 720_000 }),
    ).toMatchObject({ ok: true });
  }, 60_000);
});

/** A client whose `location_cost_items_level` probe fails with `code` (an old schema, or an outage). */
function withLevelProbeError(real: Db, code: string): Db {
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "rpc") {
        return (fn: string, ...rest: unknown[]) =>
          fn === "location_cost_items_level"
            ? Promise.resolve({ data: null, error: { message: "x", code } })
            : (target.rpc as (...a: unknown[]) => unknown).call(target, fn, ...rest);
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as Db;
}

describe("location costs: costs that also count the party-only people (R-17)", () => {
  let wedding: TestWedding;
  let villa: string;
  const db = () => wedding.founderClient as Db;
  const main100 = { adultCents: 10_000, childCents: null, infantCents: null };
  const party40 = { adultCents: 4_000, childCents: null, infantCents: null };
  // Confettata: € 5 a persona, children as adults.
  const confettata = (alsoParty: boolean) => ({
    id: "6f1c1f0e-8f5b-4c7e-9a52-0d4c8a1b2c3d",
    name: "Confettata",
    kind: "per_person" as const,
    amountCents: 500,
    childAmountCents: null,
    included: true,
    ...(alsoParty ? { alsoParty: true as const } : {}),
  });

  async function save(alsoParty: boolean) {
    const fresh = (await locationDetail(wedding)).options.find((o) => o.id === villa)!;
    const res = await updateOption(db(), wedding.founder.id, {
      optionId: villa,
      version: fresh.version,
      // The sheet saw the lit cost: level 3 (the guard needs it to turn it off).
      partyCostsSeen: fresh.costItems.some((i) => "alsoParty" in i),
      option: {
        ...place("Villa Party"),
        pricePerPerson: main100,
        partyPricePerPerson: party40,
        costItems: [confettata(alsoParty)],
      },
    });
    if (!res.ok) throw new Error(`save failed: ${res.message}`);
  }

  async function total() {
    const { options, context } = await loadLinkedLocations(db(), wedding.weddingId, [villa]);
    const o = options[0]!;
    return {
      est: computeEstimate(o.prices, o.costItems, context!, o.partyPrices, o.operatorPriceCents),
      option: o,
    };
  }

  beforeAll(async () => {
    wedding = (await setup()).wedding;
    await seedDefaultCategories(db(), wedding.weddingId);
    // 70 main + 30 party-only people
    await setEstimate(db(), {
      weddingId: wedding.weddingId,
      source: "manual",
      manual: manual(70),
      manualParty: manual(30),
    });
    const added = await addOption(db(), {
      decisionId: (await locationDetail(wedding)).id,
      option: {
        ...place("Villa Party"),
        pricePerPerson: main100,
        partyPricePerPerson: party40,
        costItems: [confettata(true)],
      },
    });
    if (!added.ok) throw new Error("addOption failed");
    villa = added.data.optionId;
  }, 60_000);

  it("AC11: the probe says ready; only 'function missing' hides the switch, any other error surfaces", async () => {
    expect(await loadEstimateContext(db(), wedding.weddingId)).toMatchObject({
      partyCostsReady: true,
    });
    for (const code of ["PGRST202", "42883"]) {
      expect(
        await loadEstimateContext(withLevelProbeError(db(), code), wedding.weddingId),
      ).toMatchObject({ partyCostsReady: false, writesReady: true });
    }
    for (const code of ["42501", "XX000", "PGRST301"]) {
      await expect(
        loadEstimateContext(withLevelProbeError(db(), code), wedding.weddingId),
      ).rejects.toBeInstanceOf(LocationCostsLoadError);
    }
  });

  it("AC2, AC6: the lit cost adds its party part to the estimate 'Porta nel Budget' proposes", async () => {
    const { est, option } = await total();
    expect(option.costItems[0]).toMatchObject({ alsoParty: true });
    // 70 x 100 + 30 x 40 + 5 x 70 + 5 x 30
    expect(est.total).toBe(700_000n + 120_000n + 35_000n + 15_000n);
    expect(est.state).toBe("complete");
  });

  it("AC6: a chosen location is brought with that amount; switching the cost off makes it stale (AC8)", async () => {
    const decision = await locationDetail(wedding);
    const chosen = await chooseOption(db(), wedding.founder.id, {
      decisionId: decision.id,
      optionId: villa,
      expectedVersion: decision.version,
    });
    if (!chosen.ok) throw new Error(`choose failed: ${chosen.message}`);
    expect(
      await bringToBudget(db(), {
        optionId: villa,
        description: "Villa Party",
        plannedCents: 870_000,
      }),
    ).toMatchObject({ ok: true });
    const stateNow = async () => {
      const { est, option } = await total();
      const link = (await loadBudgetLinks(db(), wedding.weddingId))[0] ?? null;
      return linkState(link, { status: option.status, deletedAt: option.deletedAt }, est);
    };
    expect(await stateNow()).toBe("linked");
    await save(false);
    // 70 x 100 + 30 x 40 + 5 x 70: the party part of the cost is gone
    expect((await total()).est.total).toBe(855_000n);
    expect(await stateNow()).toBe("stale");
    await save(true);
    expect(await stateNow()).toBe("linked");
  }, 60_000);

  it("AC4: 'Totale con ciascuna location' counts the lit cost for that candidate only", async () => {
    const decision = await locationDetail(wedding);
    const reopened = await reopenDecision(db(), wedding.founder.id, {
      decisionId: decision.id,
      reason: "Ripensamento",
      expectedVersion: decision.version,
    });
    expect(reopened.ok).toBe(true);
    const other = await addOption(db(), {
      decisionId: decision.id,
      option: {
        ...place("Villa Senza"),
        pricePerPerson: main100,
        partyPricePerPerson: party40,
        costItems: [confettata(false)],
      },
    });
    if (!other.ok) throw new Error("addOption failed");
    const p = await loadCostsPage(db());
    if (!p.ready) throw new Error("costs not ready");
    const others = otherCostsTotal(
      p.costs,
      p.categories.map((c) => c.id),
      p.headcount,
    );
    const rows = perCandidate(
      p.locations.map((l) => ({
        id: l.id,
        name: l.title,
        estimate: computeEstimate(
          l.prices,
          l.costItems,
          p.context!,
          l.partyPrices,
          l.operatorPriceCents ?? null,
        ),
        discarded: false,
        deleted: false,
      })),
      others,
    );
    expect(rows.find((r) => r.id === villa)).toMatchObject({ group: "complete", total: 870_000n });
    expect(rows.find((r) => r.id === other.data.optionId)).toMatchObject({
      group: "complete",
      total: 855_000n,
    });
  }, 60_000);
});
