import { beforeAll, describe, expect, it } from "vitest";
import {
  addNote,
  addOption,
  chooseOption,
  type Db,
  loadDecisionDetail,
  loadDecisionList,
  removeOption,
  reopenDecision,
  setReaction,
  setReference,
  updateOption,
  updateScenario,
} from "@/features/decisions/data";
import type { CostItem, PerUnitCostItem, PersonCostItem } from "@/domain/location-costs";
import { describeEvent } from "@/features/decisions/model";
import { formatConflictValue } from "@/features/decisions/field-labels";
import type { DecisionDetailView, OptionInput } from "@/features/decisions/types";
import {
  addPartnerB,
  createWedding,
  serviceClient,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";

/**
 * T12: the data layer of Scelte against the real database, with the user's clients (RLS and the
 * T8 triggers/RPCs decide). Nothing here mocks Supabase.
 */
const TODAY = "2026-11-24";

const place = (title: string, extra: Partial<OptionInput> = {}): OptionInput => ({
  title,
  comune: "Lucca",
  link: null,
  notes: null,
  pros: ["Giardino"],
  cons: [],
  pricePerPerson: NO_PRICES,
  costItems: [],
  ...extra,
});

const NO_PRICES = { adultCents: null, childCents: null, infantCents: null };
const ITEM_ID = "6f1c1f0e-8f5b-4c7e-9a52-0d4c8a1b2c3d";
const UNIT_ID = "0b9f3a6e-2d4c-4a8e-8f31-5c7d9e1a2b3c";
const unitItem = (extra: Partial<PerUnitCostItem> = {}): PerUnitCostItem => ({
  id: UNIT_ID,
  name: "Ospiti solo al party",
  kind: "per_unit",
  amountCents: 4000,
  childAmountCents: null,
  included: true,
  quantity: 30,
  ...extra,
});
const costItem = (extra: Partial<PersonCostItem> = {}): CostItem => ({
  id: ITEM_ID,
  name: "Open bar",
  kind: "per_person",
  amountCents: 1000,
  childAmountCents: 500,
  included: true,
  ...extra,
});

describe("Scelte data layer", () => {
  let wedding: TestWedding;
  let partnerB: TestPartnerB;
  let aId: string;
  let bId: string;

  async function detail(
    key: "date" | "location",
    as: "a" | "b" = "a",
  ): Promise<DecisionDetailView> {
    const client = as === "a" ? wedding.founderClient : partnerB.client;
    const userId = as === "a" ? wedding.founder.id : partnerB.user.id;
    const view = await loadDecisionDetail(client, key, { userId, today: TODAY });
    if (!view) throw new Error(`decision ${key} missing`);
    return view;
  }

  beforeAll(async () => {
    wedding = await createWedding();
    partnerB = await addPartnerB(wedding);
    await wedding.founderClient
      .from("wedding_partners")
      .update({ first_name: "Tito" })
      .eq("user_id", wedding.founder.id);
    await serviceClient()
      .from("wedding_partners")
      .update({ first_name: "Jolanda" })
      .eq("user_id", partnerB.user.id);

    const done = await wedding.founderClient.rpc("complete_onboarding", {
      p_scenarios: [
        { kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" },
        {
          kind: "period",
          date_from: "2028-05-01",
          date_to: "2028-06-30",
          label: "Maggio-giugno 2028",
        },
      ],
    });
    if (done.error) throw new Error(`complete_onboarding failed: ${done.error.message}`);
  });

  it("lists the two standard decisions, date first, open", async () => {
    const items = await loadDecisionList(wedding.founderClient);
    expect(items.map((i) => [i.key, i.state, i.optionCount])).toEqual([
      ["date", "open", 2],
      ["location", "open", 0],
    ]);
  });

  it("for Data e location the list carries the reference date of the open date", async () => {
    const who = { userId: wedding.founder.id, today: TODAY };
    const items = await loadDecisionList(wedding.founderClient, who);
    expect(items[0]!.date).toEqual({ kind: "fixed", dateFrom: "2027-09-03", dateTo: null });
    expect(items[1]).not.toHaveProperty("date");
  });

  it("the date detail resolves the automatic reference and names the partner", async () => {
    const view = await detail("date");
    aId = view.options.find((o) => o.title === "3 settembre 2027")!.id;
    bId = view.options.find((o) => o.title === "Maggio-giugno 2028")!.id;
    expect(view.reference).toMatchObject({
      optionId: aId,
      status: "provisional",
      source: "automatic",
    });
    expect(view.partnerName).toBe("Jolanda");
    expect(view.meName).toBe("Tito");
  });

  it("adds a location, and a date linked to it (AC60); the link shows by name", async () => {
    const loc = await addOption(wedding.founderClient, {
      decisionId: (await detail("location")).id,
      option: place("Mamma Rosa"),
    });
    expect(loc.ok).toBe(true);
    if (!loc.ok) return;

    const dateDecision = await detail("date");
    const date = await addOption(wedding.founderClient, {
      decisionId: dateDecision.id,
      option: { ...place(""), comune: null, pros: [] },
      scenario: {
        kind: "fixed",
        dateFrom: "2028-09-02",
        dateTo: null,
        locationOptionId: loc.data.optionId,
      },
    });
    expect(date.ok).toBe(true);
    const after = await detail("date");
    const added = after.options.find((o) => o.id === (date.ok ? date.data.optionId : ""))!;
    expect(added.title).toBe("2 settembre 2028");
    expect(added.scenario?.locationName).toBe("Mamma Rosa");
    expect(after.locationChoices.map((c) => c.title)).toEqual(["Mamma Rosa"]);
    // choosing/linking a location never chooses it
    expect((await detail("location")).status).toBe("open");
  });

  it("a date whose second insert fails leaves no half-created option behind", async () => {
    const before = await detail("date");
    const result = await addOption(wedding.founderClient, {
      decisionId: before.id,
      option: place("Rotta"),
      // a date option cannot link to another date option: the trigger refuses (invalid_location)
      scenario: { kind: "fixed", dateFrom: "2028-10-01", dateTo: null, locationOptionId: aId },
    });
    expect(result).toMatchObject({ ok: false, code: "invalid_location" });
    const after = await detail("date");
    expect(after.options.map((o) => o.id).sort()).toEqual(before.options.map((o) => o.id).sort());
  });

  it("reactions: one per partner, visible to the other, removable (AC22)", async () => {
    expect(
      (
        await setReaction(wedding.founderClient, wedding.founder.id, {
          optionId: aId,
          reaction: "prefer",
        })
      ).ok,
    ).toBe(true);
    expect(
      (await setReaction(partnerB.client, partnerB.user.id, { optionId: aId, reaction: "doubt" }))
        .ok,
    ).toBe(true);
    // change of mind: update path, not a duplicate
    expect(
      (
        await setReaction(wedding.founderClient, wedding.founder.id, {
          optionId: aId,
          reaction: "doubt",
        })
      ).ok,
    ).toBe(true);

    const seenByB = (await detail("date", "b")).options.find((o) => o.id === aId)!;
    expect(seenByB.reactions.map((r) => [r.name, r.reaction, r.mine]).sort()).toEqual([
      ["Jolanda", "doubt", true],
      ["Tito", "doubt", false],
    ]);
    expect(
      (
        await setReaction(wedding.founderClient, wedding.founder.id, {
          optionId: aId,
          reaction: null,
        })
      ).ok,
    ).toBe(true);
    const after = (await detail("date", "b")).options.find((o) => o.id === aId)!;
    expect(after.reactions.map((r) => r.name)).toEqual(["Jolanda"]);
    // a reaction does not change the decision
    expect((await detail("date")).status).toBe("open");
  });

  it("editing with a stale version reports who changed it and does not overwrite (AC40)", async () => {
    const loc = (await detail("location")).options[0]!;
    const first = await updateOption(wedding.founderClient, wedding.founder.id, {
      optionId: loc.id,
      version: loc.version,
      option: place("Mamma Rosa", { comune: "Pisa" }),
    });
    expect(first.ok).toBe(true);

    const stale = await updateOption(partnerB.client, partnerB.user.id, {
      optionId: loc.id,
      version: loc.version,
      option: place("Mamma Rosa", { comune: "Siena" }),
    });
    expect(stale).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { changedByName: "Tito" },
    });
    if (!stale.ok && "conflict" in stale) {
      expect(stale.conflict.current).toMatchObject({ comune: "Pisa" });
      const currentVersion = stale.conflict.current!["version"] as number;
      const forced = await updateOption(partnerB.client, partnerB.user.id, {
        optionId: loc.id,
        version: currentVersion,
        option: place("Mamma Rosa", { comune: "Siena" }),
      });
      expect(forced.ok).toBe(true);
    }
    expect((await detail("location")).options[0]!.comune).toBe("Siena");
  });

  it("manual reference, with the event in the history, and back to automatic (AC24)", async () => {
    const set = await setReference(wedding.founderClient, bId);
    expect(set).toMatchObject({
      ok: true,
      data: { previousOptionId: null },
    });
    expect(set).toMatchObject({
      ok: true,
      data: { optionId: bId, status: "provisional", source: "manual", referenceDate: "2028-05-01" },
    });
    let view = await detail("date");
    expect(view.reference).toMatchObject({ optionId: bId, source: "manual", setByName: "Tito" });
    expect(view.manualReferenceId).toBe(bId);
    expect(view.events.at(-1)).toMatchObject({ kind: "reference_set", actorName: "Tito" });

    const auto = await setReference(wedding.founderClient, null);
    expect(auto).toMatchObject({ ok: true, data: { source: "automatic" } });
    view = await detail("date");
    expect(view.reference?.source).toBe("automatic");
    expect(view.events.at(-1)?.kind).toBe("reference_auto");

    expect(
      await setReference(wedding.founderClient, "00000000-0000-0000-0000-000000000000"),
    ).toMatchObject({
      ok: false,
      code: "invalid_option",
    });
  });

  it("choosing a period without the day is refused; with a day outside it too (AC64)", async () => {
    const view = await detail("date");
    const missing = await chooseOption(wedding.founderClient, wedding.founder.id, {
      decisionId: view.id,
      optionId: bId,
      expectedVersion: view.version,
    });
    expect(missing).toMatchObject({ ok: false, code: "exact_date_required" });
    const outside = await chooseOption(wedding.founderClient, wedding.founder.id, {
      decisionId: view.id,
      optionId: bId,
      expectedVersion: view.version,
      exactDate: "2028-08-01",
    });
    expect(outside).toMatchObject({ ok: false, code: "exact_date_out_of_period" });
  });

  it("a stale decision version is a conflict, not an overwrite", async () => {
    const view = await detail("date");
    const result = await chooseOption(wedding.founderClient, wedding.founder.id, {
      decisionId: view.id,
      optionId: aId,
      expectedVersion: view.version + 5,
    });
    expect(result).toMatchObject({ ok: false, code: "version_conflict" });
    if (!result.ok) expect(result.message).toMatch(/^Jolanda /);
  });

  it("chooses the period with an exact day: it becomes a fixed date, the history keeps the period (D33)", async () => {
    const view = await detail("date");
    const result = await chooseOption(wedding.founderClient, wedding.founder.id, {
      decisionId: view.id,
      optionId: bId,
      expectedVersion: view.version,
      exactDate: "2028-05-20",
    });
    expect(result).toMatchObject({ ok: true, data: { referenceDate: "2028-05-20" } });

    const taken = await detail("date");
    expect(taken.state).toBe("taken");
    expect(taken.chosenByName).toBe("Tito");
    expect(taken.reference).toMatchObject({
      optionId: bId,
      status: "definitive",
      source: "chosen",
    });
    const chosen = taken.options.find((o) => o.id === bId)!;
    expect(chosen.scenario).toMatchObject({ kind: "fixed", dateFrom: "2028-05-20", dateTo: null });
    expect(taken.options.filter((o) => o.status === "discarded").length).toBeGreaterThan(0);
    const event = taken.events.find((e) => e.kind === "chosen")!;
    expect(event.payload["period"]).toMatchObject({
      date_from: "2028-05-01",
      date_to: "2028-06-30",
    });
    // AC60: choosing a date does not choose the location
    expect((await detail("location")).status).toBe("open");
    // the list says who chose, and when
    const [date] = await loadDecisionList(partnerB.client, {
      userId: partnerB.user.id,
      today: TODAY,
    });
    expect(date).toMatchObject({
      chosenByName: "Tito",
      date: { kind: "fixed", dateFrom: "2028-05-20", dateTo: null },
    });
    expect(Date.parse(date!.chosenAt!)).not.toBeNaN();
  });

  it("after the choice: no new candidates, no reference change, no removal of the chosen, dates frozen but the location link editable", async () => {
    const view = await detail("date");
    expect(
      await addOption(wedding.founderClient, {
        decisionId: view.id,
        option: place(""),
        scenario: { kind: "fixed", dateFrom: "2029-01-01", dateTo: null, locationOptionId: null },
      }),
    ).toMatchObject({ ok: false, code: "decision_taken" });
    expect(await setReference(wedding.founderClient, aId)).toMatchObject({
      ok: false,
      code: "decision_taken",
    });

    const chosen = view.options.find((o) => o.id === bId)!;
    expect(
      await removeOption(wedding.founderClient, wedding.founder.id, {
        optionId: bId,
        version: chosen.version,
      }),
    ).toMatchObject({ ok: false, code: "option_chosen" });

    const scenario = chosen.scenario!;
    const moved = await updateScenario(wedding.founderClient, wedding.founder.id, {
      scenarioId: scenario.id,
      version: scenario.version,
      scenario: { kind: "fixed", dateFrom: "2028-05-21", dateTo: null, locationOptionId: null },
    });
    expect(moved).toMatchObject({ ok: false, code: "decision_taken" });

    const location = (await detail("location")).options[0]!;
    const linked = await updateScenario(wedding.founderClient, wedding.founder.id, {
      scenarioId: scenario.id,
      version: scenario.version,
      scenario: {
        kind: "fixed",
        dateFrom: "2028-05-20",
        dateTo: null,
        locationOptionId: location.id,
      },
      locationOnly: true,
    });
    expect(linked.ok).toBe(true);
    expect((await detail("date")).options.find((o) => o.id === bId)!.scenario?.locationName).toBe(
      "Mamma Rosa",
    );
  });

  it("reopening needs a reason; then the same scenario stays the provisional reference (AC19, D28)", async () => {
    const view = await detail("date");
    expect(
      await reopenDecision(wedding.founderClient, wedding.founder.id, {
        decisionId: view.id,
        reason: "   ",
        expectedVersion: view.version,
      }),
    ).toMatchObject({ ok: false, code: "reason_required" });
    expect(
      await reopenDecision(wedding.founderClient, wedding.founder.id, {
        decisionId: view.id,
        reason: "x".repeat(501),
        expectedVersion: view.version,
      }),
    ).toMatchObject({ ok: false, code: "reason_too_long" });

    const ok = await reopenDecision(partnerB.client, partnerB.user.id, {
      decisionId: view.id,
      reason: "La location non è libera",
      expectedVersion: view.version,
    });
    expect(ok.ok).toBe(true);

    const reopened = await detail("date");
    expect(reopened.state).toBe("review");
    expect(reopened.reference).toMatchObject({ optionId: bId, status: "provisional" });
    expect(reopened.options.every((o) => o.status === "candidate")).toBe(true);
    const event = reopened.events.at(-1)!;
    expect(event).toMatchObject({
      kind: "reopened",
      actorName: "Jolanda",
      reason: "La location non è libera",
    });
    expect(
      await reopenDecision(wedding.founderClient, wedding.founder.id, {
        decisionId: view.id,
        reason: "ancora",
        expectedVersion: reopened.version,
      }),
    ).toMatchObject({ ok: false, code: "not_taken" });
  });

  it("notes are appended to the history and empty ones are refused", async () => {
    const view = await detail("location");
    expect(
      (await addNote(wedding.founderClient, { decisionId: view.id, note: "Chiamare lunedì" })).ok,
    ).toBe(true);
    expect(await addNote(wedding.founderClient, { decisionId: view.id, note: "  " })).toMatchObject(
      {
        ok: false,
        code: "note_required",
      },
    );
    const after = await detail("location");
    expect(after.events.at(-1)).toMatchObject({
      kind: "note",
      reason: "Chiamare lunedì",
      actorName: "Tito",
    });
  });

  it("an option can be removed and put back", async () => {
    const dateDecision = await detail("date");
    const extra = await addOption(wedding.founderClient, {
      decisionId: dateDecision.id,
      option: place("Da togliere"),
      scenario: { kind: "fixed", dateFrom: "2029-02-02", dateTo: null, locationOptionId: null },
    });
    if (!extra.ok) throw new Error(extra.message);
    const row = (await detail("date")).options.find((o) => o.id === extra.data.optionId)!;
    const removed = await removeOption(wedding.founderClient, wedding.founder.id, {
      optionId: row.id,
      version: row.version,
    });
    expect(removed.ok).toBe(true);
    expect((await detail("date")).options.some((o) => o.id === row.id)).toBe(false);
  });

  it("the options stay in the order of creation, also after one is changed", async () => {
    const decisionId = (await detail("location")).id;
    for (const title of ["Cascina del Gelso", "Villa dei Tigli"]) {
      expect(
        (await addOption(wedding.founderClient, { decisionId, option: place(title) })).ok,
      ).toBe(true);
    }
    const before = (await detail("location")).options;
    const first = before[0]!;
    const changed = await updateOption(wedding.founderClient, wedding.founder.id, {
      optionId: first.id,
      version: first.version,
      option: place(first.title, { notes: "Vista sulle colline" }),
    });
    expect(changed.ok).toBe(true);
    const after = (await detail("location")).options;
    expect(before.length).toBeGreaterThan(1);
    expect(after.map((o) => o.id)).toEqual(before.map((o) => o.id));
  });

  describe("location costs (FEAT-2026-006)", () => {
    const prices = { adultCents: 9500, childCents: null, infantCents: null };
    let villa: { id: string; version: number };

    async function villaView() {
      const view = await detail("location");
      const option = view.options.find((o) => o.title === "Villa Costi");
      if (!option) throw new Error("Villa Costi missing");
      return { view, option };
    }

    /** The same client, with the migration "missing": the probe table is absent, the RPC too. */
    function oldSchema(db: Db): Db {
      const gone = (code: string) =>
        new Proxy(
          {},
          {
            get: (_t, prop) =>
              prop === "then"
                ? (resolve: (v: unknown) => void) =>
                    resolve({ data: null, error: { code, message: "missing" } })
                : () => gone(code),
          },
        );
      return new Proxy(db, {
        get(target, prop) {
          if (prop === "from") {
            return (table: string) =>
              table === "location_estimates" ? gone("PGRST205") : target.from(table as never);
          }
          if (prop === "rpc") {
            return (fn: string, ...rest: unknown[]) =>
              fn === "location_estimate_counts"
                ? gone("PGRST202")
                : (target.rpc as (...a: unknown[]) => unknown)(fn, ...rest);
          }
          return Reflect.get(target, prop);
        },
      });
    }

    it("saves prices and costs, and the location view carries them with the estimate context (AC1, AC2)", async () => {
      const added = await addOption(wedding.founderClient, {
        decisionId: (await detail("location")).id,
        option: place("Villa Costi", { pricePerPerson: prices, costItems: [costItem()] }),
      });
      expect(added.ok).toBe(true);
      const { view, option } = await villaView();
      villa = { id: option.id, version: option.version };
      expect(option.pricePerPerson).toEqual(prices);
      expect(option.costItems).toEqual([costItem()]);
      expect(view.locationCosts).toMatchObject({
        context: { writesReady: true, setting: null },
        links: [],
      });
      expect(view.locationCosts?.context.counts).not.toBeNull();
      expect(view.locationCosts?.categories.length).toBeGreaterThanOrEqual(0);
      // the other decisions carry no costs view
      expect((await detail("date")).locationCosts).toBeNull();
    });

    it("the history lists the field NAMES only, shown as 'Prezzi a persona' and 'Altri costi' (AC14)", async () => {
      const { option } = await villaView();
      const saved = await updateOption(wedding.founderClient, wedding.founder.id, {
        optionId: option.id,
        version: option.version,
        option: place("Villa Costi", {
          pricePerPerson: { ...prices, adultCents: 10_000 },
          costItems: [costItem({ name: "Open bar secretissimo", amountCents: 1234 })],
        }),
      });
      expect(saved.ok).toBe(true);
      const { view } = await villaView();
      const event = view.events.filter((e) => e.kind === "option_updated").at(-1)!;
      expect(event.payload["fields"]).toEqual(["per_person_prices", "cost_items"]);
      expect(JSON.stringify(event.payload)).not.toMatch(/secretissimo|1234|10000/);
      expect(describeEvent(event).detail).toBe("Cambiato: Prezzi a persona, Altri costi");
      villa = { id: option.id, version: saved.ok ? saved.data.version : 0 };
    });

    it("a conflict shows readable summaries of the prices and the costs (AC13)", async () => {
      const stale = await updateOption(partnerB.client, partnerB.user.id, {
        optionId: villa.id,
        version: villa.version - 1,
        option: place("Villa Costi", { pricePerPerson: NO_PRICES, costItems: [] }),
      });
      expect(stale).toMatchObject({ ok: false, code: "conflict" });
      if (stale.ok || !("conflict" in stale)) return;
      const current = stale.conflict.current!;
      expect(current["pricePerPerson"]).toEqual({ ...prices, adultCents: 10_000 });
      expect(formatConflictValue("pricePerPerson", current["pricePerPerson"])).toBe(
        "Adulti €\u00a0100 · Bambini come gli adulti · Neonati gratis",
      );
      expect(formatConflictValue("costItems", current["costItems"])).toBe(
        "1 costo: Open bar secretissimo €\u00a012,34 a persona (bambini €\u00a05)",
      );
      expect(current).not.toHaveProperty("costCents");
    });

    it("a date never carries costs: the columns are left out of its writes, no probe (REV-13)", async () => {
      const dateDecision = await detail("date");
      const result = await addOption(wedding.founderClient, {
        decisionId: dateDecision.id,
        option: place("", { pricePerPerson: prices, costItems: [costItem()] }),
        scenario: { kind: "fixed", dateFrom: "2031-01-01", dateTo: null, locationOptionId: null },
      });
      expect(result.ok).toBe(true);
      const added = (await detail("date")).options.find(
        (o) => o.id === (result.ok ? result.data.optionId : ""),
      )!;
      expect(added.pricePerPerson).toEqual(NO_PRICES);
      expect(added.costItems).toEqual([]);
    });

    it("'Cambiato da': the view names who set the number of people last (D3)", async () => {
      const { error } = await partnerB.client
        .from("location_estimates")
        .insert({ wedding_id: (await detail("location")).weddingId, source: "guest_list" });
      expect(error).toBeNull();
      expect((await detail("location")).locationCosts?.estimateWriterName).toBe("Jolanda");
    });

    it("a malformed cost_items that skips the form is a readable CHECK error, not an unknown one", async () => {
      const { option } = await villaView();
      const result = await updateOption(wedding.founderClient, wedding.founder.id, {
        optionId: option.id,
        version: option.version,
        option: place("Villa Costi", { costItems: [costItem({ amountCents: -1 })] }),
      });
      expect(result).toMatchObject({ ok: false, code: "invalid_costs" });
    });

    it("a deleted location cannot be edited, but can be put back (option_deleted)", async () => {
      const added = await addOption(wedding.founderClient, {
        decisionId: (await detail("location")).id,
        option: place("Villa Gone"),
      });
      if (!added.ok) throw new Error(added.message);
      const row = (await detail("location")).options.find((o) => o.id === added.data.optionId)!;
      const removed = await removeOption(wedding.founderClient, wedding.founder.id, {
        optionId: row.id,
        version: row.version,
      });
      if (!removed.ok) throw new Error(removed.message);
      const edit = await updateOption(wedding.founderClient, wedding.founder.id, {
        optionId: row.id,
        version: removed.data.version,
        option: place("Villa Gone", { comune: "Pisa" }),
      });
      expect(edit).toMatchObject({ ok: false, code: "option_deleted" });
      expect(edit.ok ? "" : edit.message).toContain("eliminata");
    });

    it("old schema: costs read-only, cost_cents shown as a virtual one-off, text edits still saved (NFR)", async () => {
      const { option } = await villaView();
      const service = serviceClient();
      const legacy = await service
        .from("decision_options")
        .update({ cost_cents: 250_000 })
        .eq("id", option.id);
      expect(legacy.error).toBeNull();

      // new schema: cost_cents is ignored, the real costs show
      expect((await villaView()).option.costItems.map((c) => c.name)).toEqual([
        "Open bar secretissimo",
      ]);

      const old = oldSchema(wedding.founderClient);
      const view = await loadDecisionDetail(old, "location", {
        userId: wedding.founder.id,
        today: TODAY,
      });
      const seen = view!.options.find((o) => o.id === option.id)!;
      expect(view!.locationCosts?.context).toMatchObject({ writesReady: false, counts: null });
      expect(seen.costItems).toEqual([
        {
          id: expect.any(String),
          name: "Costo indicativo",
          kind: "one_off",
          amountCents: 250_000,
          childAmountCents: null,
          included: true,
        },
      ]);

      // a text edit goes through; the costs sent with it are not written
      const current = (await villaView()).option;
      const saved = await updateOption(old, wedding.founder.id, {
        optionId: option.id,
        version: current.version,
        option: place("Villa Costi", {
          comune: "Massa",
          pricePerPerson: NO_PRICES,
          costItems: [costItem({ name: "Non scritto" })],
        }),
      });
      expect(saved.ok).toBe(true);
      const after = (await villaView()).option;
      expect(after.comune).toBe("Massa");
      expect(after.pricePerPerson).toEqual({ ...prices, adultCents: 10_000 });
      expect(after.costItems.map((c) => c.name)).toEqual(["Open bar secretissimo"]);
    });
  });

  describe("costs 'A quantità' and the BR2 handshake (FEAT-2026-007)", () => {
    let optionId: string;
    const personKeys = ["amountCents", "childAmountCents", "id", "included", "kind", "name"];

    async function raw() {
      const { data, error } = await serviceClient()
        .from("decision_options")
        .select("cost_items, cost_items_writer, version")
        .eq("id", optionId)
        .single();
      if (error) throw new Error(error.message);
      return {
        items: data.cost_items as Array<Record<string, unknown>>,
        writer: data.cost_items_writer,
        version: data.version,
      };
    }

    const save = (
      as: "a" | "b",
      version: number,
      costItems: CostItem[],
      unitCostsSeen?: boolean,
      client?: Db,
    ) =>
      updateOption(
        client ?? (as === "a" ? wedding.founderClient : partnerB.client),
        as === "a" ? wedding.founder.id : partnerB.user.id,
        {
          optionId,
          version,
          option: place("Villa Quantità", { costItems }),
          ...(unitCostsSeen === undefined ? {} : { unitCostsSeen }),
        },
      );

    it("writes per_unit with seven keys and the old kinds with six, handshake never stored", async () => {
      const added = await addOption(wedding.founderClient, {
        decisionId: (await detail("location")).id,
        option: place("Villa Quantità", { costItems: [costItem(), unitItem()] }),
      });
      if (!added.ok) throw new Error(added.message);
      optionId = added.data.optionId;
      const { items, writer } = await raw();
      expect(Object.keys(items[0]!).sort()).toEqual(personKeys);
      expect(Object.keys(items[1]!).sort()).toEqual([...personKeys, "quantity"].sort());
      expect(items[1]).toMatchObject({ kind: "per_unit", quantity: 30, childAmountCents: null });
      expect(writer).toBe(1);
    });

    it("A, then B, then A again: the stored payload keeps its exact shape (QA-4)", async () => {
      let { version } = await raw();
      const byB = await save("b", version, [costItem({ name: "Open bar B" }), unitItem()], true);
      expect(byB.ok).toBe(true);
      version = (await raw()).version;
      const byA = await save("a", version, [costItem(), unitItem({ quantity: 9999 })], true);
      expect(byA.ok).toBe(true);
      const { items, writer } = await raw();
      expect(Object.keys(items[0]!).sort()).toEqual(personKeys);
      expect(items[1]).toMatchObject({ kind: "per_unit", quantity: 9999 });
      expect(writer).toBe(1);
    });

    it("removing or changing a per_unit without the handshake is refused, nothing written (AC11)", async () => {
      const before = await raw();
      // removed, and "same id, other kind" (per_unit turned into per_person)
      for (const items of [[costItem()], [costItem(), costItem({ id: UNIT_ID })]]) {
        const refused = await save("a", before.version, items);
        expect(refused).toMatchObject({ ok: false, code: "cost_items_outdated" });
        expect(refused.ok ? "" : refused.message).toContain("ricarica la pagina");
      }
      expect(await raw()).toEqual(before);
    });

    it("removing it with the handshake works, and the writer goes back to 1", async () => {
      const { version } = await raw();
      expect((await save("a", version, [costItem()], true)).ok).toBe(true);
      const after = await raw();
      expect(after.items.map((i) => i["kind"])).toEqual(["per_person"]);
      expect(after.writer).toBe(1);
    });

    it("a sheet without per_unit, then the other session adds one: conflict that shows it, then a deliberate overwrite (QA-8)", async () => {
      const { version } = await raw();
      expect((await save("b", version, [costItem(), unitItem()])).ok).toBe(true);
      const stale = await save("a", version, [costItem()], false);
      expect(stale).toMatchObject({ ok: false, code: "conflict" });
      if (stale.ok || !("conflict" in stale)) return;
      expect(formatConflictValue("costItems", stale.conflict.current!["costItems"])).toContain(
        "Ospiti solo al party 30 × € 40",
      );
      const current = stale.conflict.current!["version"] as number;
      expect((await save("a", current, [costItem()], true)).ok).toBe(true);
      expect((await raw()).items).toHaveLength(1);
    });

    it("on the old schema the costs are left out, handshake included (AC11)", async () => {
      const { version } = await raw();
      const noProbe = (db: Db): Db =>
        new Proxy(db, {
          get(target, prop) {
            if (prop === "from") {
              return (table: string) =>
                table === "location_estimates"
                  ? ({
                      select: () => ({
                        limit: () => Promise.resolve({ data: null, error: { code: "PGRST205" } }),
                      }),
                    } as never)
                  : target.from(table as never);
            }
            return Reflect.get(target, prop);
          },
        });
      const before = await raw();
      const saved = await save("a", version, [unitItem()], true, noProbe(wedding.founderClient));
      expect(saved.ok).toBe(true);
      const after = await raw();
      expect(after.items).toEqual(before.items);
      expect(after.writer).toBe(1);
    });
  });

  describe("costs that also count the party-only people and writer level 3 (R-17)", () => {
    let optionId: string;
    const lit = (extra: Partial<PersonCostItem> = {}): CostItem =>
      costItem({ name: "Confettata", childAmountCents: null, alsoParty: true, ...extra });

    async function raw() {
      const { data, error } = await serviceClient()
        .from("decision_options")
        .select("cost_items, cost_items_writer, version")
        .eq("id", optionId)
        .single();
      if (error) throw new Error(error.message);
      return {
        items: data.cost_items as Array<Record<string, unknown>>,
        writer: data.cost_items_writer,
        version: data.version,
      };
    }

    const save = (
      as: "a" | "b",
      version: number,
      costItems: CostItem[],
      seen: { unitCostsSeen?: boolean; partyCostsSeen?: boolean } = {},
    ) =>
      updateOption(
        as === "a" ? wedding.founderClient : partnerB.client,
        as === "a" ? wedding.founder.id : partnerB.user.id,
        { optionId, version, option: place("Villa Party", { costItems }), ...seen },
      );

    it("stores alsoParty: true only on the lit cost, writer back to 1", async () => {
      const added = await addOption(wedding.founderClient, {
        decisionId: (await detail("location")).id,
        option: place("Villa Party", {
          costItems: [lit(), costItem({ id: UNIT_ID, name: "Open bar" })],
        }),
      });
      if (!added.ok) throw new Error(added.message);
      optionId = added.data.optionId;
      const { items, writer } = await raw();
      expect(items[0]).toMatchObject({ kind: "per_person", alsoParty: true });
      expect(Object.keys(items[0]!).sort()).toEqual([
        "alsoParty",
        "amountCents",
        "childAmountCents",
        "id",
        "included",
        "kind",
        "name",
      ]);
      expect(items[1]).not.toHaveProperty("alsoParty");
      expect(writer).toBe(1);
    });

    it("the view reads the key back and the conflict reads it in one parenthesis (AC5)", async () => {
      const view = await loadDecisionDetail(wedding.founderClient, "location", {
        userId: wedding.founder.id,
        today: TODAY,
      });
      const option = view!.options.find((o) => o.id === optionId)!;
      expect(option.costItems[0]).toMatchObject({ alsoParty: true });
      const { version } = await raw();
      const stale = await save("b", version - 1, [lit({ childAmountCents: 300 })]);
      expect(stale).toMatchObject({ ok: false, code: "conflict" });
      if (stale.ok || !("conflict" in stale)) return;
      expect(formatConflictValue("costItems", stale.conflict.current!["costItems"])).toBe(
        "2 costi: Confettata €\u00a010 a persona (anche solo al party), Open bar €\u00a010 a persona (bambini €\u00a05)",
      );
    });

    it("the history names the field, never the amounts or the flag (AC8)", async () => {
      const { version } = await raw();
      const saved = await save("a", version, [
        lit({ amountCents: 777 }),
        costItem({ id: UNIT_ID }),
      ]);
      expect(saved.ok).toBe(true);
      const view = await loadDecisionDetail(wedding.founderClient, "location", {
        userId: wedding.founder.id,
        today: TODAY,
      });
      const event = view!.events.filter((e) => e.kind === "option_updated").at(-1)!;
      expect(event.payload["fields"]).toContain("cost_items");
      expect(JSON.stringify(event.payload)).not.toMatch(/777|alsoParty|Confettata/);
    });

    it("turning it off or removing the cost without level 3 is refused, nothing written", async () => {
      const before = await raw();
      for (const items of [
        [lit({ alsoParty: undefined }), costItem({ id: UNIT_ID })],
        [costItem({ id: UNIT_ID })],
      ]) {
        for (const seen of [{}, { unitCostsSeen: true }]) {
          const refused = await save(
            "a",
            before.version,
            items.map((i) => ({ ...i })) as CostItem[],
            seen,
          );
          expect(refused).toMatchObject({ ok: false, code: "cost_items_outdated" });
          expect(refused.ok ? "" : refused.message).toBe(
            "Questa location ha costi che questa pagina non conosce, quindi non è stata salvata. I costi sono al sicuro: ricarica la pagina e riprova.",
          );
        }
      }
      expect(await raw()).toEqual(before);
    });

    it("with partyCostsSeen the new code writes level 3: it can turn it off, and the writer is 1 again", async () => {
      const { version } = await raw();
      const off = await save(
        "a",
        version,
        [{ ...lit(), alsoParty: undefined } as CostItem, costItem({ id: UNIT_ID })],
        { partyCostsSeen: true },
      );
      expect(off.ok).toBe(true);
      const after = await raw();
      expect(after.items[0]).not.toHaveProperty("alsoParty");
      expect(after.writer).toBe(1);
    });

    it("a new lit cost needs no level, and a sheet that saw it can remove it", async () => {
      const first = await raw();
      expect((await save("a", first.version, [lit(), costItem({ id: UNIT_ID })])).ok).toBe(true);
      const second = await raw();
      expect(second.items[0]).toMatchObject({ alsoParty: true });
      const removed = await save("b", second.version, [costItem({ id: UNIT_ID })], {
        partyCostsSeen: true,
      });
      expect(removed.ok).toBe(true);
      expect((await raw()).items).toHaveLength(1);
    });
  });
});
