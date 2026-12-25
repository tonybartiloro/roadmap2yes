import { describe, expect, it } from "vitest";
import { diffFields } from "@/components/ConflictDialog";
import type { CostItem } from "@/domain/location-costs";
import { tasksFor } from "@/domain/timeline/test-helpers";
import type { Json, Tables } from "@/lib/supabase/database.types";
import {
  buildDetailView,
  buildListItems,
  comparisonRows,
  decisionState,
  defaultScenarioTitle,
  describeEvent,
  GENERIC_ERROR,
  earlierThanDesired,
  EMPTY_OPTION_FORM,
  formatEventTime,
  linkHost,
  manualSetBy,
  mapDbError,
  nameBook,
  optionCostItems,
  optionPartyPrices,
  optionPrices,
  optionToFormValues,
  parseLines,
  parseOptionForm,
  parseScenarioForm,
  type PartnerRow,
  type RawDecisionDetail,
} from "./model";
import { formatConflictValue, OPTION_FIELD_LABELS } from "./field-labels";
import type { EventView, LocationCostsView, OptionView } from "./types";

const ME = "user-tito";
const HER = "user-jolanda";
const partners: PartnerRow[] = [
  { user_id: ME, first_name: "Tito", last_name: null, label: "Sposo", slot: "a" },
  { user_id: HER, first_name: "Jolanda", last_name: null, label: null, slot: "b" },
];

const stamp = "2026-11-24T10:00:00Z";

function option(
  overrides: Partial<Tables<"decision_options">> & { id: string },
): Tables<"decision_options"> {
  return {
    comune: null,
    cons: [],
    cost_cents: null,
    cost_items: [],
    cost_items_writer: 1,
    created_at: stamp,
    created_by: null,
    decision_id: "d-date",
    deleted_at: null,
    deleted_by: null,
    link: null,
    notes: null,
    operator_price_cents: null,
    party_price_adult_cents: null,
    party_price_child_cents: null,
    party_price_infant_cents: null,
    price_adult_cents: null,
    price_child_cents: null,
    price_infant_cents: null,
    pros: [],
    status: "candidate",
    title: overrides.id,
    updated_at: stamp,
    updated_by: null,
    version: 1,
    wedding_id: "w",
    ...overrides,
  };
}

function scenario(
  optionId: string,
  dateFrom: string,
  extra: Partial<Tables<"date_scenarios">> = {},
): Tables<"date_scenarios"> {
  return {
    created_at: stamp,
    created_by: null,
    date_from: dateFrom,
    date_to: null,
    id: `sc-${optionId}`,
    kind: "fixed",
    location_option_id: null,
    option_id: optionId,
    updated_at: stamp,
    updated_by: null,
    version: 1,
    wedding_id: "w",
    ...extra,
  };
}

function decision(overrides: Partial<Tables<"decisions">> = {}): Tables<"decisions"> {
  return {
    chosen_at: null,
    chosen_by: null,
    chosen_option_id: null,
    created_at: stamp,
    created_by: null,
    id: "d-date",
    key: "date",
    question: "Quando vi sposate?",
    status: "open",
    type: "date",
    updated_at: stamp,
    updated_by: null,
    version: 3,
    wedding_id: "w",
    ...overrides,
  };
}

function event(
  id: number,
  kind: string,
  extra: Partial<Tables<"decision_events">> = {},
): Tables<"decision_events"> {
  return {
    actor_id: ME,
    at: `2026-11-24T10:0${id}:00Z`,
    decision_id: "d-date",
    id,
    kind,
    option_id: null,
    payload: {},
    reason: null,
    wedding_id: "w",
    ...extra,
  };
}

function raw(overrides: Partial<RawDecisionDetail> = {}): RawDecisionDetail {
  return {
    decision: decision(),
    options: [option({ id: "a" }), option({ id: "b" })],
    scenarios: [scenario("a", "2027-09-03"), scenario("b", "2028-05-14")],
    reactions: [],
    events: [],
    partners,
    manualReferenceId: null,
    locationOptions: [],
    tasks: [],
    meUserId: ME,
    today: "2026-11-24",
    ...overrides,
  };
}

describe("mapDbError", () => {
  it("maps the T8 business codes to Italian", () => {
    expect(mapDbError({ code: "P0001", message: "reason_required" }).code).toBe("reason_required");
    expect(mapDbError({ code: "P0001", message: "exact_date_required" }).message).toMatch(
      /giorno esatto/,
    );
    expect(mapDbError({ code: "P0001", message: "decision_taken" }).message).toMatch(/riaprila/);
  });
  it("names the partner in a version conflict", () => {
    expect(mapDbError({ code: "P0001", message: "version_conflict" }, "Jolanda").message).toMatch(
      /^Jolanda /,
    );
  });
  it("maps 42501 to forbidden and anything else to a generic message", () => {
    expect(mapDbError({ code: "42501", message: "forbidden" }).code).toBe("forbidden");
    expect(mapDbError({ code: "P0001", message: "something else" }).code).toBe("unknown");
    expect(mapDbError(null).code).toBe("unknown");
  });
  it("maps the cost errors: location only, deleted option, CHECK (AC2)", () => {
    expect(mapDbError({ code: "P0001", message: "costs_location_only" })).toEqual({
      code: "costs_location_only",
      message: "I costi si possono inserire solo per le location.",
    });
    expect(mapDbError({ code: "P0001", message: "option_deleted" }).message).toMatch(/eliminata/);
    const outdated = mapDbError({ code: "P0001", message: "cost_items_outdated" });
    expect(outdated.code).toBe("cost_items_outdated");
    // R-17: the text is neutral, it no longer names a kind of cost.
    expect(outdated.message).toBe(
      "Questa location ha costi che questa pagina non conosce, quindi non è stata salvata. I costi sono al sicuro: ricarica la pagina e riprova.",
    );
    expect(outdated.message).not.toMatch(/A quantità/);
    for (const name of [
      "decision_options_cost_items_ok",
      "decision_options_price_adult_cents_check",
    ]) {
      const check = mapDbError({
        code: "23514",
        message: `new row for relation "decision_options" violates check constraint "${name}"`,
      });
      expect(check.code).toBe("invalid_costs");
      expect(check.message).toMatch(/prezzi e i costi/);
    }
  });
  it("any other CHECK (a date, a length) stays generic (REV-11)", () => {
    const other = mapDbError({
      code: "23514",
      message: 'new row for relation "date_scenarios" violates check constraint "date_order"',
    });
    expect(other).toEqual({ code: "unknown", message: GENERIC_ERROR });
  });
});

describe("parseLines / parseOptionForm", () => {
  it("splits one entry per line and drops blanks", () => {
    expect(parseLines(" bello \n\n  comodo\r\n")).toEqual(["bello", "comodo"]);
  });

  it("requires a name and validates the link; there is no cost field any more (BR7)", () => {
    const result = parseOptionForm({ ...EMPTY_OPTION_FORM, link: "ftp://x" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.title).toBeDefined();
      expect(result.errors.link).toBeDefined();
    }
    expect(Object.keys(EMPTY_OPTION_FORM)).not.toContain("costText");
  });

  it("parses a complete location", () => {
    const result = parseOptionForm({
      title: " Mamma Rosa ",
      comune: "Lucca",
      link: "https://mammarosa.example.test/",
      notes: "",
      prosText: "Giardino\nParcheggio",
      consText: "Lontana",
    });
    expect(result).toEqual({
      ok: true,
      input: {
        title: "Mamma Rosa",
        comune: "Lucca",
        link: "https://mammarosa.example.test/",
        notes: null,
        pros: ["Giardino", "Parcheggio"],
        cons: ["Lontana"],
      },
    });
  });

  it("caps pros at 20 lines", () => {
    const prosText = Array.from({ length: 21 }, (_, i) => `p${i}`).join("\n");
    const result = parseOptionForm({ ...EMPTY_OPTION_FORM, title: "x", prosText });
    expect(result.ok).toBe(false);
  });

  it("the form values carry the text fields only", () => {
    const view = {
      pros: ["a"],
      cons: [],
      title: "t",
      comune: null,
      link: null,
      notes: null,
    } as unknown as OptionView;
    expect(optionToFormValues(view)).toEqual({
      title: "t",
      comune: "",
      link: "",
      notes: "",
      prosText: "a",
      consText: "",
    });
  });
});

const ITEM: CostItem = {
  id: "6f1c1f0e-8f5b-4c7e-9a52-0d4c8a1b2c3d",
  name: "Open bar",
  kind: "per_person",
  amountCents: 1000,
  childAmountCents: 500,
  included: true,
};

describe("costs of an option row (BR7, NFR compatibility)", () => {
  it("new schema: the stored items, tolerant of junk, and cost_cents is ignored", () => {
    const row = option({
      id: "l",
      cost_items: [ITEM, { nope: 1 }] as unknown as NonNullable<Json>,
      cost_cents: 99,
    });
    expect(optionCostItems(row, true)).toEqual([ITEM]);
    expect(optionCostItems(option({ id: "l", cost_cents: 99 }), true)).toEqual([]);
  });

  it("old schema: cost_cents is one virtual one-off 'Costo indicativo', same total", () => {
    const row = option({ id: "l", cost_cents: 250_000 });
    expect(optionCostItems(row, false)).toEqual([
      {
        id: expect.any(String),
        name: "Costo indicativo",
        kind: "one_off",
        amountCents: 250_000,
        childAmountCents: null,
        included: true,
      },
    ]);
    expect(optionCostItems(option({ id: "l", cost_cents: null }), false)).toEqual([]);
    // the column is missing altogether on the old schema
    const bare = { id: "l", cost_cents: undefined } as unknown as Tables<"decision_options">;
    expect(optionCostItems(bare, false)).toEqual([]);
    expect(optionPrices({})).toEqual({ adultCents: null, childCents: null, infantCents: null });
  });

  it("the location view carries prices, items and the estimate context; other decisions none", () => {
    const costs: LocationCostsView = {
      context: { setting: null, counts: null, band: null, writesReady: true },
      links: [],
      categories: [],
    };
    const priced = option({
      id: "l",
      price_adult_cents: 9500,
      price_infant_cents: 0,
      cost_items: [ITEM] as unknown as NonNullable<Json>,
    });
    const view = buildDetailView(
      raw({
        decision: decision({ key: "location", type: "location" }),
        options: [priced],
        scenarios: [],
        costs,
      }),
    );
    expect(view.options[0]).toMatchObject({
      pricePerPerson: { adultCents: 9500, childCents: null, infantCents: 0 },
      costItems: [ITEM],
    });
    expect(view.locationCosts).toEqual({ ...costs, estimateWriterName: null });
    expect(buildDetailView(raw()).locationCosts).toBeNull();
  });

  it("names who set the number of people last, from the partners (D3)", () => {
    const costs: LocationCostsView = {
      context: {
        setting: {
          source: "manual",
          manualAdults: 80,
          manualChildren: 0,
          manualInfants: 0,
          updatedBy: HER,
        },
        counts: null,
        band: null,
        writesReady: true,
      },
      links: [],
      categories: [],
    };
    const view = buildDetailView(
      raw({
        decision: decision({ key: "location", type: "location" }),
        options: [],
        scenarios: [],
        costs,
      }),
    );
    expect(view.locationCosts?.estimateWriterName).toBe("Jolanda");
  });

  it("conflict contract: the same prices and costs in two key orders show no difference", () => {
    const mine = {
      pricePerPerson: { adultCents: 1, childCents: null, infantCents: null },
      costItems: [ITEM],
    };
    const theirs = {
      pricePerPerson: optionPrices({ price_adult_cents: 1 }),
      costItems: optionCostItems(
        { cost_items: [ITEM] as unknown as NonNullable<Json>, cost_cents: null },
        true,
      ),
    };
    expect(diffFields(OPTION_FIELD_LABELS, mine, theirs)).toEqual([]);
    // Same content, other key order: `JSON.stringify` sees a difference. This pins the contract, so
    // T9 must build values through `optionPrices` / `validateCostItems`, never by hand.
    const { id, ...rest } = ITEM;
    const shuffled = { ...mine, costItems: [{ ...rest, id }] };
    expect(diffFields(OPTION_FIELD_LABELS, shuffled, mine).map((r) => r.field)).toEqual([
      "costItems",
    ]);
  });

  it("old schema: the view shows the legacy cost read-only and says writesReady = false", () => {
    const costs: LocationCostsView = {
      context: { setting: null, counts: null, band: null, writesReady: false },
      links: [],
      categories: [],
    };
    const view = buildDetailView(
      raw({
        decision: decision({ key: "location", type: "location" }),
        options: [option({ id: "l", cost_cents: 120_000 })],
        scenarios: [],
        costs,
      }),
    );
    expect(view.locationCosts?.context.writesReady).toBe(false);
    expect(view.options[0]?.costItems).toMatchObject([
      { name: "Costo indicativo", kind: "one_off", amountCents: 120_000, included: true },
    ]);
  });
});

describe("history and conflict labels (AC13, AC14)", () => {
  const updated = (fields: string[]): EventView => ({
    id: 1,
    kind: "option_updated",
    at: stamp,
    actorName: "Jolanda",
    optionId: "l",
    optionTitle: "Villa X",
    reason: null,
    payload: { fields },
  });

  it("new events show 'Prezzi a persona' and 'Altri costi'; old ones stay readable", () => {
    expect(describeEvent(updated(["per_person_prices", "cost_items"])).detail).toBe(
      "Cambiato: Prezzi a persona, Altri costi",
    );
    expect(describeEvent(updated(["per_person_prices", "cost_items"])).text).toBe(
      "Jolanda ha modificato «Villa X»",
    );
    expect(describeEvent(updated(["title", "cost_cents"])).detail).toBe(
      "Cambiato: nome, costo indicativo",
    );
  });

  it("the conflict table labels the two fields and renders readable summaries", () => {
    expect(OPTION_FIELD_LABELS["pricePerPerson"]).toBe("Prezzi a persona");
    expect(OPTION_FIELD_LABELS["costItems"]).toBe("Altri costi");
    expect(OPTION_FIELD_LABELS).not.toHaveProperty("costCents");
    expect(
      formatConflictValue("pricePerPerson", {
        adultCents: 9500,
        childCents: null,
        infantCents: null,
      }),
    ).toBe("Adulti €\u00a095 · Bambini come gli adulti · Neonati gratis");
    expect(formatConflictValue("costItems", [ITEM])).toBe(
      "1 costo: Open bar €\u00a010 a persona (bambini €\u00a05)",
    );
    expect(formatConflictValue("costItems", [])).toBe("Nessun costo");
    expect(
      formatConflictValue("pricePerPerson", {
        adultCents: null,
        childCents: null,
        infantCents: null,
      }),
    ).toBe("Nessun prezzo a persona");
  });

  it("the party price has its own label in the conflict table and in the history, no amounts (AC16)", () => {
    expect(OPTION_FIELD_LABELS["partyPricePerPerson"]).toBe("Prezzo party a persona");
    expect(describeEvent(updated(["party_prices"])).detail).toBe(
      "Cambiato: Prezzo party a persona",
    );
    expect(describeEvent(updated(["party_prices"])).text).toBe("Jolanda ha modificato «Villa X»");
    expect(
      formatConflictValue("partyPricePerPerson", {
        adultCents: 4000,
        childCents: null,
        infantCents: null,
      }),
    ).toBe("Adulti € 40 · Bambini come gli adulti · Neonati gratis");
    expect(
      formatConflictValue("partyPricePerPerson", {
        adultCents: null,
        childCents: null,
        infantCents: null,
      }),
    ).toBe("Nessun prezzo party");
  });

  it("the other partner's party price makes a conflict row only when the two differ", () => {
    const mine = { partyPricePerPerson: { adultCents: 4000, childCents: null, infantCents: null } };
    const theirs = {
      partyPricePerPerson: { adultCents: 5000, childCents: null, infantCents: null },
    };
    const rows = diffFields(OPTION_FIELD_LABELS, mine, theirs, formatConflictValue);
    expect(rows.map((r) => r.label)).toEqual(["Prezzo party a persona"]);
    expect(rows[0]!.theirs).toBe("Adulti € 50 · Bambini come gli adulti · Neonati gratis");
    expect(diffFields(OPTION_FIELD_LABELS, mine, mine, formatConflictValue)).toEqual([]);
  });

  it("the operator price has its own label in the conflict table and in the history, no amounts (AC14)", () => {
    expect(OPTION_FIELD_LABELS["operatorPriceCents"]).toBe("Prezzo operatori");
    expect(describeEvent(updated(["operator_price"])).detail).toBe("Cambiato: Prezzo operatori");
    expect(formatConflictValue("operatorPriceCents", 3500)).toBe("€ 35");
    expect(formatConflictValue("operatorPriceCents", 0)).toBe("€ 0");
    expect(formatConflictValue("operatorPriceCents", null)).toBe("—");
    const rows = diffFields(
      OPTION_FIELD_LABELS,
      { operatorPriceCents: 0 },
      { operatorPriceCents: null },
      formatConflictValue,
    );
    expect(rows.map((r) => [r.label, r.theirs])).toEqual([["Prezzo operatori", "—"]]);
  });
});

describe("party prices of an option row (AC15)", () => {
  it("reads the three columns; missing columns (old schema) are 'not filled in'", () => {
    expect(
      optionPartyPrices({
        party_price_adult_cents: 4000,
        party_price_child_cents: 0,
        party_price_infant_cents: null,
      }),
    ).toEqual({ adultCents: 4000, childCents: 0, infantCents: null });
    expect(optionPartyPrices({})).toEqual({
      adultCents: null,
      childCents: null,
      infantCents: null,
    });
  });
});

describe("parseScenarioForm", () => {
  it("asks for a date when fixed", () => {
    const result = parseScenarioForm({
      kind: "fixed",
      date: "",
      from: null,
      to: null,
      locationId: "",
    });
    expect(result).toEqual({ ok: false, errors: { date: "Scegli una data." } });
  });

  it("fixed date with a linked location", () => {
    const result = parseScenarioForm({
      kind: "fixed",
      date: "2028-05-14",
      from: null,
      to: null,
      locationId: "loc-1",
    });
    expect(result).toEqual({
      ok: true,
      input: { kind: "fixed", dateFrom: "2028-05-14", dateTo: null, locationOptionId: "loc-1" },
    });
  });

  it("a period runs from the first day of the first month to the last day of the last", () => {
    const result = parseScenarioForm({
      kind: "period",
      date: "",
      from: { year: 2028, month: 5 },
      to: { year: 2028, month: 6 },
      locationId: "",
    });
    expect(result).toEqual({
      ok: true,
      input: {
        kind: "period",
        dateFrom: "2028-05-01",
        dateTo: "2028-06-30",
        locationOptionId: null,
      },
    });
  });

  it("refuses an end before the start", () => {
    const result = parseScenarioForm({
      kind: "period",
      date: "",
      from: { year: 2028, month: 6 },
      to: { year: 2028, month: 5 },
      locationId: "",
    });
    expect(result.ok).toBe(false);
  });

  it("titles a blank label from the date or the period", () => {
    expect(
      defaultScenarioTitle({
        kind: "fixed",
        dateFrom: "2028-05-14",
        dateTo: null,
        locationOptionId: null,
      }),
    ).toBe("14 maggio 2028");
    expect(
      defaultScenarioTitle({
        kind: "period",
        dateFrom: "2028-05-01",
        dateTo: "2028-06-30",
        locationOptionId: null,
      }),
    ).toBe("mag–giu 2028");
  });

  it("warns (never blocks) for a date before 3 Sep 2027", () => {
    expect(earlierThanDesired("2027-09-02")).toBe(true);
    expect(earlierThanDesired("2027-09-03")).toBe(false);
    expect(earlierThanDesired("")).toBe(false);
  });
});

describe("decisionState", () => {
  it("is taken, open or review (reopened after being taken)", () => {
    expect(decisionState("taken", [])).toBe("taken");
    expect(decisionState("open", [])).toBe("open");
    expect(
      decisionState("open", [
        { id: 1, kind: "chosen" },
        { id: 2, kind: "reopened" },
      ]),
    ).toBe("review");
    expect(
      decisionState("open", [
        { id: 1, kind: "reopened" },
        { id: 2, kind: "chosen" },
      ]),
    ).toBe("open");
  });
});

describe("buildDetailView: reference (AC24, D28)", () => {
  it("defaults to the nearest open scenario, provisional", () => {
    const view = buildDetailView(raw());
    expect(view.reference).toMatchObject({
      optionId: "a",
      status: "provisional",
      source: "automatic",
    });
  });

  it("uses the manual reference and says who set it", () => {
    const view = buildDetailView(
      raw({
        manualReferenceId: "b",
        events: [
          event(1, "reference_set", {
            option_id: "b",
            actor_id: HER,
            payload: { reference_date: "2028-05-14" },
          }),
        ],
      }),
    );
    expect(view.reference).toMatchObject({ optionId: "b", source: "manual", setByName: "Jolanda" });
  });

  it("after a reopening the previous scenario stays the reference, provisional, with no 'scelto da'", () => {
    const view = buildDetailView(
      raw({
        manualReferenceId: "b",
        events: [
          event(1, "reference_set", { option_id: "b", actor_id: HER }),
          event(2, "chosen", { option_id: "b" }),
          event(3, "reopened", { option_id: "b", reason: "ripensiamo" }),
        ],
      }),
    );
    expect(view.reference).toMatchObject({ optionId: "b", status: "provisional", setByName: null });
    expect(view.state).toBe("review");
  });

  it("a taken decision makes the chosen scenario definitive", () => {
    const view = buildDetailView(
      raw({
        decision: decision({
          status: "taken",
          chosen_option_id: "b",
          chosen_by: HER,
          chosen_at: stamp,
        }),
        options: [option({ id: "a", status: "discarded" }), option({ id: "b", status: "chosen" })],
      }),
    );
    expect(view.reference).toMatchObject({ optionId: "b", status: "definitive", source: "chosen" });
    expect(view.chosenByName).toBe("Jolanda");
    expect(view.options.map((o) => o.id)).toEqual(["b", "a"]);
    expect(view.changedCounts).toEqual({});
  });

  it("counts the deadlines that change per candidate, relative to the current dates", () => {
    const tasks = tasksFor("civile", "2027-09-03");
    const view = buildDetailView(raw({ tasks }));
    expect(view.changedCounts["a"]).toBe(0);
    expect(view.changedCounts["b"]).toBeGreaterThan(0);
  });

  it("ignores deleted options and shows the linked location name on the scenario", () => {
    const view = buildDetailView(
      raw({
        options: [option({ id: "a" }), option({ id: "b", deleted_at: stamp })],
        scenarios: [
          scenario("a", "2027-09-03", { location_option_id: "loc" }),
          scenario("b", "2028-05-14"),
        ],
        locationOptions: [
          { id: "loc", title: "Mamma Rosa", status: "candidate", deleted_at: null },
          { id: "gone", title: "Vecchia", status: "candidate", deleted_at: stamp },
        ],
      }),
    );
    expect(view.options.map((o) => o.id)).toEqual(["a"]);
    expect(view.options[0]!.scenario?.locationName).toBe("Mamma Rosa");
    expect(view.locationChoices).toEqual([{ id: "loc", title: "Mamma Rosa" }]);
  });

  it("ignores a date option left without scenario by a failed creation", () => {
    const view = buildDetailView(
      raw({
        options: [option({ id: "a" }), option({ id: "orphan" })],
        scenarios: [scenario("a", "2027-09-03")],
      }),
    );
    expect(view.options.map((o) => o.id)).toEqual(["a"]);
  });

  it("shows both partners' reactions, flagging mine", () => {
    const view = buildDetailView(
      raw({
        reactions: [
          {
            id: "r1",
            option_id: "a",
            user_id: ME,
            reaction: "prefer",
            wedding_id: "w",
            version: 1,
            created_at: stamp,
            created_by: ME,
            updated_at: stamp,
            updated_by: ME,
          },
          {
            id: "r2",
            option_id: "a",
            user_id: HER,
            reaction: "doubt",
            wedding_id: "w",
            version: 1,
            created_at: stamp,
            created_by: HER,
            updated_at: stamp,
            updated_by: HER,
          },
        ],
      }),
    );
    expect(view.options[0]!.reactions).toEqual([
      { userId: ME, name: "Tito", reaction: "prefer", mine: true },
      { userId: HER, name: "Jolanda", reaction: "doubt", mine: false },
    ]);
    expect(view.partnerName).toBe("Jolanda");
  });

  it("a location decision has no reference", () => {
    const view = buildDetailView(
      raw({ decision: decision({ type: "location", key: "location" }), scenarios: [] }),
    );
    expect(view.reference).toBeNull();
    expect(view.changedCounts).toEqual({});
  });
});

describe("history text (AC21, design §3.8)", () => {
  const ev = (kind: EventView["kind"], extra: Partial<EventView> = {}): EventView => ({
    id: 1,
    kind,
    at: stamp,
    actorName: "Tito",
    optionId: "a",
    optionTitle: "Mamma Rosa",
    reason: null,
    payload: {},
    ...extra,
  });

  it("reference events", () => {
    expect(
      describeEvent(
        ev("reference_set", { payload: { reference_date: "2028-05-14", kind: "fixed" } }),
      ).text,
    ).toBe("Tito ha impostato il 14 mag 2028 come riferimento provvisorio");
    expect(describeEvent(ev("reference_auto")).text).toBe(
      "Tito è tornato al riferimento automatico",
    );
  });

  it("a period reference says it is computed from the first day", () => {
    const text = describeEvent(
      ev("reference_set", { payload: { reference_date: "2028-05-01", kind: "period" } }),
    );
    expect(text.detail).toBe("Scadenze calcolate dal 1 mag");
  });

  it("a choice among periods keeps the period in the history (D33)", () => {
    const text = describeEvent(
      ev("chosen", {
        payload: {
          exact_date: "2028-05-20",
          period: { kind: "period", date_from: "2028-05-01", date_to: "2028-06-30" },
        },
      }),
    );
    expect(text.text).toBe("Tito ha scelto «Mamma Rosa»");
    expect(text.detail).toBe("Giorno scelto: 20 mag 2028, dentro il periodo mag–giu 2028");
  });

  it("reopening carries the reason; a note carries its text", () => {
    expect(describeEvent(ev("reopened", { reason: "Il padrone ha cambiato idea" })).quote).toBe(
      "Il padrone ha cambiato idea",
    );
    expect(
      describeEvent(ev("note", { optionId: null, optionTitle: null, reason: "Chiamare lunedì" })),
    ).toMatchObject({
      text: "Tito ha scritto una nota",
      quote: "Chiamare lunedì",
    });
  });

  it("an edit lists the changed fields in words", () => {
    expect(
      describeEvent(ev("option_updated", { payload: { fields: ["title", "cost_cents"] } })).detail,
    ).toBe("Cambiato: nome, costo indicativo");
  });

  it("manualSetBy only counts while nothing else touched the reference", () => {
    const set = ev("reference_set", { id: 1, actorName: "Jolanda" });
    expect(manualSetBy([set], "a")).toBe("Jolanda");
    expect(manualSetBy([set, ev("reopened", { id: 2 })], "a")).toBeNull();
    expect(manualSetBy([set], "other")).toBeNull();
  });

  it("formats the time in Europe/Rome", () => {
    expect(formatEventTime("2026-11-24T13:30:00Z")).toMatch(/24 nov 2026,? 14:30/);
  });
});

describe("buildListItems", () => {
  it("lists date first, then location, with state and chosen text", () => {
    const items = buildListItems({
      decisions: [
        decision({
          id: "d-loc",
          key: "location",
          type: "location",
          question: "Dove?",
          created_at: "2026-11-24T09:00:00Z",
        }),
        decision({ status: "taken", chosen_option_id: "b" }),
      ],
      options: [
        { id: "a", decision_id: "d-date", title: "A", deleted_at: null },
        { id: "b", decision_id: "d-date", title: "B", deleted_at: null },
        { id: "l1", decision_id: "d-loc", title: "L1", deleted_at: null },
        { id: "l2", decision_id: "d-loc", title: "L2", deleted_at: stamp },
      ],
      scenarios: [
        { option_id: "a", kind: "fixed", date_from: "2027-09-03", date_to: null },
        { option_id: "b", kind: "fixed", date_from: "2028-05-14", date_to: null },
      ],
      events: [],
    });
    expect(items.map((i) => i.key)).toEqual(["date", "location"]);
    expect(items[0]).toMatchObject({ state: "taken", chosenText: "14 mag 2028", optionCount: 2 });
    expect(items[1]).toMatchObject({ state: "open", chosenText: null, optionCount: 1 });
    // without names and today (the cards of "Altro") there is nothing more
    expect(items[1]).not.toHaveProperty("date");
    expect(items[0]).not.toHaveProperty("chosenByName");
  });

  it("adds who chose and when, the town, and the reference date of an open date", () => {
    const items = buildListItems({
      decisions: [
        decision(),
        decision({
          id: "d-loc",
          key: "location",
          type: "location",
          status: "taken",
          chosen_option_id: "l1",
          chosen_by: "u2",
          chosen_at: "2026-12-02T10:00:00Z",
        }),
      ],
      options: [
        { id: "a", decision_id: "d-date", title: "A", deleted_at: null },
        { id: "b", decision_id: "d-date", title: "B", deleted_at: null },
        { id: "l1", decision_id: "d-loc", title: "L1", deleted_at: null, comune: "Fiesole" },
      ],
      scenarios: [
        { option_id: "a", kind: "fixed", date_from: "2027-09-03", date_to: null },
        { option_id: "b", kind: "fixed", date_from: "2028-05-14", date_to: null },
      ],
      events: [],
      partners: [{ user_id: "u2", first_name: "Jolanda", last_name: null, label: null, slot: "B" }],
      meUserId: "u1",
      manualReferenceId: "b",
      today: "2026-12-23",
    });
    expect(items[0]!.date).toEqual({ kind: "fixed", dateFrom: "2028-05-14", dateTo: null });
    expect(items[1]).toMatchObject({
      comune: "Fiesole",
      chosenByName: "Jolanda",
      chosenAt: "2026-12-02T10:00:00Z",
    });
  });
});

describe("comparisonRows (AC17)", () => {
  const base: OptionView = {
    id: "a",
    title: "A",
    comune: "Lucca",
    link: "https://a.example.test/x",
    notes: null,
    pros: ["Giardino"],
    cons: [],
    pricePerPerson: { adultCents: 9500, childCents: null, infantCents: null },
    costItems: [],
    status: "candidate",
    version: 1,
    scenario: null,
    reactions: [],
  };

  it("gives the same rows for both, with pros and cons as lists and 'empty' where missing", () => {
    const rows = comparisonRows(
      base,
      {
        ...base,
        id: "b",
        title: "B",
        comune: null,
        pros: [],
        cons: ["Caro"],
        pricePerPerson: { adultCents: null, childCents: null, infantCents: null },
      },
      "location",
      null,
      true,
    );
    expect(rows.map((r) => r.label)).toEqual([
      "Comune",
      "Prezzo adulti",
      "Prezzo bambini",
      "Prezzo neonati",
      "Prezzo party",
      "Altri costi",
      "Link",
      "Pro",
      "Contro",
      "Note",
      "Reazioni",
    ]);
    expect(rows[0]!.cells).toEqual([{ kind: "text", text: "Lucca" }, { kind: "empty" }]);
    const text = (t: string) => ({ kind: "text", text: t });
    // A has an adult price only: the empty ones read as the rule; B has no price at all
    expect(rows[1]!.cells).toEqual([text("€ 95"), { kind: "empty" }]);
    expect(rows[2]!.cells[0]).toEqual(text("Come gli adulti"));
    expect(rows[3]!.cells[0]).toEqual(text("Gratis"));
    expect(rows[2]!.cells[1]).toEqual({ kind: "empty" });
    expect(rows[4]!.cells).toEqual([{ kind: "empty" }, { kind: "empty" }]);
    expect(rows[5]!.cells).toEqual([{ kind: "empty" }, { kind: "empty" }]);
    // "Altri costi": one line per cost (DES-F7)
    const withCosts = comparisonRows(
      {
        ...base,
        costItems: [
          ITEM,
          {
            ...ITEM,
            id: "x",
            name: "Sala",
            kind: "one_off",
            childAmountCents: null,
            included: false,
          },
          {
            id: "u",
            name: "Ospiti solo al party",
            kind: "per_unit",
            amountCents: 4000,
            childAmountCents: null,
            included: true,
            quantity: 30,
          },
        ],
      },
      base,
      "location",
      null,
      true,
    );
    expect(withCosts[5]!.cells[0]).toEqual({
      kind: "list",
      tone: "plain",
      items: [
        "Open bar € 10 a persona (bambini € 5)",
        "Sala € 10 una volta sola (solo se lo vuoi)",
        "Ospiti solo al party · 30 × € 40",
      ],
    });
    expect(rows[7]!.cells).toEqual([
      { kind: "list", tone: "pro", items: ["Giardino"] },
      { kind: "empty" },
    ]);
    expect(rows[8]!.cells[1]).toEqual({ kind: "list", tone: "con", items: ["Caro"] });
  });

  it("has a 'Prezzo party' row: the rule for the empty ones, '—' when missing, hidden below partyReady (AC15)", () => {
    const priced: OptionView = {
      ...base,
      partyPricePerPerson: { adultCents: 4000, childCents: null, infantCents: null },
    };
    const rows = comparisonRows(priced, base, "location", null, true);
    const party = rows.find((r) => r.label === "Prezzo party")!;
    expect(party.cells).toEqual([
      { kind: "text", text: "Adulti € 40 · Bambini come gli adulti · Neonati gratis" },
      { kind: "empty" },
    ]);
    const old = comparisonRows(priced, base, "location", null);
    expect(old.some((r) => r.label === "Prezzo party")).toBe(false);
    const dates = comparisonRows(base, base, "date", null);
    expect(dates.some((r) => r.label === "Prezzo party")).toBe(false);
  });

  it("has a 'Prezzo operatori' row: 0 reads 'Gratis' (not '—'), '—' when empty, hidden below operatorsReady (AC8, AC15)", () => {
    const priced: OptionView = { ...base, operatorPriceCents: 3500 };
    const free: OptionView = { ...base, operatorPriceCents: 0 };
    const rows = comparisonRows(priced, base, "location", null, false, true);
    expect(rows.find((r) => r.label === "Prezzo operatori")!.cells).toEqual([
      { kind: "text", text: "€ 35" },
      { kind: "empty" },
    ]);
    const zero = comparisonRows(free, base, "location", null, false, true);
    expect(zero.find((r) => r.label === "Prezzo operatori")!.cells[0]).toEqual({
      kind: "text",
      text: "Gratis",
    });
    expect(comparisonRows(priced, base, "location", null, true).map((r) => r.label)).not.toContain(
      "Prezzo operatori",
    );
    expect(comparisonRows(base, base, "date", null, false, true).map((r) => r.label)).not.toContain(
      "Prezzo operatori",
    );
  });

  it("shows the linked location in the date rows (AC60)", () => {
    const dateOption = (id: string, location: string | null): OptionView => ({
      ...base,
      id,
      scenario: {
        id: `sc-${id}`,
        kind: "fixed",
        dateFrom: "2028-05-14",
        dateTo: null,
        locationOptionId: location ? "loc" : null,
        locationName: location,
        version: 1,
      },
    });
    const rows = comparisonRows(dateOption("a", "Mamma Rosa"), dateOption("b", null), "date", null);
    const location = rows.find((r) => r.label === "Location collegata")!;
    expect(location.cells).toEqual([{ kind: "text", text: "Mamma Rosa" }, { kind: "empty" }]);
  });

  it("only http(s) links are links", () => {
    expect(linkHost("https://a.example.test/x")).toBe("a.example.test");
    expect(linkHost("javascript:alert(1)")).toBeNull();
    expect(linkHost("nota url")).toBeNull();
  });
});

describe("nameBook", () => {
  it("falls back to the label then to 'il tuo partner'", () => {
    const book = nameBook(
      [
        { user_id: ME, first_name: null, last_name: null, label: "Sposo", slot: "a" },
        { user_id: null, first_name: null, last_name: null, label: null, slot: "b" },
      ],
      ME,
    );
    expect(book.me).toBe("Sposo");
    expect(book.partner).toBe("il tuo partner");
    expect(book.nameOf(null)).toBe("Il sistema");
  });
});
