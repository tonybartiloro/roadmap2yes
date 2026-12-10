/**
 * BR6 golden data (FEAT-2026-012, T18): frozen from main on 2026-12-10, from the code of
 * FEAT-2026-006/007/009 before any party change. Every value is a literal, written by hand and
 * checked against the code; none is computed by calling it.
 *
 * MUST NOT be edited by T11 (or by anyone, to make a test pass). The inputs are in today's shapes
 * (People, PerPersonPrices, EstimateSetting, EstimateCounts). When T11 changes the signatures
 * (Headcount, PartyPrices), only the call adapter in `estimate.golden.test.ts` adapts: the data
 * stays, and with party 0 every output must remain identical.
 */

export interface GoldenPart {
  who: "adults" | "children" | "infants" | "units";
  count: number;
  unitCents: number;
}

export interface GoldenLine {
  id: string;
  name: string | null;
  kind: "price" | "per_person" | "one_off" | "per_unit";
  parts: GoldenPart[];
  cents: bigint;
  optional: boolean;
}

export interface GoldenItem {
  id: string;
  name: string;
  kind: "per_person" | "one_off" | "per_unit";
  amountCents: number;
  childAmountCents: number | null;
  included: boolean;
  quantity?: number;
}

export interface EstimateCase {
  name: string;
  prices: { adultCents: number | null; childCents: number | null; infantCents: number | null };
  items: GoldenItem[];
  people: { adults: number; children: number; infants: number } | null;
  expected: {
    state: "empty" | "incomplete" | "complete" | "no_people" | "unavailable";
    total: bigint;
    withExtras: bigint | null;
    lines: GoldenLine[];
    excluded: GoldenLine[];
  };
}

const priceLine = (
  id: string,
  who: GoldenPart["who"],
  count: number,
  unitCents: number,
  cents: bigint,
): GoldenLine => ({
  id,
  name: null,
  kind: "price",
  parts: [{ who, count, unitCents }],
  cents,
  optional: false,
});

const NO_PRICES = { adultCents: null, childCents: null, infantCents: null };

export const ESTIMATE_CASES: EstimateCase[] = [
  {
    name: "empty: no prices and no costs",
    prices: NO_PRICES,
    items: [],
    people: { adults: 10, children: 0, infants: 0 },
    expected: { state: "empty", total: 0n, withExtras: null, lines: [], excluded: [] },
  },
  {
    name: "empty wins over unreadable numbers",
    prices: NO_PRICES,
    items: [],
    people: null,
    expected: { state: "empty", total: 0n, withExtras: null, lines: [], excluded: [] },
  },
  {
    name: "unavailable: numbers not readable",
    prices: { adultCents: 5000, childCents: null, infantCents: null },
    items: [],
    people: null,
    expected: { state: "unavailable", total: 0n, withExtras: null, lines: [], excluded: [] },
  },
  {
    name: "complete: three prices, three headcounts",
    prices: { adultCents: 8000, childCents: 4000, infantCents: 1000 },
    items: [],
    people: { adults: 100, children: 10, infants: 5 },
    expected: {
      state: "complete",
      total: 845000n,
      withExtras: null,
      lines: [
        priceLine("price-adults", "adults", 100, 8000, 800000n),
        priceLine("price-children", "children", 10, 4000, 40000n),
        priceLine("price-infants", "infants", 5, 1000, 5000n),
      ],
      excluded: [],
    },
  },
  {
    name: "child price empty = adult price, infant price empty = free (no row)",
    prices: { adultCents: 8000, childCents: null, infantCents: null },
    items: [],
    people: { adults: 50, children: 5, infants: 3 },
    expected: {
      state: "complete",
      total: 440000n,
      withExtras: null,
      lines: [
        priceLine("price-adults", "adults", 50, 8000, 400000n),
        priceLine("price-children", "children", 5, 8000, 40000n),
      ],
      excluded: [],
    },
  },
  {
    name: "infant price 0 is a price: row with 0 cents",
    prices: { adultCents: 8000, childCents: null, infantCents: 0 },
    items: [],
    people: { adults: 2, children: 1, infants: 4 },
    expected: {
      state: "complete",
      total: 24000n,
      withExtras: null,
      lines: [
        priceLine("price-adults", "adults", 2, 8000, 16000n),
        priceLine("price-children", "children", 1, 8000, 8000n),
        priceLine("price-infants", "infants", 4, 0, 0n),
      ],
      excluded: [],
    },
  },
  {
    name: "adult price 0 is a price (complete), children follow it",
    prices: { adultCents: 0, childCents: null, infantCents: null },
    items: [],
    people: { adults: 10, children: 2, infants: 0 },
    expected: {
      state: "complete",
      total: 0n,
      withExtras: null,
      lines: [
        priceLine("price-adults", "adults", 10, 0, 0n),
        priceLine("price-children", "children", 2, 0, 0n),
      ],
      excluded: [],
    },
  },
  {
    name: "incomplete: no adult price, child and infant prices still counted",
    prices: { adultCents: null, childCents: 4000, infantCents: 500 },
    items: [],
    people: { adults: 10, children: 2, infants: 1 },
    expected: {
      state: "incomplete",
      total: 8500n,
      withExtras: null,
      lines: [
        priceLine("price-children", "children", 2, 4000, 8000n),
        priceLine("price-infants", "infants", 1, 500, 500n),
      ],
      excluded: [],
    },
  },
  {
    name: "incomplete: only a one-off cost, no prices",
    prices: NO_PRICES,
    items: [
      {
        id: "i1",
        name: "Affitto sala",
        kind: "one_off",
        amountCents: 10000,
        childAmountCents: null,
        included: true,
      },
    ],
    people: { adults: 10, children: 0, infants: 0 },
    expected: {
      state: "incomplete",
      total: 10000n,
      withExtras: null,
      lines: [
        {
          id: "i1",
          name: "Affitto sala",
          kind: "one_off",
          parts: [],
          cents: 10000n,
          optional: false,
        },
      ],
      excluded: [],
    },
  },
  {
    name: "no_people: nobody counted, one-off and per-person costs",
    prices: { adultCents: 8000, childCents: null, infantCents: null },
    items: [
      {
        id: "i1",
        name: "Noleggio",
        kind: "one_off",
        amountCents: 200000,
        childAmountCents: null,
        included: true,
      },
      {
        id: "i2",
        name: "Musica",
        kind: "per_person",
        amountCents: 1000,
        childAmountCents: null,
        included: true,
      },
    ],
    people: { adults: 0, children: 0, infants: 0 },
    expected: {
      state: "no_people",
      total: 200000n,
      withExtras: null,
      lines: [
        {
          id: "i1",
          name: "Noleggio",
          kind: "one_off",
          parts: [],
          cents: 200000n,
          optional: false,
        },
        { id: "i2", name: "Musica", kind: "per_person", parts: [], cents: 0n, optional: false },
      ],
      excluded: [],
    },
  },
  {
    name: "infants only: per-person costs never count infants, state complete",
    prices: { adultCents: 1000, childCents: null, infantCents: null },
    items: [
      {
        id: "i1",
        name: "Menu",
        kind: "per_person",
        amountCents: 500,
        childAmountCents: null,
        included: true,
      },
    ],
    people: { adults: 0, children: 0, infants: 3 },
    expected: {
      state: "complete",
      total: 0n,
      withExtras: null,
      lines: [{ id: "i1", name: "Menu", kind: "per_person", parts: [], cents: 0n, optional: false }],
      excluded: [],
    },
  },
  {
    name: "all item kinds, included and excluded, child price rules",
    prices: { adultCents: 5000, childCents: null, infantCents: null },
    items: [
      {
        id: "a",
        name: "Musica",
        kind: "per_person",
        amountCents: 1000,
        childAmountCents: null,
        included: true,
      },
      {
        id: "b",
        name: "Torta",
        kind: "per_person",
        amountCents: 500,
        childAmountCents: 200,
        included: true,
      },
      {
        id: "c",
        name: "Noleggio",
        kind: "one_off",
        amountCents: 150000,
        childAmountCents: null,
        included: true,
      },
      {
        id: "d",
        name: "Tavoli",
        kind: "per_unit",
        amountCents: 2500,
        childAmountCents: null,
        included: true,
        quantity: 3,
      },
      {
        id: "e",
        name: "Fuochi",
        kind: "per_person",
        amountCents: 300,
        childAmountCents: null,
        included: false,
      },
      {
        id: "f",
        name: "Drone",
        kind: "one_off",
        amountCents: 90000,
        childAmountCents: null,
        included: false,
      },
      {
        id: "g",
        name: "Navetta",
        kind: "per_unit",
        amountCents: 12000,
        childAmountCents: null,
        included: false,
        quantity: 2,
      },
    ],
    people: { adults: 20, children: 4, infants: 2 },
    expected: {
      state: "complete",
      total: 312300n,
      withExtras: 433500n,
      lines: [
        priceLine("price-adults", "adults", 20, 5000, 100000n),
        priceLine("price-children", "children", 4, 5000, 20000n),
        {
          id: "a",
          name: "Musica",
          kind: "per_person",
          parts: [
            { who: "adults", count: 20, unitCents: 1000 },
            { who: "children", count: 4, unitCents: 1000 },
          ],
          cents: 24000n,
          optional: false,
        },
        {
          id: "b",
          name: "Torta",
          kind: "per_person",
          parts: [
            { who: "adults", count: 20, unitCents: 500 },
            { who: "children", count: 4, unitCents: 200 },
          ],
          cents: 10800n,
          optional: false,
        },
        { id: "c", name: "Noleggio", kind: "one_off", parts: [], cents: 150000n, optional: false },
        {
          id: "d",
          name: "Tavoli",
          kind: "per_unit",
          parts: [{ who: "units", count: 3, unitCents: 2500 }],
          cents: 7500n,
          optional: false,
        },
      ],
      excluded: [
        {
          id: "e",
          name: "Fuochi",
          kind: "per_person",
          parts: [
            { who: "adults", count: 20, unitCents: 300 },
            { who: "children", count: 4, unitCents: 300 },
          ],
          cents: 7200n,
          optional: true,
        },
        { id: "f", name: "Drone", kind: "one_off", parts: [], cents: 90000n, optional: true },
        {
          id: "g",
          name: "Navetta",
          kind: "per_unit",
          parts: [{ who: "units", count: 2, unitCents: 12000 }],
          cents: 24000n,
          optional: true,
        },
      ],
    },
  },
  {
    name: "only excluded extras: withExtras is set even with total 0",
    prices: NO_PRICES,
    items: [
      {
        id: "x",
        name: "Gazebo",
        kind: "per_unit",
        amountCents: 100,
        childAmountCents: null,
        included: false,
        quantity: 0,
      },
    ],
    people: { adults: 5, children: 0, infants: 0 },
    expected: {
      state: "incomplete",
      total: 0n,
      withExtras: 0n,
      lines: [],
      excluded: [
        {
          id: "x",
          name: "Gazebo",
          kind: "per_unit",
          parts: [{ who: "units", count: 0, unitCents: 100 }],
          cents: 0n,
          optional: true,
        },
      ],
    },
  },
  {
    name: "large figures stay exact in bigint",
    prices: { adultCents: 99999999, childCents: null, infantCents: 99999999 },
    items: [],
    people: { adults: 9999, children: 9999, infants: 9999 },
    expected: {
      state: "complete",
      total: 2999699970003n,
      withExtras: null,
      lines: [
        priceLine("price-adults", "adults", 9999, 99999999, 999899990001n),
        priceLine("price-children", "children", 9999, 99999999, 999899990001n),
        priceLine("price-infants", "infants", 9999, 99999999, 999899990001n),
      ],
      excluded: [],
    },
  },
];

export interface GoldenSetting {
  source: "guest_list" | "rsvp_yes" | "manual";
  manualAdults: number | null;
  manualChildren: number | null;
  manualInfants: number | null;
  updatedBy: string | null;
}

export interface GoldenCounts {
  guestList: { adult: number; child: number; infant: number };
  yes: { adult: number; child: number; infant: number };
  spouses?: number;
}

export type GoldenBand = "up_to_50" | "50_80" | "80_120" | "over_120" | "unknown" | null | undefined;

export interface PeopleCase {
  name: string;
  setting: GoldenSetting | null;
  counts: GoldenCounts | null;
  band: GoldenBand;
  expected: {
    people: { adults: number; children: number; infants: number } | null;
    source: "guest_list" | "rsvp_yes" | "manual";
    isDefault: boolean;
    writerId: string | null;
    needsReview: boolean;
  };
}

const COUNTS: GoldenCounts = {
  guestList: { adult: 90, child: 8, infant: 3 },
  yes: { adult: 60, child: 5, infant: 1 },
};
const manual = (a: number | null, c: number | null, i: number | null): GoldenSetting => ({
  source: "manual",
  manualAdults: a,
  manualChildren: c,
  manualInfants: i,
  updatedBy: "u-ada",
});
const NO_COUNTS_SETTING = (source: "guest_list" | "rsvp_yes"): GoldenSetting => ({
  source,
  manualAdults: 7,
  manualChildren: 7,
  manualInfants: 7,
  updatedBy: "u-bruno",
});

export const PEOPLE_CASES: PeopleCase[] = [
  {
    name: "setting manual: its own numbers whatever the counts",
    setting: manual(120, 10, 2),
    counts: COUNTS,
    band: "50_80",
    expected: {
      people: { adults: 120, children: 10, infants: 2 },
      source: "manual",
      isDefault: false,
      writerId: "u-ada",
      needsReview: false,
    },
  },
  {
    name: "setting manual with all numbers empty = 0",
    setting: manual(null, null, null),
    counts: null,
    band: null,
    expected: {
      people: { adults: 0, children: 0, infants: 0 },
      source: "manual",
      isDefault: false,
      writerId: "u-ada",
      needsReview: false,
    },
  },
  {
    name: "setting manual with only adults, counts unreadable",
    setting: manual(80, null, null),
    counts: null,
    band: "over_120",
    expected: {
      people: { adults: 80, children: 0, infants: 0 },
      source: "manual",
      isDefault: false,
      writerId: "u-ada",
      needsReview: false,
    },
  },
  {
    name: "setting guest_list: guest list counts (manual numbers ignored)",
    setting: NO_COUNTS_SETTING("guest_list"),
    counts: COUNTS,
    band: null,
    expected: {
      people: { adults: 90, children: 8, infants: 3 },
      source: "guest_list",
      isDefault: false,
      writerId: "u-bruno",
      needsReview: false,
    },
  },
  {
    name: "setting rsvp_yes: yes counts",
    setting: NO_COUNTS_SETTING("rsvp_yes"),
    counts: COUNTS,
    band: null,
    expected: {
      people: { adults: 60, children: 5, infants: 1 },
      source: "rsvp_yes",
      isDefault: false,
      writerId: "u-bruno",
      needsReview: false,
    },
  },
  {
    name: "setting guest_list, counts unreadable: people null",
    setting: NO_COUNTS_SETTING("guest_list"),
    counts: null,
    band: "50_80",
    expected: {
      people: null,
      source: "guest_list",
      isDefault: false,
      writerId: "u-bruno",
      needsReview: false,
    },
  },
  {
    name: "setting rsvp_yes, counts unreadable: people null",
    setting: NO_COUNTS_SETTING("rsvp_yes"),
    counts: null,
    band: null,
    expected: {
      people: null,
      source: "rsvp_yes",
      isDefault: false,
      writerId: "u-bruno",
      needsReview: false,
    },
  },
  {
    name: "default, counts unreadable: people null, guest_list",
    setting: null,
    counts: null,
    band: "up_to_50",
    expected: {
      people: null,
      source: "guest_list",
      isDefault: true,
      writerId: null,
      needsReview: false,
    },
  },
  {
    name: "default with a real guest list: the list",
    setting: null,
    counts: {
      guestList: { adult: 70, child: 5, infant: 2 },
      yes: { adult: 10, child: 0, infant: 0 },
      spouses: 2,
    },
    band: "up_to_50",
    expected: {
      people: { adults: 70, children: 5, infants: 2 },
      source: "guest_list",
      isDefault: true,
      writerId: null,
      needsReview: false,
    },
  },
  {
    name: "default, list with only the spouses: band prefill 50_80 = 80 adults, manual",
    setting: null,
    counts: {
      guestList: { adult: 2, child: 0, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
      spouses: 2,
    },
    band: "50_80",
    expected: {
      people: { adults: 80, children: 0, infants: 0 },
      source: "manual",
      isDefault: true,
      writerId: null,
      needsReview: false,
    },
  },
  {
    name: "default, only spouses, band over_120: 120 and needs review",
    setting: null,
    counts: {
      guestList: { adult: 2, child: 0, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
      spouses: 2,
    },
    band: "over_120",
    expected: {
      people: { adults: 120, children: 0, infants: 0 },
      source: "manual",
      isDefault: true,
      writerId: null,
      needsReview: true,
    },
  },
  {
    name: "default, empty list, band up_to_50 = 50",
    setting: null,
    counts: {
      guestList: { adult: 0, child: 0, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
    },
    band: "up_to_50",
    expected: {
      people: { adults: 50, children: 0, infants: 0 },
      source: "manual",
      isDefault: true,
      writerId: null,
      needsReview: false,
    },
  },
  {
    name: "default, empty list, band 80_120 = 120 without review",
    setting: null,
    counts: {
      guestList: { adult: 0, child: 0, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
    },
    band: "80_120",
    expected: {
      people: { adults: 120, children: 0, infants: 0 },
      source: "manual",
      isDefault: true,
      writerId: null,
      needsReview: false,
    },
  },
  {
    name: "default, empty list, band unknown = 0 people",
    setting: null,
    counts: {
      guestList: { adult: 0, child: 0, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
    },
    band: "unknown",
    expected: {
      people: { adults: 0, children: 0, infants: 0 },
      source: "manual",
      isDefault: true,
      writerId: null,
      needsReview: false,
    },
  },
  {
    name: "default, empty list, band null = 0 people",
    setting: null,
    counts: {
      guestList: { adult: 0, child: 0, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
    },
    band: null,
    expected: {
      people: { adults: 0, children: 0, infants: 0 },
      source: "manual",
      isDefault: true,
      writerId: null,
      needsReview: false,
    },
  },
  {
    name: "default, empty list, band undefined = 0 people",
    setting: null,
    counts: {
      guestList: { adult: 0, child: 0, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
    },
    band: undefined,
    expected: {
      people: { adults: 0, children: 0, infants: 0 },
      source: "manual",
      isDefault: true,
      writerId: null,
      needsReview: false,
    },
  },
  {
    name: "default, spouses plus one child: a child is not a spouse, the list is used",
    setting: null,
    counts: {
      guestList: { adult: 2, child: 1, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
      spouses: 2,
    },
    band: "50_80",
    expected: {
      people: { adults: 2, children: 1, infants: 0 },
      source: "guest_list",
      isDefault: true,
      writerId: null,
      needsReview: false,
    },
  },
  {
    name: "default, spouses absent (old schema): a list of 3 adults is used",
    setting: null,
    counts: {
      guestList: { adult: 3, child: 0, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
    },
    band: "50_80",
    expected: {
      people: { adults: 3, children: 0, infants: 0 },
      source: "guest_list",
      isDefault: true,
      writerId: null,
      needsReview: false,
    },
  },
];
