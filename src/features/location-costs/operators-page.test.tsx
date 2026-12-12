// @vitest-environment jsdom
// FEAT-2026-015 (AC10, REV-8): the Costi stimati page sends the operator price of each location to
// the estimate, so the grand total and the candidate totals include the operators line.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("@/features/other-costs/actions", () => ({
  createCostAction: vi.fn(),
  updateCostAction: vi.fn(),
  deleteCostAction: vi.fn(),
  restoreCostAction: vi.fn(),
  bringCostToBudgetAction: vi.fn(),
  updatePlannedFromCostAction: vi.fn(),
  categoryItemsAction: vi.fn(),
  addOperatorAction: vi.fn(),
  updateOperatorAction: vi.fn(),
  deleteOperatorAction: vi.fn(),
  restoreOperatorAction: vi.fn(),
}));
vi.mock("./actions", () => ({ setEstimateAction: vi.fn() }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
Element.prototype.scrollIntoView = vi.fn();

import { resolvePeople } from "@/domain/location-costs";
import { OtherCostsPage } from "@/features/other-costs/OtherCostsPage";
import type { CostsSnapshot } from "@/features/other-costs/types";
import { NBSP } from "@/lib/money";
import type { EstimateContext, LinkedLocation } from "./types";

afterEach(() => cleanup());

// 80 adults + 10 children (empty child price = as adults) at € 100 = € 9.000; 2 operators.
const CONTEXT: EstimateContext = {
  setting: null,
  counts: {
    guestList: { adult: 80, child: 10, infant: 2 },
    yes: { adult: 40, child: 0, infant: 0 },
  },
  band: null,
  writesReady: true,
  operatorsReady: true,
  operators: 2,
};

const location = (over: Partial<LinkedLocation>): LinkedLocation => ({
  id: "loc-1",
  title: "Villa Rosa",
  status: "chosen",
  deletedAt: null,
  prices: { adultCents: 10_000, childCents: null, infantCents: null },
  costItems: [],
  ...over,
});

function page(locations: LinkedLocation[], context = CONTEXT) {
  const snapshot: CostsSnapshot = {
    costs: [],
    categories: [],
    canReadDecisions: true,
    context,
    headcount: resolvePeople(context.setting, context.counts, null).people,
    locations,
    costLinkReady: true,
    links: [],
  };
  return render(<OtherCostsPage snapshot={snapshot} partnerName="Giulia" writerName={null} />);
}

const text = () => (screen.getByTestId("other-costs-page").textContent ?? "").replaceAll(NBSP, " ");

describe("OtherCostsPage with operators (AC10)", () => {
  it("the grand total of the chosen location counts 2 × the operator price", () => {
    page([location({ operatorPriceCents: 4_321 })]);
    // 9.000 + 2 × 43,21 = 9.086,42 (rounded to whole euro in the big format)
    expect(text()).toMatch(/9\.086/);
  });

  it("an empty price with counted operators leaves the total incomplete", () => {
    page([location({ operatorPriceCents: null })]);
    expect(text()).toContain("Incompleta: manca il prezzo operatori");
    expect(text()).not.toMatch(/Totale stimato €/);
    expect(text()).not.toMatch(/9\.0\d\d/);
  });

  it("each candidate total (no chosen location) carries its own operators line", () => {
    page([
      location({ id: "a", title: "Villa Alta", status: "candidate", operatorPriceCents: 4_321 }),
      location({ id: "b", title: "Villa Bassa", status: "candidate", operatorPriceCents: null }),
    ]);
    const t = text();
    expect(t).toMatch(/Villa Alta[^]*9\.086/);
    expect(t).toMatch(/Villa Bassa[^]*(Incompleta|manca il prezzo operatori)/);
  });

  it("below operatorsReady the operators are ignored: the total is as before", () => {
    page([location({ operatorPriceCents: 4_321 })], { ...CONTEXT, operatorsReady: false });
    expect(text()).toMatch(/9\.000/);
    expect(text()).not.toMatch(/9\.086/);
  });
});
