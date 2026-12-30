// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  setEstimateAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => ({
  setEstimateAction: mocks.setEstimateAction,
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import type { CostItem, PersonCostItem, PerPersonPrices } from "@/domain/location-costs";
import { NBSP } from "@/lib/money";
import { BudgetLinkControl } from "./BudgetLinkControl";
import { EstimateChangedHint, type HintItem, type HintOption } from "./EstimateChangedHint";
import type { BudgetLink, EstimateContext } from "./types";
import type { SupplierLinks } from "@/features/suppliers/types";

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

const OPTION_ID = "6f0c0000-0000-4000-8000-000000000001";
const NO_PRICES: PerPersonPrices = { adultCents: null, childCents: null, infantCents: null };
// 80 adults + 10 children (empty = as adults) at 100 euro = 9.000 euro, 92 people.
const PRICES: PerPersonPrices = { adultCents: 10_000, childCents: null, infantCents: null };

function ctx(over: Partial<EstimateContext> = {}): EstimateContext {
  return {
    setting: null,
    counts: {
      guestList: { adult: 80, child: 10, infant: 2 },
      yes: { adult: 40, child: 0, infant: 0 },
    },
    band: null,
    writesReady: true,
    ...over,
  };
}

const cost = (
  over: Partial<PersonCostItem> & Pick<PersonCostItem, "id" | "name">,
): PersonCostItem => ({
  kind: "one_off",
  amountCents: 0,
  childAmountCents: null,
  included: true,
  ...over,
});
interface ControlProps {
  prices?: PerPersonPrices;
  partyPrices?: PerPersonPrices;
  operatorPriceCents?: number | null;
  costItems?: CostItem[];
  link?: BudgetLink | null;
  context?: EstimateContext;
  other?: string | null;
  suppliers?: SupplierLinks | null;
}

function control(over: ControlProps = {}) {
  return render(
    <BudgetLinkControl
      option={{
        id: OPTION_ID,
        prices: over.prices ?? PRICES,
        ...(over.partyPrices ? { partyPrices: over.partyPrices } : {}),
        ...(over.operatorPriceCents !== undefined
          ? { operatorPriceCents: over.operatorPriceCents }
          : {}),
        costItems: over.costItems ?? [],
      }}
      link={over.link ?? null}
      context={over.context ?? ctx()}
      otherItemDescription={over.other ?? null}
      {...(over.suppliers !== undefined ? { suppliers: over.suppliers } : {})}
    />,
  );
}

const IN_SOLDI: BudgetLink = {
  id: "item",
  version: 2,
  status: "planned",
  description: "Location: Villa Bella",
  agreedCents: null,
  plannedCents: 800_000,
  categoryId: "cat-loc",
  locationOptionId: OPTION_ID,
};

const ITEM: HintItem = {
  id: "item-1",
  version: 4,
  status: "planned",
  plannedCents: 800_000,
  description: "Location: Villa Bella",
  agreedCents: null,
};
const OPTION: HintOption = {
  status: "chosen",
  deletedAt: null,
  prices: PRICES,
  costItems: [],
};

function hint(
  over: {
    place?: "card" | "budget";
    item?: Partial<HintItem>;
    option?: Partial<HintOption> | null;
    context?: EstimateContext;
  } = {},
) {
  return render(
    <EstimateChangedHint
      place={over.place ?? "card"}
      item={{ ...ITEM, ...over.item }}
      option={over.option === null ? null : { ...OPTION, ...over.option }}
      context={over.context ?? ctx()}
      partnerName="Jolanda"
    />,
  );
}

/** The item in Soldi was written at € 8.000: the card says what it is worth now. */
const worth = (over: Partial<ControlProps> = {}, status: "planned" | "agreed" = "planned") => {
  control({
    ...over,
    link: {
      id: "item-1",
      version: 4,
      status,
      description: "Location: Villa Bella",
      agreedCents: status === "agreed" ? 800_000 : null,
      plannedCents: 800_000,
      categoryId: "cat-loc",
      locationOptionId: OPTION_ID,
    },
  });
  return /^È in Soldi: (.+) previsti$/.exec(
    screen.getByText(/^È in Soldi/).textContent.replaceAll(NBSP, " "),
  )?.[1];
};

describe('a "Previsto" item follows the estimate', () => {
  it.each([
    ["the estimate of now", {}, "€ 9.000"],
    [
      "an incomplete estimate",
      {
        prices: NO_PRICES,
        costItems: [cost({ id: "hall", name: "Affitto sala", amountCents: 200_000 })],
      },
      "€ 2.000",
    ],
    ["an empty estimate: the figure written", { prices: NO_PRICES }, "€ 8.000"],
    ["numbers unavailable: the figure written", { context: ctx({ counts: null }) }, "€ 8.000"],
    [
      "a total above the cap: the figure written",
      {
        prices: NO_PRICES,
        costItems: [
          cost({ id: "a", name: "A", amountCents: 100_000_000_000 }),
          cost({ id: "b", name: "B", amountCents: 1 }),
        ],
      },
      "€ 8.000",
    ],
    [
      "who answered no is not counted",
      {
        context: ctx({
          counts: {
            guestList: { adult: 80, child: 10, infant: 2 },
            yes: { adult: 40, child: 0, infant: 0 },
            no: { adult: 9, child: 1, infant: 0 },
          },
        }),
      },
      "€ 8.000",
    ],
  ])("%s", (_name, over, text) => {
    expect(worth(over)).toBe(text);
    expect(screen.queryByRole("button", { name: /Aggiorna/ })).toBeNull();
  });

  it("an agreed one keeps the estimate it was agreed on", () => {
    expect(worth({}, "agreed")).toBe("€ 8.000");
  });
});

describe("EstimateChangedHint: the state of the link (AC12)", () => {
  it("nothing to say on a Previsto item, or without a readable location", () => {
    hint({ place: "budget" });
    hint({ place: "budget", option: null });
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByTestId("agreed-changed")).toBeNull();
  });

  it.each([
    ["discarded", { status: "discarded" as const }, "La location collegata non è più scelta"],
    ["candidate", { status: "candidate" as const }, "La location collegata non è più scelta"],
    ["deleted", { deletedAt: "2026-11-29T10:00:00Z" }, "La location collegata è stata eliminata"],
  ])("Budget, location %s: the state text", (_n, option, text) => {
    hint({ place: "budget", option });
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("on the card the state texts do not show (the card of a chosen location only)", () => {
    hint({ place: "card", option: { status: "candidate" } });
    expect(screen.queryByText(/La location collegata/)).toBeNull();
  });
});

// FEAT-2026-012 (AC15, BR6): main € 100 × 90 people + party € 40 × 30 people = € 10.200;
// swapped it would be € 6.600, so a swapped caller fails these.
const PARTY_PRICES: PerPersonPrices = { adultCents: 4_000, childCents: null, infantCents: null };
const partyCtx = (over: Partial<EstimateContext> = {}): EstimateContext =>
  ctx({
    partyReady: true,
    counts: {
      guestList: { adult: 100, child: 20, infant: 2 },
      yes: { adult: 40, child: 0, infant: 0 },
      guestListParty: { adult: 30, child: 0, infant: 0 },
      yesParty: { adult: 0, child: 0, infant: 0 },
    },
    ...over,
  });

describe("the followed amount with the party part (AC15, BR6)", () => {
  it.each([
    ["a party price", { context: partyCtx() }, "€ 10.200"],
    ["nobody only at the party", { context: partyCtx(manualParty(0)) }, "€ 9.000"],
    ["below partyReady", { context: ctx() }, "€ 9.000"],
  ])("%s", (_name, over, text) => {
    expect(worth({ partyPrices: PARTY_PRICES, ...over })).toBe(text);
  });
});

// FEAT-2026-017 (R-17, AC6, AC8): a cost "A persona" € 5 that also counts the party-only people.
// Main 90 paying people × € 5 = € 450, party 30 × € 5 = € 150: on top of the € 10.200 above.
const LIT = cost({
  id: "conf",
  name: "Confettata",
  kind: "per_person",
  amountCents: 500,
  alsoParty: true,
});
const OFF = { ...LIT, alsoParty: undefined } as PersonCostItem;
const manualParty = (partyAdults: number): Partial<EstimateContext> => ({
  setting: {
    source: "manual",
    manualAdults: 70,
    manualChildren: 20,
    manualInfants: 2,
    manualPartyAdults: partyAdults,
    manualPartyChildren: 0,
    manualPartyInfants: 0,
    updatedBy: null,
  },
});

describe("the followed amount with a cost that also counts the party (R-17, AC8, QA-5)", () => {
  const FREE_PARTY: PerPersonPrices = { adultCents: 0, childCents: null, infantCents: null };
  it.each([
    ["switched on", PARTY_PRICES, LIT, partyCtx(), "€ 10.800"],
    ["switched off", PARTY_PRICES, OFF, partyCtx(), "€ 10.650"],
    ["on, 40 at the party", FREE_PARTY, LIT, partyCtx(manualParty(40)), "€ 9.650"],
    ["off, 40 at the party", FREE_PARTY, OFF, partyCtx(manualParty(40)), "€ 9.450"],
  ])("%s", (_name, partyPrices, item, context, text) => {
    expect(worth({ partyPrices, costItems: [item], context })).toBe(text);
  });
});

// FEAT-2026-015: the operators. 90 paying people × € 100 = € 9.000; each counted operator adds the
// price (€ 35 here), so N = 5 is € 9.175.
const opsCtx = (operators: number): EstimateContext => ctx({ operatorsReady: true, operators });

describe("the followed amount with the operators (AC9, QA-17)", () => {
  it.each([
    ["five operators", opsCtx(5), 3_500, "€ 9.175"],
    ["one fewer", opsCtx(4), 3_500, "€ 9.140"],
    ["another price", opsCtx(5), 4_000, "€ 9.200"],
    ["none counted", opsCtx(0), 3_500, "€ 9.000"],
    ["below operatorsReady", ctx({ operators: 5 }), 3_500, "€ 9.000"],
  ])("%s", (_name, context, operatorPriceCents, text) => {
    expect(worth({ operatorPriceCents, context })).toBe(text);
  });
});

describe("ReopenSheet: the Budget item stays (DES-F8)", () => {
  it("says so only when the chosen location has a Budget item", async () => {
    const { ReopenSheet } = await import("@/features/decisions/ReopenSheet");
    const { rerender } = render(
      <ReopenSheet open onOpenChange={() => {}} onConfirm={vi.fn()} type="location" />,
    );
    expect(screen.queryByText(/La voce in Soldi resta com'è\./)).toBeNull();
    rerender(
      <ReopenSheet
        open
        onOpenChange={() => {}}
        onConfirm={vi.fn()}
        type="location"
        budgetItemStays
      />,
    );
    expect(screen.getByText(/La voce in Soldi resta com'è\./)).toBeTruthy();
  });
});

describe("BudgetLinkControl: one command, the supplier (AC5, BR8)", () => {
  const free: SupplierLinks = { canWrite: true, links: [] };
  const taken: SupplierLinks = {
    canWrite: true,
    links: [
      { itemId: "item", supplierId: "sup-1", locationOptionId: OPTION_ID, otherCostId: null },
    ],
  };
  const command = () => screen.queryByRole("link", { name: /fornitore/ });
  const help = () => screen.queryByTestId("commands-help");
  const HALL = cost({ id: "hall", name: "Affitto sala", amountCents: 200_000 });
  const COMPLETE =
    "Segna la spesa in Soldi e salva i contatti. Il prezzo concordato potete scriverlo più avanti.";
  const INCOMPLETE =
    "Segna in Soldi la spesa stimata finora e salva i contatti. L'importo si aggiorna quando completate la stima.";
  const NOBODY =
    "Segna la spesa in Soldi e salva i contatti. L'importo si aggiorna quando c'è qualcuno da contare.";
  const ONLY = "si salvano solo i contatti, a meno che scriviate subito il prezzo concordato.";
  const manualCtx = (adults: number) =>
    ctx({
      setting: {
        source: "manual",
        manualAdults: adults,
        manualChildren: 0,
        manualInfants: 0,
        updatedBy: null,
      },
    });

  it.each<[string, ControlProps, string]>([
    ["a complete estimate", {}, COMPLETE],
    ["an incomplete one", { prices: NO_PRICES, costItems: [HALL] }, INCOMPLETE],
    ["a missing party price", { context: partyCtx() }, INCOMPLETE],
    ["a party price", { context: partyCtx(), partyPrices: PARTY_PRICES }, COMPLETE],
    ["a missing operator price", { context: opsCtx(5) }, INCOMPLETE],
    ["an operator price", { context: opsCtx(5), operatorPriceCents: 3_500 }, COMPLETE],
    ["no cost at all", { prices: NO_PRICES }, `Mancano ancora i costi: ${ONLY}`],
    ["nobody to count", { context: manualCtx(0) }, NOBODY],
    [
      "the numbers unavailable",
      { context: ctx({ counts: null }) },
      `Il numero di persone non è disponibile: ${ONLY}`,
    ],
    [
      "a total above the cap",
      { prices: { ...PRICES, adultCents: 100_000_000_000 } },
      `Il totale supera il limite del budget (€ 1 miliardo): ${ONLY}`,
    ],
  ])("with %s: the command, and under it only what is true", (_name, over, text) => {
    control({ ...over, suppliers: free });
    expect(command()?.textContent).toBe("Aggiungi come fornitore");
    expect(command()?.getAttribute("href")).toBe(`/budget/fornitori?location=${OPTION_ID}`);
    expect(help()?.textContent).toBe(text);
    expect(command()?.getAttribute("aria-describedby")).toBe(help()!.id);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("in Soldi without a supplier: the item, and the supplier is not a second expense", () => {
    control({ link: IN_SOLDI, suppliers: free });
    // written at € 8.000: it shows the estimate of now
    expect(screen.getByText("È in Soldi: € 9.000 previsti")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vedi in Soldi" }).getAttribute("href")).toBe(
      "/budget/cat-loc",
    );
    expect(command()?.textContent).toBe("Aggiungi come fornitore");
    expect(help()?.textContent).toBe(
      "Il fornitore si aggiunge a questa spesa: non ne nasce un'altra.",
    );
  });

  it("with its supplier: both links and nothing to explain", () => {
    control({ link: IN_SOLDI, suppliers: taken });
    expect(command()?.textContent).toBe("Vedi il fornitore");
    expect(command()?.getAttribute("href")).toBe("/budget/fornitori/sup-1");
    expect(command()?.hasAttribute("aria-describedby")).toBe(false);
    expect(screen.getByRole("link", { name: "Vedi in Soldi" })).toBeTruthy();
    expect(help()).toBeNull();
  });

  it("reminds the other location already in Soldi, until this one is there", () => {
    const text = "Avete già «Location: Villa Y» in Soldi: annullatela da lì se non serve più.";
    control({ other: "Location: Villa Y", suppliers: free });
    expect(screen.getByText(text)).toBeTruthy();
    cleanup();
    control({ other: "Location: Villa Y", suppliers: free, link: IN_SOLDI });
    expect(screen.queryByText(text)).toBeNull();
  });

  it.each([
    ["off or not readable", null],
    ["read only", { ...taken, canWrite: false }],
  ])("suppliers %s: no command, the item stays reachable", (_name, suppliers) => {
    const { container } = control({ suppliers });
    expect(container.textContent).toBe("");
    cleanup();
    control({ suppliers, link: IN_SOLDI });
    expect(command()).toBeNull();
    expect(help()).toBeNull();
    expect(screen.getByRole("link", { name: "Vedi in Soldi" })).toBeTruthy();
  });
});
