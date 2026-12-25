// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
  bringToBudgetAction: vi.fn(),
  updatePlannedFromEstimateAction: vi.fn(),
}));
vi.mock("@/features/decisions/actions", () => ({
  addNoteAction: vi.fn(),
  addOptionAction: vi.fn(),
  chooseOptionAction: vi.fn(),
  removeOptionAction: vi.fn(),
  reopenDecisionAction: vi.fn(),
  restoreOptionAction: vi.fn(),
  setReactionAction: vi.fn(),
  setReferenceAction: vi.fn(),
  updateOptionAction: vi.fn(),
  updateScenarioAction: vi.fn(),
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

import type {
  CostItem,
  PersonCostItem,
  PerPersonPrices,
  PerUnitCostItem,
} from "@/domain/location-costs";
import { CompareOptions } from "@/features/decisions/CompareOptions";
import { DecisionDetail } from "@/features/decisions/DecisionDetail";
import { OptionCard } from "@/features/decisions/OptionCard";
import type { DecisionDetailView, OptionView } from "@/features/decisions/types";
import { NBSP } from "@/lib/money";
import { CostCompare } from "./CostCompare";
import { EstimateSummary } from "./EstimateSummary";
import type { EstimateContext, OperatorsSummaryData } from "./types";

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

const NAMES = { partnerName: "Jolanda", meName: "Tito" };
const ZERO = { adult: 0, child: 0, infant: 0 };
const NO_PRICES: PerPersonPrices = { adultCents: null, childCents: null, infantCents: null };
const adults = (euro: number): PerPersonPrices => ({
  adultCents: euro * 100,
  childCents: null,
  infantCents: null,
});

function ctx(overrides: Partial<EstimateContext> = {}): EstimateContext {
  return {
    setting: null,
    counts: {
      guestList: { adult: 80, child: 10, infant: 2 },
      yes: { adult: 40, child: 0, infant: 0 },
    },
    band: null,
    writesReady: true,
    ...overrides,
  };
}

const item = (
  over: Partial<PersonCostItem> & Pick<PersonCostItem, "id" | "name">,
): PersonCostItem => ({
  kind: "one_off",
  amountCents: 0,
  childAmountCents: null,
  included: true,
  ...over,
});
const unit = (
  over: Partial<PerUnitCostItem> & Pick<PerUnitCostItem, "id" | "name">,
): PerUnitCostItem => ({
  kind: "per_unit",
  amountCents: 4000,
  childAmountCents: null,
  quantity: 30,
  included: true,
  ...over,
});

const OPEN_BAR = item({
  id: "bar",
  name: "Open bar",
  kind: "per_person",
  amountCents: 1000,
  childAmountCents: 500,
});
const HALL = item({ id: "hall", name: "Affitto sala", amountCents: 200000 });
const FIREWORKS = item({ id: "fx", name: "Fuochi", amountCents: 150000, included: false });

function summary(
  prices: PerPersonPrices,
  items: CostItem[],
  context = ctx(),
  extra: { onAddCosts?: () => void; writerName?: string | null } = {},
) {
  return render(
    <EstimateSummary prices={prices} items={items} context={context} {...NAMES} {...extra} />,
  );
}

/** First line of the summary (the breakdown repeats the total further down). */
const headline = () =>
  screen.getByTestId("estimate-summary").firstElementChild?.textContent?.replaceAll(" ", " ");

describe("EstimateSummary states", () => {
  it("empty: 'Costi da inserire', never a zero, and 'Aggiungi i costi' for who can write", async () => {
    const onAddCosts = vi.fn();
    summary(NO_PRICES, [], ctx(), { onAddCosts });
    expect(screen.getByText("Costi da inserire")).toBeTruthy();
    expect(screen.queryByText(/€ 0/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi i costi" }));
    expect(onAddCosts).toHaveBeenCalledOnce();
  });

  it("incomplete: costs without the adult price", () => {
    summary(NO_PRICES, [HALL]);
    expect(screen.getByText("Incompleta: manca il prezzo a persona")).toBeTruthy();
    expect(screen.queryByText(/Totale stimato/)).toBeNull();
  });

  it("no_people: the explanation, the one-off total and 'Cambia'", () => {
    const zero = ctx({
      counts: {
        guestList: { adult: 0, child: 0, infant: 0 },
        yes: { adult: 0, child: 0, infant: 0 },
      },
      setting: {
        source: "guest_list",
        manualAdults: null,
        manualChildren: null,
        manualInfants: null,
        updatedBy: null,
      },
    });
    summary(adults(95), [HALL], zero);
    expect(
      screen.getByText(
        "Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero.",
      ),
    ).toBeTruthy();
    expect(headline()).toBe("Totale stimato € 2.000");
    expect(screen.getByRole("button", { name: /Cambia/ })).toBeTruthy();
  });

  it("no_people with an 'A quantità' cost: its total and the new message, nothing per person", () => {
    const zero = ctx({
      counts: { guestList: ZERO, yes: ZERO },
      setting: {
        source: "guest_list",
        manualAdults: null,
        manualChildren: null,
        manualInfants: null,
        updatedBy: null,
      },
    });
    summary(adults(95), [unit({ id: "party", name: "Ospiti solo al party" })], zero);
    expect(headline()).toBe("Totale stimato € 1.200");
    expect(screen.getByText(/contano solo i costi che non dipendono dal numero/)).toBeTruthy();
    expect(screen.queryByText(/per 0 persone/)).toBeNull();
  });

  it("only 'A quantità' costs without the adult price are 'Incompleta', with people", () => {
    summary(NO_PRICES, [unit({ id: "party", name: "Ospiti solo al party" })]);
    expect(screen.getByText("Incompleta: manca il prezzo a persona")).toBeTruthy();
  });

  it("an 'A quantità' amount does not change with the number of people", () => {
    const party = unit({ id: "party", name: "Ospiti solo al party" });
    summary(adults(95), [party]);
    expect(headline()).toBe("Totale stimato € 9.750"); // 90 × 95 + 1.200
    cleanup();
    summary(
      adults(95),
      [party],
      ctx({
        counts: {
          guestList: { adult: 10, child: 0, infant: 0 },
          yes: { adult: 10, child: 0, infant: 0 },
        },
      }),
    );
    expect(headline()).toBe("Totale stimato € 2.150"); // 10 × 95 + 1.200
  });

  it("no_people without a one-off cost: the message, never '€ 0' nor 'per 0 persone'", () => {
    const zero = ctx({
      counts: { guestList: ZERO, yes: ZERO },
      setting: {
        source: "guest_list",
        manualAdults: null,
        manualChildren: null,
        manualInfants: null,
        updatedBy: null,
      },
    });
    summary(adults(95), [OPEN_BAR], zero);
    expect(screen.getByText(/Nessuna persona nel numero scelto/)).toBeTruthy();
    expect(screen.queryByText(/€ 0/)).toBeNull();
    expect(screen.queryByText(/per 0 persone/)).toBeNull();
    expect(screen.getByRole("button", { name: /Cambia/ })).toBeTruthy();
  });

  it("unavailable: 'Numero non disponibile', never 'Nessuna persona', no total", () => {
    summary(adults(95), [HALL], ctx({ counts: null }));
    expect(screen.getByText("Numero non disponibile")).toBeTruthy();
    expect(screen.queryByText(/Nessuna persona/)).toBeNull();
    expect(screen.queryByText(/Totale stimato/)).toBeNull();
  });

  it("complete: total, people and source, and no extras line when there are none", () => {
    summary(adults(95), [HALL]);
    // 80 adults + 10 children (same price) + 2 infants free = 90 × 95 + 2.000
    expect(headline()).toBe("Totale stimato € 10.550");
    expect(screen.getByText("per 92 persone · dalla lista invitati")).toBeTruthy();
    expect(screen.queryByText(/Con gli extra a scelta/)).toBeNull();
  });

  it("the optional extras stay out of the total and show 'Con gli extra a scelta'", () => {
    summary(adults(95), [HALL, FIREWORKS]);
    expect(headline()).toBe("Totale stimato € 10.550");
    expect(screen.getByText("Con gli extra a scelta: € 12.050")).toBeTruthy();
  });

  it("totals past 2^53 stay exact in the DOM (summary, Costi a confronto, Confronta 2)", () => {
    // (1 price + 25 per-person costs) × 1e11 cents × 9999 adults + 1 cent = 25.997.400.000.000.001
    // cents, beyond 2^53 and odd: a `Number` would round it.
    const big = { ...NO_PRICES, adultCents: 100_000_000_000 };
    const items = [
      ...Array.from({ length: 25 }, (_, i) =>
        item({ id: `p${i}`, name: `P${i}`, kind: "per_person", amountCents: 100_000_000_000 }),
      ),
      item({ id: "cent", name: "Un centesimo", amountCents: 1 }),
    ];
    const manual = {
      source: "manual" as const,
      manualAdults: 9999,
      manualChildren: 0,
      manualInfants: 0,
      updatedBy: null,
    };
    const context = ctx({ setting: manual });
    const exact = "€ 259.974.000.000.000,01";
    summary(big, items, context);
    expect(headline()).toBe(`Totale stimato ${exact}`);
    cleanup();
    const a = option("a", "Enorme", { pricePerPerson: big, costItems: items });
    render(<CostCompare options={[a]} context={context} {...NAMES} />);
    expect(screen.getByText(exact)).toBeTruthy();
    cleanup();
    render(
      <CompareOptions
        a={a}
        b={option("b", "Altra")}
        type="location"
        reference={null}
        context={context}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(exact)).toBeTruthy();
  });

  it("a stale writer name never survives: it follows the prop", () => {
    const setting = {
      source: "rsvp_yes" as const,
      manualAdults: null,
      manualChildren: null,
      manualInfants: null,
      updatedBy: "u",
    };
    const { rerender } = render(
      <EstimateSummary
        prices={adults(95)}
        items={[]}
        context={ctx({ setting })}
        {...NAMES}
        writerName="Tito"
      />,
    );
    rerender(
      <EstimateSummary
        prices={adults(95)}
        items={[]}
        context={ctx({ setting })}
        {...NAMES}
        writerName="Jolanda"
      />,
    );
    return userEvent.click(screen.getByRole("button", { name: /Cambia/ })).then(async () => {
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText("Cambiato da Jolanda")).toBeTruthy();
    });
  });

  it("old schema: read-only, the legacy total survives, no 'Cambia' and no 'Aggiungi i costi'", () => {
    const legacy = item({ id: "l", name: "Costo indicativo", amountCents: 500000 });
    summary(NO_PRICES, [legacy], ctx({ writesReady: false, counts: null }), {
      onAddCosts: vi.fn(),
    });
    expect(headline()).toBe("Totale stimato € 5.000");
    expect(screen.queryByRole("button", { name: /Cambia/ })).toBeNull();
    cleanup();
    summary(NO_PRICES, [], ctx({ writesReady: false }), { onAddCosts: vi.fn() });
    expect(screen.queryByRole("button", { name: "Aggiungi i costi" })).toBeNull();
  });
});

describe("CostBreakdown", () => {
  it("shows composition, one row per cost with its calculation, and the rows add up to the total", () => {
    const prices: PerPersonPrices = { adultCents: 9500, childCents: null, infantCents: null };
    summary(prices, [OPEN_BAR, HALL, FIREWORKS]);
    const details = screen.getByTestId("cost-breakdown");
    const text = details.textContent ?? "";
    expect(
      screen.getByText("80 adulti, 10 bambini, 2 neonati · dalla lista invitati"),
    ).toBeTruthy();
    expect(within(details).getByText("80 adulti × € 95 = € 7.600")).toBeTruthy();
    expect(within(details).getByText("10 bambini × € 95 = € 950")).toBeTruthy();
    expect(
      within(details).getByText("Open bar · 80 adulti × € 10 + 10 bambini × € 5 = € 850"),
    ).toBeTruthy();
    expect(within(details).getByText("Affitto sala · una volta sola · € 2.000")).toBeTruthy();
    expect(within(details).getByText("Fuochi · solo se lo vuoi · € 1.500")).toBeTruthy();
    // 7.600 + 950 + 850 + 2.000 = 11.400, extras apart
    expect(within(details).getByText("Totale stimato € 11.400")).toBeTruthy();
    expect(text.indexOf("Totale stimato")).toBeLessThan(text.indexOf("Fuochi"));
  });

  it("an 'A quantità' row reads 'nome · 30 × € 40 = € 1.200', optional and 0 included", () => {
    const prices: PerPersonPrices = { adultCents: 9500, childCents: null, infantCents: null };
    summary(prices, [
      unit({ id: "party", name: "Ospiti solo al party" }),
      unit({ id: "off", name: "Navetta", included: false, quantity: 1 }),
      unit({ id: "zero", name: "Gadget", quantity: 0 }),
    ]);
    const details = screen.getByTestId("cost-breakdown");
    const row = (text: string) =>
      within(details).getByText(
        (_, el) => el?.tagName === "LI" && el.textContent?.replaceAll(NBSP, " ") === text,
      );
    expect(row("Ospiti solo al party · 30 × € 40 = € 1.200")).toBeTruthy();
    expect(row("Navetta · solo se lo vuoi · 1 × € 40 = € 40")).toBeTruthy();
    expect(row("Gadget · 0 × € 40 = € 0")).toBeTruthy();
    // 90 × 95 + 1.200 + 0, the extra is apart
    expect(within(details).getByText("Totale stimato € 9.750")).toBeTruthy();
  });
});

describe("GuestCountDialog through 'Cambia'", () => {
  async function openDialog(context = ctx(), writerName: string | null = null) {
    summary(adults(95), [], context, { writerName });
    const cambia = screen.getByRole("button", { name: /Cambia/ });
    await userEvent.click(cambia);
    return { cambia, dialog: await screen.findByRole("dialog", { name: "Per quante persone?" }) };
  }

  it("stays open while the total settles underneath (R-10 QA-A)", async () => {
    const view = summary(adults(95), [HALL], ctx({ counts: null }));
    await userEvent.click(screen.getByRole("button", { name: /Cambia/ }));
    await screen.findByRole("dialog", { name: "Per quante persone?" });
    // unavailable → total → incomplete: "Cambia" (and its dialog) must keep its place in the tree
    view.rerender(
      <EstimateSummary prices={adults(95)} items={[HALL]} context={ctx()} {...NAMES} />,
    );
    expect(screen.getByRole("dialog", { name: "Per quante persone?" })).toBeTruthy();
    view.rerender(<EstimateSummary prices={NO_PRICES} items={[HALL]} context={ctx()} {...NAMES} />);
    expect(screen.getByRole("dialog", { name: "Per quante persone?" })).toBeTruthy();
  });

  it("lists the three sources with the counts, marks the default and says who it is for", async () => {
    const { dialog } = await openDialog();
    expect(
      within(dialog).getByText(/La lista invitati \(80 adulti, 10 bambini, 2 neonati\)/),
    ).toBeTruthy();
    expect(within(dialog).getByText(/\(predefinita\)/)).toBeTruthy();
    expect(
      within(dialog).getByText("Chi ha detto sì (40 adulti, 0 bambini, 0 neonati)"),
    ).toBeTruthy();
    expect(within(dialog).getByText("Scrivo io i numeri")).toBeTruthy();
    expect(within(dialog).getByText("Vale per tutte le location e per Jolanda.")).toBeTruthy();
  });

  it("shows 'Cambiato da {nome}'", async () => {
    const setting = {
      source: "rsvp_yes" as const,
      manualAdults: null,
      manualChildren: null,
      manualInfants: null,
      updatedBy: "u",
    };
    const { dialog } = await openDialog(ctx({ setting }), "Jolanda");
    expect(within(dialog).getByText("Cambiato da Jolanda")).toBeTruthy();
    expect(within(dialog).queryByText(/\(predefinita\)/)).toBeNull();
  });

  it("a save with no answer is said, and the button is free again", async () => {
    mocks.setEstimateAction.mockRejectedValue(new Error("offline"));
    const { dialog } = await openDialog();
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva" }));
    expect(
      await within(dialog).findByText(
        "Non so se la scelta sul numero di persone è stata salvata. Controlla.",
      ),
    ).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Salva" })).toHaveProperty("disabled", false);
  });

  it("saves the chosen source, announces it and refreshes", async () => {
    mocks.setEstimateAction.mockResolvedValue({ ok: true, data: { updatedBy: "u" } });
    const { dialog } = await openDialog();
    await userEvent.click(within(dialog).getByRole("radio", { name: /Chi ha detto sì/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva" }));
    expect(mocks.setEstimateAction).toHaveBeenCalledWith({ source: "rsvp_yes" });
    expect(mocks.toast).toHaveBeenCalledWith("Ora le stime usano 40 persone.");
    expect(mocks.refresh).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("manual numbers: empty hint, error on garbage, then the numbers are sent", async () => {
    mocks.setEstimateAction.mockResolvedValue({ ok: true, data: { updatedBy: "u" } });
    const { dialog } = await openDialog();
    await userEvent.click(within(dialog).getByRole("radio", { name: /Scrivo io i numeri/ }));
    expect(within(dialog).getByText("Quante persone pensi di invitare?")).toBeTruthy();
    const adultsField = within(dialog).getByLabelText("Adulti");
    await userEvent.type(adultsField, "12x");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "Scrivi un numero da 0 a 9999",
    );
    expect(mocks.setEstimateAction).not.toHaveBeenCalled();
    await userEvent.clear(adultsField);
    await userEvent.type(adultsField, "70");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva" }));
    expect(mocks.setEstimateAction).toHaveBeenCalledWith({
      source: "manual",
      manual: { adults: 70, children: 0, infants: 0 },
    });
  });

  it("a refused save stays open with the message", async () => {
    mocks.setEstimateAction.mockResolvedValue({
      ok: false,
      code: "forbidden",
      message: "Non puoi cambiare il numero.",
    });
    const { dialog } = await openDialog();
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "Non puoi cambiare il numero.",
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("closing returns the focus to 'Cambia'", async () => {
    const { cambia, dialog } = await openDialog();
    await userEvent.click(within(dialog).getByRole("button", { name: "Annulla" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(cambia);
  });

  it("band over 120 with no saved choice: 120 is prefilled with the 'correggi' hint, nothing saved", async () => {
    const { dialog } = await openDialog(
      ctx({ counts: { guestList: ZERO, yes: ZERO }, band: "over_120" }),
    );
    expect(
      within(dialog)
        .getByRole("radio", { name: /Scrivo io i numeri/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect((within(dialog).getByLabelText("Adulti") as HTMLInputElement).value).toBe("120");
    expect(within(dialog).getByText("120 dalla fascia che avevi indicato: correggi")).toBeTruthy();
    expect(mocks.setEstimateAction).not.toHaveBeenCalled();
  });

  it("no readable counts and no saved choice: starts on manual, so Salva never freezes an off source", async () => {
    mocks.setEstimateAction.mockResolvedValue({ ok: true, data: { updatedBy: "u" } });
    const { dialog } = await openDialog(ctx({ counts: null }));
    expect(
      within(dialog)
        .getByRole("radio", { name: /Scrivo io i numeri/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(within(dialog).queryByText(/\(predefinita\)/)).toBeNull();
    await userEvent.type(within(dialog).getByLabelText("Adulti"), "60");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva" }));
    expect(mocks.setEstimateAction).toHaveBeenCalledWith({
      source: "manual",
      manual: { adults: 60, children: 0, infants: 0 },
    });
  });

  it("without readable counts the list and yes sources are off", async () => {
    const { dialog } = await openDialog(ctx({ counts: null }));
    expect(
      (within(dialog).getByRole("radio", { name: /La lista invitati/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(within(dialog).getAllByText(/numero non disponibile/)).toHaveLength(2);
  });
});

function option(id: string, title: string, over: Partial<OptionView> = {}): OptionView {
  return {
    id,
    title,
    comune: null,
    link: null,
    notes: null,
    pros: [],
    cons: [],
    pricePerPerson: NO_PRICES,
    costItems: [],
    status: "candidate",
    version: 1,
    scenario: null,
    reactions: [],
    ...over,
  };
}

describe("CostCompare", () => {
  const cheap = option("a", "Villa Piccola", { pricePerPerson: adults(50) });
  const dear = option("b", "Villa Grande", {
    pricePerPerson: adults(120),
    costItems: [HALL, FIREWORKS],
  });
  const partial = option("c", "Casale", { costItems: [HALL] });
  const nothing = option("d", "Agriturismo");
  const gone = option("e", "Scartata Srl", { status: "discarded", pricePerPerson: adults(10) });

  function renderCompare(options: OptionView[], context = ctx()) {
    return render(<CostCompare options={options} context={context} {...NAMES} />);
  }

  it("orders complete cheapest first, then incomplete, then 'Costi da inserire'; discarded apart", () => {
    renderCompare([nothing, partial, dear, cheap, gone]);
    const box = screen.getByTestId("cost-compare");
    const titles = within(box)
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(titles).toEqual(["Dal più economico", "Incompleta", "Costi da inserire"]);
    const order = within(box)
      .getAllByRole("link")
      .map((a) => a.textContent);
    expect(order).toEqual([
      "Villa Piccola",
      "Villa Grande",
      "Casale",
      "Agriturismo",
      "Scartata Srl (scartata)",
    ]);
    expect(
      within(screen.getByTestId("cost-compare-discarded")).getByText("Scartata Srl"),
    ).toBeTruthy();
  });

  it("links each name to its card and shows total, extras, adult price and one-off sum", () => {
    renderCompare([cheap, dear]);
    expect(screen.getByRole("link", { name: "Villa Grande" }).getAttribute("href")).toBe(
      "#option-b",
    );
    expect(screen.getByText("€ 4.500")).toBeTruthy(); // 90 × 50
    expect(screen.getByText("Prezzo adulti € 50")).toBeTruthy();
    expect(screen.getByText("Con gli extra a scelta: € 14.300")).toBeTruthy(); // 90×120+2000+1500
    expect(screen.getByText("Costi fissi € 2.000")).toBeTruthy();
    expect(screen.queryByText(/Una volta sola/)).toBeNull();
  });

  it("'Costi fissi' adds once-only and 'A quantità' costs that count; extras and 0 stay out", () => {
    const party = unit({ id: "party", name: "Ospiti solo al party" }); // 30 × 40 = 1.200
    const off = unit({ id: "off", name: "Spento", included: false, quantity: 100 });
    renderCompare([
      option("a", "Con tutto", { pricePerPerson: adults(50), costItems: [HALL, party, off] }),
      option("b", "Zero", {
        pricePerPerson: adults(60),
        costItems: [unit({ id: "z", name: "Zero", quantity: 0 }), FIREWORKS],
      }),
      option("c", "Scartata", {
        status: "discarded",
        pricePerPerson: adults(10),
        costItems: [unit({ id: "d", name: "Dis", quantity: 10 })],
      }),
    ]);
    const box = screen.getByTestId("cost-compare");
    expect(
      within(box)
        .getAllByText(/Costi fissi/)
        .map((e) => e.textContent?.replaceAll(NBSP, " ")),
    ).toEqual([
      "Costi fissi € 3.200", // 2.000 + 1.200, the optional extra is out
      "Costi fissi € 400", // the discarded one is listed apart, still with its fixed costs
    ]);
    // Order unchanged (cheapest total first): 5.400 (Zero) before 7.700 (Con tutto).
    const order = within(box)
      .getAllByRole("link")
      .map((a) => a.textContent);
    expect(order).toEqual(["Zero", "Con tutto", "Scartata (scartata)"]);
  });

  it("is open with two locations with costs, closed with one; absent with none and on the old schema", () => {
    const { unmount } = renderCompare([cheap, dear]);
    expect((screen.getByTestId("cost-compare") as HTMLDetailsElement).open).toBe(true);
    unmount();
    const one = renderCompare([cheap, nothing]);
    expect((screen.getByTestId("cost-compare") as HTMLDetailsElement).open).toBe(false);
    one.unmount();
    expect(renderCompare([], ctx()).container.textContent).toBe("");
    cleanup();
    expect(renderCompare([cheap], ctx({ writesReady: false })).container.textContent).toBe("");
  });

  it("with the number unreadable: a 'Numero non disponibile' group, never under 'Costi da inserire'", () => {
    renderCompare([cheap, dear, nothing], ctx({ counts: null }));
    const titles = within(screen.getByTestId("cost-compare"))
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(titles).toEqual(["Numero non disponibile", "Costi da inserire"]);
    expect(screen.getAllByText("Numero non disponibile").length).toBeGreaterThanOrEqual(3);
  });

  it("a no_people row with nothing but per-person costs sits apart, never ranked with '€ 0'", () => {
    const zero = ctx({
      counts: { guestList: ZERO, yes: ZERO },
      setting: {
        source: "guest_list",
        manualAdults: null,
        manualChildren: null,
        manualInfants: null,
        updatedBy: null,
      },
    });
    renderCompare([option("p", "Solo persone", { pricePerPerson: adults(50) })], zero);
    const titles = within(screen.getByTestId("cost-compare"))
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(titles).toEqual(["Nessuna persona nel numero scelto"]);
    expect(screen.queryByText(/€ 0/)).toBeNull();
  });

  it("a no_people row keeps its one-off total and says so", () => {
    const zero = ctx({
      counts: { guestList: ZERO, yes: ZERO },
      setting: {
        source: "guest_list",
        manualAdults: null,
        manualChildren: null,
        manualInfants: null,
        updatedBy: null,
      },
    });
    renderCompare(
      [option("h", "Solo sala", { pricePerPerson: adults(50), costItems: [HALL] })],
      zero,
    );
    expect(screen.getByText("€ 2.000")).toBeTruthy();
    expect(screen.getByText("Nessuna persona nel numero scelto")).toBeTruthy();
  });
});

describe("Mounts in the Scelte components", () => {
  it("'Confronta 2' adds the 'Totale stimato' row after 'Altri costi'", () => {
    const a = option("a", "Villa Piccola", { pricePerPerson: adults(50) });
    const b = option("b", "Villa Grande", { costItems: [HALL] });
    render(
      <CompareOptions
        a={a}
        b={b}
        type="location"
        reference={null}
        context={ctx()}
        onClose={vi.fn()}
      />,
    );
    const labels = screen.getAllByRole("rowheader").map((h) => h.textContent);
    expect(labels.indexOf("Totale stimato")).toBe(labels.indexOf("Altri costi") + 1);
    const row = screen.getByRole("rowheader", { name: "Totale stimato" }).closest("tr")!;
    expect(within(row).getByText("€ 4.500")).toBeTruthy();
    expect(within(row).getByText("Incompleta: manca il prezzo a persona")).toBeTruthy();
  });

  it("'Confronta 2' reads the 'A quantità' cost as 'nome · 30 × € 40' (no total), (solo se lo vuoi) when off", () => {
    const a = option("a", "Villa Piccola", {
      costItems: [unit({ id: "p", name: "Ospiti solo al party" }), HALL],
    });
    const b = option("b", "Villa Grande", {
      costItems: [unit({ id: "q", name: "Navetta", included: false })],
    });
    render(
      <CompareOptions
        a={a}
        b={b}
        type="location"
        reference={null}
        context={ctx()}
        onClose={vi.fn()}
      />,
    );
    const row = screen.getByRole("rowheader", { name: "Altri costi" }).closest("tr")!;
    const text = (row.textContent ?? "").replaceAll(NBSP, " ");
    expect(text).toContain("Ospiti solo al party · 30 × € 40");
    expect(text).not.toContain("= € 1.200");
    expect(text).toContain("Navetta · 30 × € 40 (solo se lo vuoi)");
  });

  it("the card shows the 'Totale stimato' row for a location and no cost row otherwise", () => {
    const loc = option("a", "Villa", { pricePerPerson: adults(50) });
    const { unmount } = render(
      <ul>
        <OptionCard option={loc} costs={{ ...NAMES, context: ctx() }} budget={<p>mount</p>} />
      </ul>,
    );
    expect(screen.getByText("Totale stimato")).toBeTruthy(); // the row label
    expect(screen.getByText("€ 4.500")).toBeTruthy();
    expect(screen.getByText("mount")).toBeTruthy();
    expect(screen.getByTestId("option-a").id).toBe("option-a");
    unmount();
    render(
      <ul>
        <OptionCard option={loc} />
      </ul>,
    );
    expect(screen.queryByText("Totale stimato")).toBeNull();
    expect(screen.queryByText("Costo indicativo")).toBeNull();
  });
});

// FEAT-2026-012: the party part. Main and party prices and numbers always differ, so an argument
// swapped between them changes a total (REV-1): 90 × € 95 + 30 × € 40 = € 9.750, swapped € 6.450.
const partyCtx = (over: Partial<EstimateContext> = {}): EstimateContext =>
  ctx({
    partyReady: true,
    counts: {
      guestList: { adult: 100, child: 20, infant: 2 },
      yes: { adult: 50, child: 0, infant: 0 },
      guestListParty: { adult: 30, child: 0, infant: 0 },
      yesParty: { adult: 10, child: 0, infant: 0 },
    },
    ...over,
  });

describe("party part of the estimate (AC11, AC13, AC14)", () => {
  const partyPrice = (euro: number): PerPersonPrices => adults(euro);
  const partySummary = (
    prices: PerPersonPrices,
    partyPrices: PerPersonPrices,
    items: CostItem[] = [],
    context = partyCtx(),
  ) =>
    render(
      <EstimateSummary
        prices={prices}
        partyPrices={partyPrices}
        items={items}
        context={context}
        {...NAMES}
      />,
    );
  const plain = (text: string | null | undefined) => (text ?? "").replaceAll(NBSP, " ");

  it("total, people and breakdown rows: each price on its own people", () => {
    partySummary(adults(95), partyPrice(40), [OPEN_BAR, HALL]);
    expect(plain(headline())).toBe("Totale stimato € 12.550");
    expect(
      screen.getByText(/per 92 persone \+ 30 solo al party · dalla lista invitati/),
    ).toBeTruthy();
    const details = screen.getByTestId("cost-breakdown");
    const row = (text: string) =>
      within(details).getByText((_, el) => el?.tagName === "LI" && plain(el.textContent) === text);
    expect(row("70 adulti × € 95 = € 6.650")).toBeTruthy();
    expect(row("20 bambini × € 95 = € 1.900")).toBeTruthy();
    expect(row("Party · 30 adulti × € 40 = € 1.200")).toBeTruthy();
    // D4: the per-person cost counts only who comes to everything
    expect(
      row("Open bar · 92 persone a tutto: 70 adulti × € 10 + 20 bambini × € 5 = € 800"),
    ).toBeTruthy();
    expect(row("Affitto sala · una volta sola · € 2.000")).toBeTruthy();
    // 6.650 + 1.900 + 1.200 + 800 + 2.000: the rows add up to the total
    expect(within(details).getByText("Totale stimato € 12.550")).toBeTruthy();
    expect(within(details).queryByText(/neonati × gratis/)).toBeNull(); // no party infants
  });

  it("swapping the two prices gives another total, so a swapped caller would fail", () => {
    partySummary(partyPrice(40), partyPrice(95));
    expect(plain(headline())).toBe("Totale stimato € 6.450");
  });

  it("the three states of AC14 read as one message each", () => {
    const states: [PerPersonPrices, PerPersonPrices, string][] = [
      [NO_PRICES, partyPrice(40), "Incompleta: manca il prezzo a persona"],
      [adults(95), NO_PRICES, "Incompleta: manca il prezzo party"],
      [NO_PRICES, NO_PRICES, "Incompleta: mancano il prezzo a persona e il prezzo party"],
    ];
    for (const [prices, party, text] of states) {
      const { unmount } = partySummary(prices, party, [HALL]);
      expect(screen.getAllByText(text)).toHaveLength(1);
      expect(screen.queryByText(/^Totale stimato/)).toBeNull();
      unmount();
    }
  });

  it("'Nessuna persona' only when both parts are 0", () => {
    const onlyParty = partyCtx({
      setting: {
        source: "manual",
        manualAdults: 0,
        manualChildren: 0,
        manualInfants: 0,
        manualPartyAdults: 30,
        manualPartyChildren: 0,
        manualPartyInfants: 0,
        updatedBy: null,
      },
    });
    partySummary(adults(95), partyPrice(40), [], onlyParty);
    expect(plain(headline())).toBe("Totale stimato € 1.200");
    expect(screen.getByText(/per 0 persone \+ 30 solo al party/)).toBeTruthy();
    cleanup();
    partySummary(
      adults(95),
      partyPrice(40),
      [],
      partyCtx({ counts: { guestList: ZERO, yes: ZERO } }),
    );
    expect(screen.getByTestId("estimate-summary").getAttribute("data-state")).toBe("no_people");
  });

  it("with 0 party people everything reads as before (BR6), even with a party price", () => {
    const zeroParty = partyCtx({
      counts: {
        guestList: { adult: 80, child: 10, infant: 2 },
        yes: { adult: 40, child: 0, infant: 0 },
        guestListParty: ZERO,
        yesParty: ZERO,
      },
    });
    const before = summary(adults(95), [OPEN_BAR, HALL]);
    const old = before.container.textContent;
    before.unmount();
    partySummary(adults(95), partyPrice(40), [OPEN_BAR, HALL], zeroParty);
    expect(screen.getByTestId("estimate-summary").textContent).toBe(old);
    expect(screen.queryByText(/solo al party/)).toBeNull();
    expect(screen.queryByText(/a tutto/)).toBeNull();
  });

  it("below partyReady a party price is ignored: the estimate is today's", () => {
    partySummary(adults(95), partyPrice(40), [], ctx());
    expect(plain(headline())).toBe("Totale stimato € 8.550");
    expect(screen.queryByText(/Party ·/)).toBeNull();
    expect(screen.queryByText(/solo al party/)).toBeNull();
  });
});

describe("GuestCountDialog with the party part (AC11)", () => {
  async function open(context: EstimateContext) {
    render(
      <EstimateSummary
        prices={adults(95)}
        items={[]}
        context={context}
        {...NAMES}
        writerName={null}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /Cambia/ }));
    return screen.findByRole("dialog", { name: "Per quante persone?" });
  }

  it("each source shows both parts: 'per 92 persone + 30 solo al party'", async () => {
    const dialog = await open(partyCtx());
    expect(
      within(dialog).getByText(/La lista invitati \(per 92 persone \+ 30 solo al party\)/),
    ).toBeTruthy();
    expect(
      within(dialog).getByText("Chi ha detto sì (per 40 persone + 10 solo al party)"),
    ).toBeTruthy();
  });

  it("with 0 party people the details read as today", async () => {
    const dialog = await open(
      partyCtx({
        counts: {
          guestList: { adult: 80, child: 10, infant: 2 },
          yes: { adult: 40, child: 0, infant: 0 },
          guestListParty: ZERO,
          yesParty: ZERO,
        },
      }),
    );
    expect(
      within(dialog).getByText(/La lista invitati \(80 adulti, 10 bambini, 2 neonati\)/),
    ).toBeTruthy();
    expect(
      within(dialog).getByText("Chi ha detto sì (40 adulti, 0 bambini, 0 neonati)"),
    ).toBeTruthy();
  });

  it("manual: two fieldsets 'Tutto' and 'Solo al party' with full accessible names; empty party is 0", async () => {
    mocks.setEstimateAction.mockResolvedValue({ ok: true, data: { updatedBy: "u" } });
    const dialog = await open(partyCtx());
    await userEvent.click(within(dialog).getByRole("radio", { name: /Scrivo io i numeri/ }));
    const all = within(dialog).getByRole("group", { name: "Tutto" });
    const party = within(dialog).getByRole("group", { name: "Solo al party" });
    expect(within(all).getByRole("textbox", { name: "Adulti, tutto" })).toBeTruthy();
    expect(within(party).getByRole("textbox", { name: "Adulti, solo al party" })).toBeTruthy();
    expect(within(party).getByRole("textbox", { name: "Bambini, solo al party" })).toBeTruthy();
    expect(within(party).getByRole("textbox", { name: "Neonati, solo al party" })).toBeTruthy();
    const help = within(party).getByText("Lascia vuoto se non ci sono.");
    expect(
      within(party)
        .getByRole("textbox", { name: "Adulti, solo al party" })
        .getAttribute("aria-describedby"),
    ).toContain(help.id);
    for (const field of within(party).getAllByRole("textbox")) {
      expect(field.getAttribute("inputmode")).toBe("numeric");
    }
    await userEvent.type(within(all).getByRole("textbox", { name: "Adulti, tutto" }), "70");
    await userEvent.type(
      within(party).getByRole("textbox", { name: "Adulti, solo al party" }),
      "30",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva" }));
    expect(mocks.setEstimateAction).toHaveBeenCalledWith({
      source: "manual",
      manual: { adults: 70, children: 0, infants: 0 },
      manualParty: { adults: 30, children: 0, infants: 0 },
    });
    expect(mocks.toast).toHaveBeenCalledWith("Ora le stime usano 70 persone + 30 solo al party.");
  });

  it("an empty party part is saved as 0 and a bad party number is refused", async () => {
    mocks.setEstimateAction.mockResolvedValue({ ok: true, data: { updatedBy: "u" } });
    const dialog = await open(partyCtx({ counts: null }));
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Adulti, tutto" }), "60");
    const partyAdults = within(dialog).getByRole("textbox", { name: "Adulti, solo al party" });
    await userEvent.type(partyAdults, "3x");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "Scrivi un numero da 0 a 9999",
    );
    expect(mocks.setEstimateAction).not.toHaveBeenCalled();
    await userEvent.clear(partyAdults);
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva" }));
    expect(mocks.setEstimateAction).toHaveBeenCalledWith({
      source: "manual",
      manual: { adults: 60, children: 0, infants: 0 },
      manualParty: { adults: 0, children: 0, infants: 0 },
    });
    expect(mocks.toast).toHaveBeenCalledWith("Ora le stime usano 60 persone.");
  });

  it("saving a list source announces both parts and sends no numbers (BR5)", async () => {
    mocks.setEstimateAction.mockResolvedValue({ ok: true, data: { updatedBy: "u" } });
    const dialog = await open(partyCtx());
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva" }));
    expect(mocks.setEstimateAction).toHaveBeenCalledWith({ source: "guest_list" });
    expect(mocks.toast).toHaveBeenCalledWith("Ora le stime usano 92 persone + 30 solo al party.");
  });

  it("starts from the saved manual numbers of both parts", async () => {
    const dialog = await open(
      partyCtx({
        setting: {
          source: "manual",
          manualAdults: 70,
          manualChildren: 20,
          manualInfants: 2,
          manualPartyAdults: 30,
          manualPartyChildren: 5,
          manualPartyInfants: 1,
          updatedBy: "u",
        },
      }),
    );
    const value = (name: string) =>
      (within(dialog).getByRole("textbox", { name }) as HTMLInputElement).value;
    expect(value("Adulti, tutto")).toBe("70");
    expect(value("Bambini, tutto")).toBe("20");
    expect(value("Adulti, solo al party")).toBe("30");
    expect(value("Bambini, solo al party")).toBe("5");
    expect(value("Neonati, solo al party")).toBe("1");
  });

  it("below partyReady: no fieldsets, the three plain fields, nothing party is sent", async () => {
    mocks.setEstimateAction.mockResolvedValue({ ok: true, data: { updatedBy: "u" } });
    const dialog = await open(ctx({ counts: null }));
    expect(within(dialog).queryByRole("group", { name: "Solo al party" })).toBeNull();
    await userEvent.type(within(dialog).getByLabelText("Adulti"), "60");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva" }));
    expect(mocks.setEstimateAction).toHaveBeenCalledWith({
      source: "manual",
      manual: { adults: 60, children: 0, infants: 0 },
    });
  });
});

describe("party price in 'Costi a confronto' and 'Confronta 2' (AC15)", () => {
  const party = (euro: number | null): PerPersonPrices => ({
    adultCents: euro === null ? null : euro * 100,
    childCents: null,
    infantCents: null,
  });
  const a = option("a", "Villa Alta", {
    pricePerPerson: adults(95),
    partyPricePerPerson: party(40),
  });
  const b = option("b", "Villa Bassa", {
    pricePerPerson: adults(40),
    partyPricePerPerson: party(95),
  });
  const plain = (text: string | null | undefined) => (text ?? "").replaceAll(NBSP, " ");

  it("shows 'Prezzo adulti € 95 · Prezzo party € 40' and orders by the true totals", () => {
    render(<CostCompare options={[a, b]} context={partyCtx()} {...NAMES} />);
    const box = screen.getByTestId("cost-compare");
    // a: 90 × 95 + 30 × 40 = 9.750; b: 90 × 40 + 30 × 95 = 6.450 (cheapest first)
    expect(
      within(box)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Villa Bassa", "Villa Alta"]);
    expect(within(box).getByText("€ 6.450")).toBeTruthy();
    expect(within(box).getByText("€ 9.750")).toBeTruthy();
    expect(plain(within(box).getByText(/Prezzo adulti € 95/).textContent)).toBe(
      "Prezzo adulti € 95 · Prezzo party € 40",
    );
    expect(screen.getByText(/per 92 persone \+ 30 solo al party/)).toBeTruthy();
  });

  it("an incomplete option says which price is missing", () => {
    const noParty = option("c", "Casale", { pricePerPerson: adults(60) });
    const noMain = option("d", "Cascina", { partyPricePerPerson: party(30) });
    const none = option("e", "Mulino", { costItems: [HALL] });
    render(<CostCompare options={[noParty, noMain, none]} context={partyCtx()} {...NAMES} />);
    expect(screen.getByText("Manca il prezzo party")).toBeTruthy();
    expect(screen.getByText("Manca il prezzo a persona")).toBeTruthy();
    expect(screen.getByText("Mancano il prezzo a persona e il prezzo party")).toBeTruthy();
  });

  it("with 0 party people the list reads as before and the party price is not shown below partyReady", () => {
    render(<CostCompare options={[a, b]} context={ctx()} {...NAMES} />);
    expect(screen.queryByText(/Prezzo party/)).toBeNull();
    expect(screen.getByText("Prezzo adulti € 95")).toBeTruthy();
  });

  it("'Confronta 2': a 'Prezzo party' row with the rule for the empty ones, '—' when missing", () => {
    const bare = option("c", "Casale", { pricePerPerson: adults(60) });
    render(
      <CompareOptions
        a={a}
        b={bare}
        type="location"
        reference={null}
        context={partyCtx()}
        onClose={vi.fn()}
      />,
    );
    const row = screen.getByRole("rowheader", { name: "Prezzo party" }).closest("tr")!;
    const cells = within(row).getAllByRole("cell");
    expect(plain(cells[0]!.textContent)).toBe(
      "Adulti € 40 · Bambini come gli adulti · Neonati gratis",
    );
    expect(cells[1]!.textContent).toBe("—");
    const total = screen.getByRole("rowheader", { name: "Totale stimato" }).closest("tr")!;
    expect(within(total).getByText("€ 9.750")).toBeTruthy();
    expect(within(total).getByText("Incompleta: manca il prezzo party")).toBeTruthy();
  });

  it("'Confronta 2' has no party row below partyReady", () => {
    render(
      <CompareOptions
        a={a}
        b={b}
        type="location"
        reference={null}
        context={ctx()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole("rowheader", { name: "Prezzo party" })).toBeNull();
  });

  it("the card of an option shows the total with its party part", () => {
    render(
      <ul>
        <OptionCard option={a} costs={{ ...NAMES, context: partyCtx() }} />
      </ul>,
    );
    expect(plain(screen.getByTestId("estimate-summary").firstElementChild?.textContent)).toBe(
      "€ 9.750",
    );
  });
});

// FEAT-2026-017 (R-17, AC4, AC6, PO-21): a cost "A persona" € 5 (children € 3) that also counts the
// party-only people. Main 70 adults × 5 + 20 children × 3 = € 410; party 30 adults × 5 = € 150.
describe("a cost that also counts the party-only people (R-17)", () => {
  const lit = item({
    id: "conf",
    name: "Confettata",
    kind: "per_person",
    amountCents: 500,
    childAmountCents: 300,
    alsoParty: true,
  });
  const off = item({ ...lit, alsoParty: undefined } as PersonCostItem);
  const plain = (text: string | null | undefined) => (text ?? "").replaceAll(NBSP, " ");
  const withParty = (items: CostItem[], context = partyCtx()) =>
    render(
      <EstimateSummary
        prices={adults(95)}
        partyPrices={adults(40)}
        items={items}
        context={context}
        {...NAMES}
      />,
    );
  const noParty = partyCtx({
    counts: {
      guestList: { adult: 80, child: 10, infant: 2 },
      yes: { adult: 40, child: 0, infant: 0 },
      guestListParty: ZERO,
      yesParty: ZERO,
    },
  });

  it("the total adds the party part and the breakdown row reads it (AC4)", () => {
    withParty([lit]);
    // 9.750 + 410 + 150
    expect(plain(headline())).toBe("Totale stimato € 10.310");
    const details = screen.getByTestId("cost-breakdown");
    expect(
      within(details).getByText(
        (_, el) =>
          el?.tagName === "LI" &&
          plain(el.textContent) ===
            "Confettata · 92 persone a tutto + 30 solo al party: 70 adulti × € 5 + 20 bambini × € 3 + 30 adulti party × € 5 = € 560",
      ),
    ).toBeTruthy();
    expect(within(details).getByText("Totale stimato € 10.310")).toBeTruthy();
  });

  it("switched off it is the estimate of today", () => {
    withParty([off]);
    expect(plain(headline())).toBe("Totale stimato € 10.160");
    expect(screen.getByTestId("cost-breakdown").textContent).not.toMatch(/party ×/);
  });

  it("the extra 'Solo se lo vuoi' stays out of the total and in 'Con gli extra a scelta'", () => {
    withParty([{ ...lit, included: false } as PersonCostItem]);
    expect(plain(headline())).toBe("Totale stimato € 9.750");
    expect(screen.getByText(/Con gli extra a scelta/)).toBeTruthy();
  });

  it("with 0 party people (the switch is still usable) every text is as if it were off", () => {
    const on = withParty([lit], noParty);
    const onText = on.container.textContent;
    on.unmount();
    const none = withParty([off], noParty);
    expect(onText).toBe(none.container.textContent);
  });

  it("with 'Numero non disponibile' the state and the text do not change (PO-21)", () => {
    const unavailable = partyCtx({ counts: null });
    const on = withParty([lit], unavailable);
    expect(screen.getByTestId("estimate-summary").getAttribute("data-state")).toBe("unavailable");
    const onText = on.container.textContent;
    on.unmount();
    const none = withParty([off], unavailable);
    expect(onText).toBe(none.container.textContent);
    expect(screen.getByText("Numero non disponibile")).toBeTruthy();
  });

  it("'Costi a confronto' orders by the total with the party part, 'Confronta 2' and the card read it", () => {
    const withLit = option("a", "Villa Alta", {
      pricePerPerson: adults(95),
      partyPricePerPerson: adults(40),
      costItems: [lit],
    });
    const plainOne = option("b", "Villa Bassa", {
      pricePerPerson: adults(95),
      partyPricePerPerson: adults(40),
      costItems: [off],
    });
    render(<CostCompare options={[withLit, plainOne]} context={partyCtx()} {...NAMES} />);
    const box = screen.getByTestId("cost-compare");
    expect(
      within(box)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Villa Bassa", "Villa Alta"]);
    expect(within(box).getByText("€ 10.310")).toBeTruthy();
    expect(within(box).getByText("€ 10.160")).toBeTruthy();
    cleanup();

    render(
      <CompareOptions
        a={withLit}
        b={plainOne}
        type="location"
        reference={null}
        context={partyCtx()}
        onClose={vi.fn()}
      />,
    );
    const row = screen.getByRole("rowheader", { name: "Altri costi" }).closest("tr")!;
    const cells = within(row).getAllByRole("cell");
    expect(plain(cells[0]!.textContent)).toBe(
      "Confettata € 5 a persona (bambini € 3, anche solo al party)",
    );
    expect(plain(cells[1]!.textContent)).toBe("Confettata € 5 a persona (bambini € 3)");
    const total = screen.getByRole("rowheader", { name: "Totale stimato" }).closest("tr")!;
    expect(within(total).getByText("€ 10.310")).toBeTruthy();
    cleanup();

    render(
      <ul>
        <OptionCard option={withLit} costs={{ ...NAMES, context: partyCtx() }} />
      </ul>,
    );
    expect(plain(screen.getByTestId("estimate-summary").firstElementChild?.textContent)).toBe(
      "€ 10.310",
    );
  });
});

describe("DecisionDetail wired with location costs", () => {
  const setting = {
    source: "rsvp_yes" as const,
    manualAdults: null,
    manualChildren: null,
    manualInfants: null,
    updatedBy: "u",
  };
  function view(): DecisionDetailView {
    return {
      id: "d-loc",
      weddingId: "w",
      key: "location",
      type: "location",
      question: "Dove vi sposate?",
      status: "open",
      state: "open",
      version: 1,
      chosenOptionId: null,
      chosenAt: null,
      chosenByName: null,
      options: [
        option("a", "Villa Piccola", { pricePerPerson: adults(50) }),
        option("b", "Villa Vuota"),
      ],
      events: [],
      reference: null,
      manualReferenceId: null,
      changedCounts: {},
      locationChoices: [],
      locationCosts: {
        context: ctx({ setting }),
        links: [],
        categories: [],
        estimateWriterName: "Jolanda",
      },
      partnerName: "Jolanda",
      meName: "Tito",
    };
  }

  it("offers the chosen location as a supplier beside 'Porta in Soldi' (AC5)", () => {
    const v = view();
    v.status = "taken";
    v.chosenOptionId = "a";
    v.options = [option("a", "Villa Piccola", { status: "chosen", pricePerPerson: adults(50) })];
    v.locationCosts = { ...v.locationCosts!, suppliers: { canWrite: true, links: [] } };
    render(<DecisionDetail view={v} />);
    const link = screen.getByRole("link", { name: "Aggiungi come fornitore" });
    expect(link.getAttribute("href")).toBe("/budget/fornitori?location=a");
    expect(link.parentElement).toBe(
      screen.getByRole("button", { name: "Porta in Soldi" }).parentElement,
    );
  });

  it("shows Costi a confronto above the cards, the card rows, the writer, and 'Aggiungi i costi' opens the sheet", async () => {
    render(<DecisionDetail view={view()} />);
    const compare = screen.getByTestId("cost-compare");
    const card = screen.getByTestId("option-a");
    expect(compare.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(card).getByText("Totale stimato")).toBeTruthy();
    expect(within(card).getByText("€ 2.000")).toBeTruthy(); // 40 yes × € 50
    const empty = screen.getByTestId("option-b");
    // "Cambiato da" reaches the card's dialog
    await userEvent.click(within(card).getByRole("button", { name: /Cambia/ }));
    expect(within(await screen.findByRole("dialog")).getByText("Cambiato da Jolanda")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    await userEvent.click(within(empty).getByRole("button", { name: "Aggiungi i costi" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getAllByText("Costi").length).toBeGreaterThan(0);
  });

  it("with the party part: the card and 'Costi a confronto' read the party price and people (AC15)", () => {
    const v = view();
    v.options = [
      option("a", "Villa Piccola", {
        pricePerPerson: adults(95),
        partyPricePerPerson: adults(40),
      }),
      option("b", "Villa Vuota"),
    ];
    v.locationCosts = { ...v.locationCosts!, context: partyCtx() };
    render(<DecisionDetail view={v} />);
    const card = screen.getByTestId("option-a");
    expect(within(card).getByText("€ 9.750")).toBeTruthy(); // 90 × 95 + 30 × 40
    expect((screen.getByTestId("cost-compare").textContent ?? "").replaceAll(NBSP, " ")).toContain(
      "Prezzo adulti € 95 · Prezzo party € 40",
    );
    expect(within(card).getByText(/per 92 persone \+ 30 solo al party/)).toBeTruthy();
  });
});

// FEAT-2026-015: the operators. 80 adults + 10 children at € 95 = € 8.550, 5 operators × € 35 = € 175.
describe("operators in the location views (AC1, AC6-AC10, AC12)", () => {
  const opsCtx = (over: Partial<EstimateContext> = {}): EstimateContext =>
    ctx({ operatorsReady: true, operators: 5, ...over });
  const plain = (text: string | null | undefined) => (text ?? "").replaceAll(NBSP, " ");
  const priced = (cents: number | null): Partial<OptionView> => ({
    pricePerPerson: adults(95),
    operatorPriceCents: cents,
  });

  it("the card total and the people line carry the operators: '· 5 operatori'", () => {
    render(
      <EstimateSummary
        prices={adults(95)}
        operatorPriceCents={3500}
        items={[]}
        context={opsCtx()}
        {...NAMES}
      />,
    );
    expect(plain(headline())).toBe("Totale stimato € 8.725");
    expect(screen.getByText(/per 92 persone · 5 operatori/)).toBeTruthy();
    // "Mostra il calcolo": the operators row adds up to the total
    expect(plain(screen.getByText(/^Operatori · /).textContent)).toBe(
      "Operatori · 5 × € 35 = € 175",
    );
  });

  it("price 0 is free: the row says 'gratis' and the total is as without operators", () => {
    render(
      <EstimateSummary
        prices={adults(95)}
        operatorPriceCents={0}
        items={[]}
        context={opsCtx()}
        {...NAMES}
      />,
    );
    expect(plain(headline())).toBe("Totale stimato € 8.550");
    expect(plain(screen.getByText(/^Operatori · /).textContent)).toBe(
      "Operatori · 5 × gratis = € 0",
    );
  });

  it("an empty price with counted operators is incomplete, alone and combined (AC7)", () => {
    const { unmount } = render(
      <EstimateSummary prices={adults(95)} items={[]} context={opsCtx()} {...NAMES} />,
    );
    expect(headline()).toBe("Incompleta: manca il prezzo operatori");
    expect(screen.getByText(/per 92 persone · 5 operatori/)).toBeTruthy();
    unmount();
    render(<EstimateSummary prices={NO_PRICES} items={[HALL]} context={opsCtx()} {...NAMES} />);
    expect(headline()).toBe("Incompleta: mancano il prezzo a persona e il prezzo operatori");
  });

  it("0 people: the explanation stays and the operators row is still in the calculation", () => {
    render(
      <EstimateSummary
        prices={adults(95)}
        operatorPriceCents={3500}
        items={[]}
        context={opsCtx({
          setting: {
            source: "manual",
            manualAdults: 0,
            manualChildren: 0,
            manualInfants: 0,
            updatedBy: "u",
          },
        })}
        {...NAMES}
      />,
    );
    expect(screen.getByText(/Nessuna persona nel numero scelto/)).toBeTruthy();
    expect(plain(screen.getByText(/^Operatori · /).textContent)).toBe(
      "Operatori · 5 × € 35 = € 175",
    );
  });

  it("without counted operators the card is exactly as today (BR3)", () => {
    render(
      <EstimateSummary
        prices={adults(95)}
        operatorPriceCents={3500}
        items={[]}
        context={opsCtx({ operators: 0 })}
        {...NAMES}
      />,
    );
    expect(plain(headline())).toBe("Totale stimato € 8.550");
    expect(screen.queryByText(/operator/i)).toBeNull();
  });

  it("below operatorsReady everything about operators is hidden and the total is as before (AC12)", () => {
    render(
      <EstimateSummary
        prices={adults(95)}
        operatorPriceCents={3500}
        items={[]}
        context={ctx({ operators: 5 })}
        {...NAMES}
      />,
    );
    expect(plain(headline())).toBe("Totale stimato € 8.550");
    expect(screen.queryByText(/operator/i)).toBeNull();
  });

  it("'Costi a confronto': 'Prezzo operatori € 35' next to the prices, and the incomplete reason", () => {
    const a = option("a", "Villa Alta", priced(3500));
    const b = option("b", "Villa Bassa", priced(null));
    render(<CostCompare options={[a, b]} context={opsCtx()} {...NAMES} />);
    const box = screen.getByTestId("cost-compare");
    expect(plain(within(box).getByText(/Prezzo adulti € 95/).textContent)).toBe(
      "Prezzo adulti € 95 · Prezzo operatori € 35",
    );
    expect(within(box).getByText("€ 8.725")).toBeTruthy();
    expect(within(box).getAllByText("Incompleta")).toHaveLength(2); // the group and the row
    expect(within(box).getByText("Manca il prezzo operatori")).toBeTruthy();
    expect(screen.getByText(/per 92 persone · 5 operatori/)).toBeTruthy();
  });

  it("'Costi a confronto' has no operators below operatorsReady", () => {
    const a = option("a", "Villa Alta", priced(3500));
    render(<CostCompare options={[a]} context={ctx({ operators: 5 })} {...NAMES} />);
    expect(screen.queryByText(/Prezzo operatori/)).toBeNull();
    expect(screen.getByText("€ 8.550")).toBeTruthy();
  });

  it("'Confronta 2': a 'Prezzo operatori' row, 'Gratis' for 0 and '—' when empty", () => {
    const a = option("a", "Villa Alta", priced(0));
    const b = option("b", "Villa Bassa", priced(null));
    render(
      <CompareOptions
        a={a}
        b={b}
        type="location"
        reference={null}
        context={opsCtx()}
        onClose={vi.fn()}
      />,
    );
    const row = screen.getByRole("rowheader", { name: "Prezzo operatori" }).closest("tr")!;
    const cells = within(row).getAllByRole("cell");
    expect(plain(cells[0]!.textContent)).toBe("Gratis");
    expect(cells[1]!.textContent).toBe("—");
    const total = screen.getByRole("rowheader", { name: "Totale stimato" }).closest("tr")!;
    expect(within(total).getByText("Incompleta: manca il prezzo operatori")).toBeTruthy();
  });

  it("'Confronta 2' has no operators row below operatorsReady", () => {
    const a = option("a", "Villa Alta", priced(3500));
    const b = option("b", "Villa Bassa", priced(3500));
    render(
      <CompareOptions
        a={a}
        b={b}
        type="location"
        reference={null}
        context={ctx({ operators: 5 })}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole("rowheader", { name: "Prezzo operatori" })).toBeNull();
  });
});

describe("OperatorsSummary in Scelte (AC5, DES-P9)", () => {
  const SUPPLIERS = [
    { supplierId: "s1", name: "Foto Rossi", roles: ["Fotografo", "Aiuto fotografo"] },
    { supplierId: "s2", name: "Musica Verdi", roles: ["DJ"] },
  ];
  function view(
    operators: OperatorsSummaryData | undefined,
    context = ctx({ operatorsReady: true, operators: 3 }),
  ): DecisionDetailView {
    return {
      id: "d-loc",
      weddingId: "w",
      key: "location",
      type: "location",
      question: "Dove vi sposate?",
      status: "open",
      state: "open",
      version: 1,
      chosenOptionId: null,
      chosenAt: null,
      chosenByName: null,
      options: [option("a", "Villa Piccola", { pricePerPerson: adults(50) })],
      events: [],
      reference: null,
      manualReferenceId: null,
      changedCounts: {},
      locationChoices: [],
      locationCosts: {
        context,
        links: [],
        categories: [],
        estimateWriterName: null,
        ...(operators ? { operators } : {}),
      },
      partnerName: "Jolanda",
      meName: "Tito",
    };
  }

  it("with budget/read: the count on the people line, the roles beneath it, the link, read-only", () => {
    render(<DecisionDetail view={view({ count: 3, bySupplier: SUPPLIERS })} />);
    const box = screen.getByTestId("operators-summary");
    // next to the people count, inside "Costi a confronto", not a card of its own (DES-V3)
    const compare = screen.getByTestId("cost-compare");
    expect(compare.contains(box)).toBe(true);
    const people = within(compare).getByText(/per 92 persone · 3 operatori/);
    expect(people.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(box).getByText("Foto Rossi").parentElement?.textContent).toBe(
      "Foto Rossi: Fotografo, Aiuto fotografo",
    );
    expect(within(box).getByText("Musica Verdi").parentElement?.textContent).toBe(
      "Musica Verdi: DJ",
    );
    const link = within(box).getByRole("link", { name: "Modifica nei Costi stimati" });
    expect(link.getAttribute("href")).toBe("/budget/costi");
    expect(within(box).queryByRole("button")).toBeNull();
    expect(within(box).queryByRole("textbox")).toBeNull();
  });

  it("without budget/read: only the number on the people line, no list and no link", () => {
    render(<DecisionDetail view={view({ count: 3, bySupplier: null })} />);
    expect(screen.queryByTestId("operators-summary")).toBeNull();
    expect(
      within(screen.getByTestId("cost-compare")).getByText(/per 92 persone · 3 operatori/),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Modifica nei Costi stimati" })).toBeNull();
  });

  it("a single operator reads in the singular on the people line", () => {
    render(
      <DecisionDetail
        view={view(
          { count: 1, bySupplier: SUPPLIERS.slice(1) },
          ctx({ operatorsReady: true, operators: 1 }),
        )}
      />,
    );
    expect(screen.getByText(/per 92 persone · 1 operatore$/)).toBeTruthy();
  });

  it("a long list is short: 3 roles per supplier then 'e altri N', 5 suppliers then 'e altri N fornitori' (DES-V2)", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      supplierId: `s${i}`,
      name: `Fornitore ${i + 1}`,
      roles: i === 0 ? Array.from({ length: 99 }, (_, r) => `Ruolo ${r + 1}`) : ["DJ"],
    }));
    render(<DecisionDetail view={view({ count: 105, bySupplier: many })} />);
    const box = screen.getByTestId("operators-summary");
    expect(within(box).getAllByRole("listitem")).toHaveLength(6);
    expect(within(box).getByText("Fornitore 1").parentElement?.textContent).toBe(
      "Fornitore 1: Ruolo 1, Ruolo 2, Ruolo 3 e altri 96",
    );
    expect(within(box).queryByText("Fornitore 6")).toBeNull();
    expect(within(box).getByText("e altri 2 fornitori")).toBeTruthy();
    expect(within(box).queryByText(/Ruolo 4,/)).toBeNull();
  });

  it("0 counted operators or a schema that is not ready: no summary at all", () => {
    const { unmount } = render(<DecisionDetail view={view(undefined)} />);
    expect(screen.queryByTestId("operators-summary")).toBeNull();
    unmount();
    render(<DecisionDetail view={view(undefined, ctx())} />);
    expect(screen.queryByTestId("operators-summary")).toBeNull();
    expect(screen.queryByText(/operator/i)).toBeNull();
  });

  it("the cards carry the price: the chosen-style total counts the operators", () => {
    const v = view({ count: 3, bySupplier: null });
    v.options = [
      option("a", "Villa Piccola", { pricePerPerson: adults(50), operatorPriceCents: 2000 }),
    ];
    render(<DecisionDetail view={v} />);
    // Guest list: 90 paying people × € 50 + 3 operators × € 20 = € 4.560
    expect(within(screen.getByTestId("option-a")).getByText("€ 4.560")).toBeTruthy();
    expect(
      within(screen.getByTestId("option-a")).getByText(/per 92 persone · 3 operatori/),
    ).toBeTruthy();
  });
});
