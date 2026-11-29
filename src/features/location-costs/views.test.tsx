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
vi.mock("./actions", () => ({ setEstimateAction: mocks.setEstimateAction }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import type { CostItem, PerPersonPrices } from "@/domain/location-costs";
import { CompareOptions } from "@/features/decisions/CompareOptions";
import { OptionCard } from "@/features/decisions/OptionCard";
import type { OptionView } from "@/features/decisions/types";
import { CostCompare } from "./CostCompare";
import { EstimateSummary } from "./EstimateSummary";
import type { EstimateContext } from "./types";

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

const NAMES = { partnerName: "Jessica", meName: "Tony" };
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

const item = (over: Partial<CostItem> & Pick<CostItem, "id" | "name">): CostItem => ({
  kind: "one_off",
  amountCents: 0,
  childAmountCents: null,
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
const headline = () => screen.getByTestId("estimate-summary").firstElementChild?.textContent;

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
        "Nessuna persona nel numero scelto: conta solo ciò che si paga una volta sola.",
      ),
    ).toBeTruthy();
    expect(headline()).toBe("Totale stimato € 2.000");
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

  it("the live variant is a polite status", () => {
    render(<EstimateSummary live prices={adults(95)} items={[]} context={ctx()} {...NAMES} />);
    expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite");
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
});

describe("GuestCountDialog through 'Cambia'", () => {
  async function openDialog(context = ctx(), writerName: string | null = null) {
    summary(adults(95), [], context, { writerName });
    const cambia = screen.getByRole("button", { name: /Cambia/ });
    await userEvent.click(cambia);
    return { cambia, dialog: await screen.findByRole("dialog", { name: "Per quante persone?" }) };
  }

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
    expect(within(dialog).getByText("Vale per tutte le location e per Jessica.")).toBeTruthy();
  });

  it("shows 'Cambiato da {nome}'", async () => {
    const setting = {
      source: "rsvp_yes" as const,
      manualAdults: null,
      manualChildren: null,
      manualInfants: null,
      updatedBy: "u",
    };
    const { dialog } = await openDialog(ctx({ setting }), "Jessica");
    expect(within(dialog).getByText("Cambiato da Jessica")).toBeTruthy();
    expect(within(dialog).queryByText(/\(predefinita\)/)).toBeNull();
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
      .getAllByRole("heading", { level: 3 })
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
    expect(screen.getByText("Una volta sola € 2.000")).toBeTruthy();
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

  it("with the number unreadable says 'Numero non disponibile' for each", () => {
    renderCompare([cheap, dear], ctx({ counts: null }));
    expect(screen.getAllByText("Numero non disponibile").length).toBeGreaterThanOrEqual(2);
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
