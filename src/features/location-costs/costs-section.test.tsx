// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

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

import { OptionFormSheet, type OptionFormApi } from "@/features/decisions/OptionFormSheet";
import type { OptionView } from "@/features/decisions/types";
import {
  liveTotalText,
  parseCosts,
  newCostRow,
  newUuid,
  costsToFormState,
  lenientCosts,
  EMPTY_COSTS,
  type CostsFormState,
} from "./cost-form";
import { estimate, type PerPersonPrices } from "@/domain/location-costs";
import { NBSP } from "@/lib/money";
import { CostsSection } from "./CostsSection";
import type { EstimateContext } from "./types";

afterEach(() => cleanup());

const ID_1 = "11111111-1111-4111-8111-111111111111";
const ID_2 = "22222222-2222-4222-8222-222222222222";
const ID_3 = "33333333-3333-4333-8333-333333333333";

const CONTEXT: EstimateContext = {
  setting: {
    source: "manual",
    manualAdults: 80,
    manualChildren: 10,
    manualInfants: 2,
    updatedBy: null,
  },
  counts: null,
  band: null,
  writesReady: true,
};

function option(overrides: Partial<OptionView> = {}): OptionView {
  return {
    id: "loc-a",
    title: "Villa X",
    comune: null,
    link: null,
    notes: null,
    pros: [],
    cons: [],
    pricePerPerson: { adultCents: 9500, childCents: null, infantCents: 0 },
    costItems: [
      {
        id: ID_1,
        name: "Open bar",
        kind: "per_person",
        amountCents: 1000,
        childAmountCents: 500,
        included: true,
      },
      {
        id: ID_2,
        name: "Affitto sala",
        kind: "one_off",
        amountCents: 200000,
        childAmountCents: null,
        included: true,
      },
      {
        id: ID_3,
        name: "Fuochi",
        kind: "one_off",
        amountCents: 150000,
        childAmountCents: null,
        included: false,
      },
    ],
    status: "candidate",
    version: 2,
    scenario: null,
    reactions: [],
    ...overrides,
  };
}

function api(overrides: Partial<OptionFormApi> = {}): OptionFormApi {
  return {
    addOption: vi.fn().mockResolvedValue({ ok: true, data: { optionId: "n" } }),
    updateOption: vi.fn().mockResolvedValue({ ok: true, data: { version: 3 } }),
    updateScenario: vi.fn().mockResolvedValue({ ok: true, data: { version: 5 } }),
    ...overrides,
  };
}

function renderSheet(props: Partial<React.ComponentProps<typeof OptionFormSheet>> = {}) {
  const merged: React.ComponentProps<typeof OptionFormSheet> = {
    open: true,
    onOpenChange: vi.fn(),
    decision: { id: "d-loc", type: "location", status: "open" },
    option: option(),
    locationChoices: [],
    costContext: CONTEXT,
    partnerName: "Jolanda",
    api: api(),
    onSaved: vi.fn(),
    onStale: vi.fn(),
    ...props,
  };
  render(<OptionFormSheet {...merged} />);
  return merged;
}

function Harness({ initial }: { initial: CostsFormState }) {
  const [state, setState] = useState(initial);
  return (
    <CostsSection
      state={state}
      onChange={setState}
      errors={{ prices: {}, rows: {} }}
      renderTotal={(live) => <p>{`righe contate: ${live.items.length}`}</p>}
      liveText={(live) => `righe contate: ${live.items.length}`}
    />
  );
}

const rowsOf = (n: number): CostsFormState => ({
  ...EMPTY_COSTS,
  rows: Array.from({ length: n }, (_, i) => ({
    ...newCostRow(),
    name: `Costo ${i + 1}`,
    kind: "one_off" as const,
    amount: "10",
  })),
});

describe("parseCosts", () => {
  it("builds the stored shape with keys in declared order and the amounts in cents", () => {
    const parsed = parseCosts({
      adult: "95,50",
      child: "",
      infant: "0",
      rows: [
        {
          id: ID_1,
          name: "  Open bar ",
          kind: "per_person",
          amount: "10",
          childAmount: "5",
          quantity: "",
          included: true,
          alsoParty: false,
        },
        {
          id: ID_2,
          name: "Sala",
          kind: "one_off",
          amount: "2.000",
          childAmount: "7",
          quantity: "",
          included: false,
          alsoParty: false,
        },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(JSON.stringify(parsed.prices)).toBe(
      '{"adultCents":9550,"childCents":null,"infantCents":0}',
    );
    expect(JSON.stringify(parsed.items[0])).toBe(
      `{"id":"${ID_1}","name":"Open bar","kind":"per_person","amountCents":1000,"childAmountCents":500,"included":true}`,
    );
    // The child amount of a one-off is never kept.
    expect(parsed.items[1]?.childAmountCents).toBeNull();
  });

  it("reports an error per row and field", () => {
    const parsed = parseCosts({
      ...EMPTY_COSTS,
      adult: "abc",
      rows: [
        {
          id: ID_1,
          name: " ",
          kind: "",
          amount: "",
          childAmount: "",
          quantity: "",
          included: true,
          alsoParty: false,
        },
      ],
    });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors.prices.adult).toMatch(/importo in euro/);
    expect(parsed.errors.rows[ID_1]).toMatchObject({
      name: "Scrivi il nome del costo",
      kind: "Scegli come si paga",
    });
    expect(parsed.errors.rows[ID_1]?.amount).toMatch(/importo in euro/);
  });

  const unitRow = (quantity: string, amount = "40"): CostsFormState => ({
    ...EMPTY_COSTS,
    rows: [
      {
        id: ID_1,
        name: "Ospiti solo al party",
        kind: "per_unit",
        amount,
        childAmount: "9",
        quantity,
        included: true,
        alsoParty: false,
      },
    ],
  });

  it("'A quantità': stored with quantity, child amount null; 0, 9999 and price 0 are valid", () => {
    const parsed = parseCosts(unitRow("30"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(JSON.stringify(parsed.items[0])).toBe(
      `{"id":"${ID_1}","name":"Ospiti solo al party","kind":"per_unit","amountCents":4000,"childAmountCents":null,"quantity":30,"included":true}`,
    );
    for (const ok of [unitRow("0"), unitRow("9999"), unitRow("5", "0")]) {
      expect(parseCosts(ok).ok).toBe(true);
    }
  });

  it("'A quantità': the quantity errors of the design copy", () => {
    const message = (q: string) => {
      const parsed = parseCosts(unitRow(q));
      return parsed.ok ? null : parsed.errors.rows[ID_1]?.quantity;
    };
    expect(message("")).toBe("Scrivi la quantità, ad esempio 30.");
    for (const bad of ["3,5", "3.5", "-1", "10000", "abc"]) {
      expect(message(bad)).toBe("La quantità è un numero intero da 0 a 9999.");
    }
    const noPrice = parseCosts(unitRow("3", ""));
    expect(noPrice.ok).toBe(false);
  });

  it("a stray quantity text on another kind is never stored (no quantity key)", () => {
    const parsed = parseCosts({
      ...unitRow("30"),
      rows: [{ ...unitRow("30").rows[0]!, kind: "one_off", quantity: "30" }],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect("quantity" in parsed.items[0]!).toBe(false);
  });
});

describe("CostsSection", () => {
  it("add moves the focus to the new Nome; delete moves it to the next row, then to 'Aggiungi un costo'", async () => {
    const user = userEvent.setup();
    render(<Harness initial={rowsOf(2)} />);
    const add = screen.getByRole("button", { name: "Aggiungi un costo" });
    await user.click(add);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    const names = screen.getAllByLabelText("Nome");
    expect(document.activeElement).toBe(names[2]);

    await user.click(screen.getByRole("button", { name: "Elimina Costo 1" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(document.activeElement).toBe(screen.getAllByLabelText("Nome")[0]);
    expect((document.activeElement as HTMLInputElement).value).toBe("Costo 2");
    expect(screen.getByTestId("cost-announcer").textContent).toBe("Costo eliminato");

    await user.click(screen.getByRole("button", { name: "Elimina Costo 2" }));
    await user.click(screen.getByRole("button", { name: "Elimina costo 1" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Aggiungi un costo" }));
    expect(screen.getByText(/Nessun altro costo/)).toBeTruthy();
  });

  it("every cost is a list item named 'Costo N: nome'", () => {
    render(<Harness initial={rowsOf(2)} />);
    expect(screen.getByRole("listitem", { name: "Costo 2: Costo 2" })).toBeTruthy();
  });

  it("stops at 30 costs with a counter and the limit message", async () => {
    const user = userEvent.setup();
    render(<Harness initial={rowsOf(29)} />);
    expect(screen.getByTestId("cost-counter").textContent).toBe("29 di 30 costi");
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    expect(screen.getByTestId("cost-counter").textContent).toBe("30 di 30 costi");
    expect(screen.getByText("Hai raggiunto il massimo di 30 costi")).toBeTruthy();
    const add = screen.getByRole("button", { name: "Aggiungi un costo" });
    expect(add.getAttribute("aria-disabled")).toBe("true");
    await user.click(add);
    expect(screen.getAllByRole("listitem")).toHaveLength(30);
  });

  it("'Importo bambini' and its note exist only for 'A persona'; a type is never preselected", async () => {
    const user = userEvent.setup();
    render(<Harness initial={EMPTY_COSTS} />);
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    const item = screen.getByRole("listitem");
    expect(
      within(item)
        .getAllByRole("radio")
        .every((r) => r.getAttribute("aria-checked") === "false"),
    ).toBe(true);
    expect(within(item).queryByLabelText("Importo bambini")).toBeNull();

    await user.click(within(item).getByRole("radio", { name: "A persona" }));
    expect(within(item).getByLabelText("Importo bambini")).toBeTruthy();
    expect(within(item).getByText("Conta adulti e bambini, non i neonati.")).toBeTruthy();
    expect(within(item).getAllByText("Vuoto: come gli adulti").length).toBeGreaterThan(0);

    await user.click(within(item).getByRole("radio", { name: "Una volta sola" }));
    expect(within(item).queryByLabelText("Importo bambini")).toBeNull();
    expect(within(item).queryByText("Conta adulti e bambini, non i neonati.")).toBeNull();
  });

  it("'A quantità': third radio, Prezzo unitario + Quantità (numeric), live row, note, no child amount", async () => {
    const user = userEvent.setup();
    render(<Harness initial={EMPTY_COSTS} />);
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    const item = screen.getByRole("listitem");
    expect(
      within(item)
        .getAllByRole("radio")
        .map((r) => r.getAttribute("aria-checked")),
    ).toEqual(["false", "false", "false"]);
    expect(within(item).queryByLabelText("Quantità")).toBeNull();
    await user.click(within(item).getByRole("radio", { name: "A quantità" }));

    expect(within(item).queryByLabelText("Importo bambini")).toBeNull();
    expect(within(item).queryByLabelText("Importo")).toBeNull();
    const quantity = within(item).getByLabelText("Quantità");
    expect(quantity.getAttribute("inputmode")).toBe("numeric");
    expect(quantity.getAttribute("autocomplete")).toBe("off");
    expect(within(item).getByLabelText("Prezzo unitario")).toBeTruthy();
    expect(within(item).getByText("Per ogni unità, ad esempio 40")).toBeTruthy();
    expect(within(item).getByText("Un numero da 0 a 9999")).toBeTruthy();
    expect(within(item).getByText("Non cambia con il numero di persone.")).toBeTruthy();
    expect(within(item).queryByTestId("unit-row-total")).toBeNull();

    await user.type(within(item).getByLabelText("Prezzo unitario"), "40");
    await user.type(quantity, "30");
    const row = within(item).getByTestId("unit-row-total");
    expect(row.textContent).toBe(`30 × €${NBSP}40 = €${NBSP}1.200`);
    expect(row.closest("[aria-live]")).toBeNull();
  });

  it("changing the kind keeps only the new kind's fields; the price text stays", async () => {
    const user = userEvent.setup();
    render(<Harness initial={EMPTY_COSTS} />);
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    const item = screen.getByRole("listitem");
    await user.click(within(item).getByRole("radio", { name: "A persona" }));
    await user.type(within(item).getByLabelText("Importo"), "40");
    await user.type(within(item).getByLabelText("Importo bambini"), "20");

    await user.click(within(item).getByRole("radio", { name: "A quantità" }));
    expect((within(item).getByLabelText("Prezzo unitario") as HTMLInputElement).value).toBe(
      "40,00",
    );
    expect((within(item).getByLabelText("Quantità") as HTMLInputElement).value).toBe("");
    await user.type(within(item).getByLabelText("Quantità"), "30");

    await user.click(within(item).getByRole("radio", { name: "A persona" }));
    expect(within(item).queryByLabelText("Quantità")).toBeNull();
    expect((within(item).getByLabelText("Importo bambini") as HTMLInputElement).value).toBe("");
    await user.click(within(item).getByRole("radio", { name: "A quantità" }));
    expect((within(item).getByLabelText("Quantità") as HTMLInputElement).value).toBe("");

    await user.click(within(item).getByRole("radio", { name: "Una volta sola" }));
    expect(within(item).getByLabelText("Importo")).toBeTruthy();
    expect(within(item).queryByLabelText("Quantità")).toBeNull();
  });

  it("'Contalo nel totale' is on by default; off says 'Solo se lo vuoi' in text", async () => {
    const user = userEvent.setup();
    render(<Harness initial={EMPTY_COSTS} />);
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    const toggle = screen.getByRole("switch", { name: /Contalo nel totale/ });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText("Solo se lo vuoi")).toBeNull();
    await user.click(toggle);
    expect(screen.getByText("Solo se lo vuoi")).toBeTruthy();
  });

  it("the live total changes after a pause (not at every key) and is a polite status", async () => {
    vi.useFakeTimers();
    try {
      const row = { ...newCostRow(), name: "Sala", kind: "one_off" as const };
      render(<Harness initial={{ ...EMPTY_COSTS, rows: [row] }} />);
      const live = screen.getByTestId("live-total");
      expect(live.getAttribute("aria-live")).toBe("polite");
      expect(live.getAttribute("role")).toBe("status");
      const amount = screen.getByLabelText("Importo");
      fireEvent.change(amount, { target: { value: "10" } });
      act(() => {
        vi.advanceTimersByTime(500);
      });
      fireEvent.change(amount, { target: { value: "100" } });
      act(() => {
        vi.advanceTimersByTime(799);
      });
      // Each key restarts the pause: still nothing announced.
      expect(live.textContent).toBe("righe contate: 0");
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(live.textContent).toBe("righe contate: 1");

      // Blur announces at once.
      fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Sala 2" } });
      fireEvent.change(amount, { target: { value: "" } });
      fireEvent.blur(amount);
      expect(live.textContent).toBe("righe contate: 0");
    } finally {
      vi.useRealTimers();
    }
  });

  it("radio groups have a name and the 'Aggiungi un costo' button looks disabled at 30", () => {
    render(<Harness initial={rowsOf(30)} />);
    expect(screen.getAllByRole("radiogroup", { name: "Come si paga" })).toHaveLength(30);
    expect(screen.getByRole("button", { name: "Aggiungi un costo" }).className).toContain(
      "aria-disabled:opacity-50",
    );
  });
});

describe("liveTotalText (same content as the visible summary)", () => {
  const people = { adults: 80, children: 10, infants: 2 };
  const noParty = { adults: 0, children: 0, infants: 0 };
  const none: PerPersonPrices = { adultCents: null, childCents: null, infantCents: null };
  const hall = {
    id: ID_2,
    name: "Sala",
    kind: "one_off" as const,
    amountCents: 200000,
    childAmountCents: null,
    included: true,
  };
  const text = (prices: typeof none, items: (typeof hall)[], p: typeof people | null) =>
    liveTotalText(estimate(prices, none, items, p && { main: p, party: noParty }), p).replaceAll(
      NBSP,
      " ",
    );

  it("complete: total, people and extras", () => {
    const prices = { ...none, adultCents: 9500 };
    expect(text(prices, [hall, { ...hall, id: ID_3, included: false }], people)).toBe(
      "Totale stimato € 10.550 per 92 persone. Con gli extra a scelta: € 12.550",
    );
  });
  it("empty, unavailable, incomplete", () => {
    expect(text(none, [], people)).toBe("Costi da inserire");
    expect(text(none, [hall], null)).toBe("Numero non disponibile");
    expect(text(none, [hall], people)).toBe(
      "Incompleta: manca il prezzo a persona, per 92 persone",
    );
  });
  it("no people: the explanation, with the one-off total when there is one", () => {
    const zero = { adults: 0, children: 0, infants: 0 };
    expect(text({ ...none, adultCents: 9500 }, [], zero)).toBe(
      "Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero",
    );
    expect(text({ ...none, adultCents: 9500 }, [hall], zero)).toBe(
      "Totale stimato € 2.000. Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero",
    );
  });
  it("'A quantità' keeps 'per N persone' and, with no people, the new message plus the total", () => {
    const party = {
      id: ID_3,
      name: "Ospiti solo al party",
      kind: "per_unit" as const,
      amountCents: 4000,
      childAmountCents: null,
      quantity: 30,
      included: true,
    };
    const prices = { ...none, adultCents: 9500 };
    const live = (p: typeof people | null) =>
      liveTotalText(
        estimate(prices, none, [party], p && { main: p, party: noParty }),
        p,
      ).replaceAll(NBSP, " ");
    expect(live(people)).toBe("Totale stimato € 9.750 per 92 persone");
    const zero = { adults: 0, children: 0, infants: 0 };
    expect(live(zero)).toBe(
      "Totale stimato € 1.200. Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero",
    );
  });
});

describe("newUuid", () => {
  it("is a lowercase v4 uuid also without crypto.randomUUID (plain http)", () => {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      expect(newUuid()).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    } finally {
      Object.defineProperty(crypto, "randomUUID", { value: original, configurable: true });
    }
  });
});

describe("OptionFormSheet costs", () => {
  it("has a single Salva and sends prices and costs together in one write", async () => {
    const user = userEvent.setup();
    const props = renderSheet();
    expect(screen.getAllByRole("button", { name: "Salva" })).toHaveLength(1);
    expect(screen.queryByLabelText(/Costo indicativo/)).toBeNull();

    await user.clear(screen.getByLabelText("Adulti"));
    await user.type(screen.getByLabelText("Adulti"), "100");
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    const items = within(screen.getByTestId("cost-list")).getAllByRole("listitem");
    const fresh = items[items.length - 1]!;
    await user.type(within(fresh).getByLabelText("Nome"), " Torta ");
    await user.click(within(fresh).getByRole("radio", { name: "Una volta sola" }));
    await user.type(within(fresh).getByLabelText("Importo"), "300");
    await user.click(screen.getByRole("button", { name: "Salva" }));

    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(props.api.updateOption).mock.calls[0]![0].option;
    expect(sent.pricePerPerson).toEqual({ adultCents: 10000, childCents: null, infantCents: 0 });
    expect(sent.costItems).toHaveLength(4);
    const added = sent.costItems[3]!;
    expect(added).toMatchObject({
      name: "Torta",
      kind: "one_off",
      amountCents: 30000,
      childAmountCents: null,
      included: true,
    });
    expect(added.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(sent.costItems.slice(0, 3)).toEqual(option().costItems);
  });

  it("refuses Salva with an error per row, a summary alert and the focus on the first invalid field", async () => {
    const user = userEvent.setup();
    const props = renderSheet();
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(props.api.updateOption).not.toHaveBeenCalled();
    expect(screen.getByText("Scrivi il nome del costo")).toBeTruthy();
    expect(screen.getByText("Scegli come si paga")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/Controlla i campi/);
    const items = within(screen.getByTestId("cost-list")).getAllByRole("listitem");
    const name = within(items[items.length - 1]!).getByLabelText("Nome");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(name.getAttribute("aria-describedby")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(name));
  });

  it("shows the price hints and an invalid price blocks the save", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: null });
    expect(screen.getByText("Vuoto: come gli adulti")).toBeTruthy();
    expect(screen.getByText("Vuoto: gratis")).toBeTruthy();
    await user.type(screen.getByLabelText("Nome"), "Villa");
    await user.type(screen.getByLabelText("Adulti"), "abc");
    await user.click(screen.getByRole("button", { name: "Aggiungi" }));
    expect(props.api.addOption).not.toHaveBeenCalled();
    expect(screen.getAllByText(/Inserisci un importo in euro/).length).toBeGreaterThan(0);
  });

  it("shows the total for the chosen number of people", async () => {
    renderSheet();
    // 80 x 95 + 10 x 95 + 2 x 0 + (80 x 10 + 10 x 5) + 2.000 = 11.400; Fuochi (1.500) is an extra
    // Amounts may use a non-breaking space after the euro sign.
    const plain = (text: string | null) => (text ?? "").replaceAll(" ", " ");
    const view = plain(screen.getByTestId("total-view").textContent);
    expect(view).toContain("Totale stimato € 11.400");
    expect(view).toContain("per 92 persone");
    expect(view).toContain("Con gli extra a scelta: € 12.900");
    // DES-F5: only the total (and the extras) is live, not "Cambia" or "Mostra il calcolo".
    const live = screen.getByTestId("live-total");
    expect(live.getAttribute("role")).toBe("status");
    expect(plain(live.textContent)).toBe(
      "Totale stimato € 11.400 per 92 persone. Con gli extra a scelta: € 12.900",
    );
    expect(within(live).queryByRole("button")).toBeNull();
  });

  it("delete buttons carry the cost name when it is filled (DES-F6)", () => {
    renderSheet();
    expect(screen.getByRole("button", { name: "Elimina Open bar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Elimina Fuochi" })).toBeTruthy();
  });

  it("on the old schema the costs are read-only and an untouched sheet writes nothing", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ costContext: { ...CONTEXT, writesReady: false } });
    expect(screen.getByText("Per ora i costi si possono solo leggere.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aggiungi un costo" })).toBeNull();
    expect(screen.queryByLabelText("Adulti")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(props.api.updateOption).not.toHaveBeenCalled();
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("a name edit with the old schema keeps the stored costs as they are", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ costContext: { ...CONTEXT, writesReady: false } });
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalled());
    expect(vi.mocked(props.api.updateOption).mock.calls[0]![0].option.costItems).toEqual(
      option().costItems,
    );
  });

  const LIST_CONTEXT: EstimateContext = {
    ...CONTEXT,
    setting: null,
    counts: {
      guestList: { adult: 80, child: 10, infant: 2 },
      yes: { adult: 40, child: 0, infant: 0 },
    },
  };

  it("'Cambia' from the sheet keeps the typed values and gives the focus back to 'Cambia' (PO-3)", async () => {
    mocks.setEstimateAction.mockResolvedValue({ ok: true, data: { updatedBy: "u" } });
    const user = userEvent.setup();
    renderSheet({ costContext: LIST_CONTEXT });
    await user.clear(screen.getByLabelText("Adulti"));
    await user.type(screen.getByLabelText("Adulti"), "123");
    const cambia = screen.getByRole("button", { name: /Cambia/ });
    await user.click(cambia);
    const dialog = await screen.findByRole("dialog", { name: "Per quante persone?" });
    await user.click(within(dialog).getByRole("radio", { name: /Chi ha detto sì/ }));
    await user.click(within(dialog).getByRole("button", { name: "Salva" }));
    await waitFor(() =>
      expect(mocks.setEstimateAction).toHaveBeenCalledWith({ source: "rsvp_yes" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Per quante persone?" })).toBeNull(),
    );
    expect((screen.getByLabelText("Adulti") as HTMLInputElement).value).toBe("123,00");
    await waitFor(() => expect(document.activeElement).toBe(cambia));
  });

  it("the sheet's total says 'Cambiato da {nome}' from the writer name (REV-19)", async () => {
    const user = userEvent.setup();
    renderSheet({
      costContext: {
        ...LIST_CONTEXT,
        setting: {
          source: "rsvp_yes",
          manualAdults: null,
          manualChildren: null,
          manualInfants: null,
          updatedBy: "u",
        },
      },
      estimateWriterName: "Jolanda",
    });
    await user.click(screen.getByRole("button", { name: /Cambia/ }));
    const dialog = await screen.findByRole("dialog", { name: "Per quante persone?" });
    expect(within(dialog).getByText("Cambiato da Jolanda")).toBeTruthy();
  });

  it("a list the row checks accept but the domain refuses shows an alert and takes the focus (REV-27)", async () => {
    const user = userEvent.setup();
    const [first] = option().costItems;
    renderSheet({ option: option({ costItems: [first!, first!] }) });
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const alerts = screen.getAllByRole("alert");
    expect(alerts.some((a) => a.textContent === "Controlla i costi: uno non è valido.")).toBe(true);
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe("Controlla i costi: uno non è valido."),
    );
  });

  it("only a location has the Costi section (REV-29)", () => {
    renderSheet({ decision: { id: "d-x", type: "other", status: "open" }, option: null });
    expect(screen.queryByText("Costi")).toBeNull();
    expect(screen.queryByLabelText("Adulti")).toBeNull();
  });

  const partyItem = {
    id: "44444444-4444-4444-8444-444444444444",
    name: "Ospiti solo al party",
    kind: "per_unit" as const,
    amountCents: 4000,
    childAmountCents: null,
    quantity: 30,
    included: true,
  };

  it("sends unitCostsSeen only when the list the sheet started from has an 'A quantità' cost", async () => {
    const user = userEvent.setup();
    const plain = renderSheet();
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(plain.api.updateOption).toHaveBeenCalledTimes(1));
    expect(vi.mocked(plain.api.updateOption).mock.calls[0]![0].unitCostsSeen).toBe(false);
    cleanup();

    const withUnit = renderSheet({
      option: option({ costItems: [...option().costItems, partyItem] }),
    });
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(withUnit.api.updateOption).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(withUnit.api.updateOption).mock.calls[0]![0];
    expect(sent.unitCostsSeen).toBe(true);
    expect(sent.option.costItems[3]).toEqual(partyItem);
  });

  it("'A quantità' errors sit next to the fields, first error focused, nothing is sent", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: option({ costItems: [] }) });
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    const item = within(screen.getByTestId("cost-list")).getByRole("listitem");
    await user.type(within(item).getByLabelText("Nome"), "Ospiti");
    await user.click(within(item).getByRole("radio", { name: "A quantità" }));
    await user.type(within(item).getByLabelText("Prezzo unitario"), "40");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(props.api.updateOption).not.toHaveBeenCalled();
    const quantity = within(item).getByLabelText("Quantità");
    expect(within(item).getByText("Scrivi la quantità, ad esempio 30.")).toBeTruthy();
    expect(quantity.getAttribute("aria-invalid")).toBe("true");
    expect(quantity.getAttribute("aria-describedby")).toContain("-error");
    await waitFor(() => expect(document.activeElement).toBe(quantity));

    await user.type(quantity, "10000");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(within(item).getByText("La quantità è un numero intero da 0 a 9999.")).toBeTruthy();
    expect(props.api.updateOption).not.toHaveBeenCalled();
  });

  it("changing a row's kind drops that row's old errors (DES-1)", async () => {
    const user = userEvent.setup();
    renderSheet({ option: option({ costItems: [] }) });
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    const item = within(screen.getByTestId("cost-list")).getByRole("listitem");
    await user.type(within(item).getByLabelText("Nome"), "Ospiti");
    await user.click(within(item).getByRole("radio", { name: "A quantità" }));
    await user.type(within(item).getByLabelText("Prezzo unitario"), "40");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(within(item).getByText("Scrivi la quantità, ad esempio 30.")).toBeTruthy();

    await user.click(within(item).getByRole("radio", { name: "A persona" }));
    await user.click(within(item).getByRole("radio", { name: "A quantità" }));
    expect(within(item).queryByText("Scrivi la quantità, ad esempio 30.")).toBeNull();
    expect(within(item).getByLabelText("Quantità").getAttribute("aria-invalid")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(within(item).getByText("Scrivi la quantità, ad esempio 30.")).toBeTruthy();
  });

  it("invalid_costs keeps the sheet open with what was written", async () => {
    const user = userEvent.setup();
    const updateOption = vi.fn().mockResolvedValue({
      ok: false,
      code: "invalid_costs",
      message: "Controlla i prezzi e i costi: un valore non è valido.",
    });
    const props = renderSheet({ api: api({ updateOption }) });
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const alert = await screen.findByText("Controlla i prezzi e i costi: un valore non è valido.");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(props.onOpenChange).not.toHaveBeenCalled();
    expect(props.onSaved).not.toHaveBeenCalled();
    expect((screen.getAllByLabelText("Nome")[0] as HTMLInputElement).value).toBe("Villa X 2");
  });

  it("cost_items_outdated: alert in the costs section, focused, sheet open, text kept (DES-2)", async () => {
    const user = userEvent.setup();
    const message =
      "Questa location ha costi che questa pagina non conosce, quindi non è stata salvata. I costi sono al sicuro: ricarica la pagina e riprova.";
    const updateOption = vi
      .fn()
      .mockResolvedValue({ ok: false, code: "cost_items_outdated", message });
    const props = renderSheet({ api: api({ updateOption }) });
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const alert = await screen.findByText(message);
    expect(alert.getAttribute("role")).toBe("alert");
    expect(screen.getByTestId("cost-list").parentElement?.contains(alert)).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(props.onOpenChange).not.toHaveBeenCalled();
    expect(props.onSaved).not.toHaveBeenCalled();
    expect((screen.getAllByLabelText("Nome")[0] as HTMLInputElement).value).toBe("Villa X 2");
    expect(screen.queryByText(/Controlla i campi segnati/)).toBeNull();
    expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0);
  });

  it("conflict: the dialog shows the 'A quantità' cost and 'Salva comunque' sends unitCostsSeen", async () => {
    const user = userEvent.setup();
    const updateOption = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        code: "conflict",
        message: "conflitto",
        conflict: {
          current: {
            title: "Villa X",
            pricePerPerson: { adultCents: 9500, childCents: null, infantCents: 0 },
            costItems: [partyItem, { ...partyItem, id: ID_1, included: false }],
            version: 7,
          },
          changedByName: "Jolanda",
          changedAt: new Date().toISOString(),
        },
      })
      .mockResolvedValue({ ok: true, data: { version: 8 } });
    renderSheet({ api: api({ updateOption }) });
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByText("Vedi cosa è cambiato"));
    const text = (dialog.textContent ?? "").replaceAll(NBSP, " ");
    expect(text).toContain(
      "2 costi: Ospiti solo al party 30 × € 40, Ospiti solo al party 30 × € 40 (solo se lo vuoi)",
    );
    expect(updateOption.mock.calls[0]![0].unitCostsSeen).toBe(false);
    await user.click(within(dialog).getByRole("button", { name: /Salva comunque/ }));
    await waitFor(() => expect(updateOption).toHaveBeenCalledTimes(2));
    expect(updateOption.mock.calls[1]![0]).toMatchObject({ version: 7, unitCostsSeen: true });
  });

  it("AC13: the conflict dialog reads prices and costs as text", async () => {
    const user = userEvent.setup();
    const updateOption = vi.fn().mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "conflitto",
      conflict: {
        current: {
          title: "Villa X",
          pricePerPerson: { adultCents: 9500, childCents: null, infantCents: null },
          costItems: [
            {
              id: ID_1,
              name: "Open bar",
              kind: "per_person",
              amountCents: 1000,
              childAmountCents: 500,
              included: true,
            },
          ],
          version: 7,
        },
        changedByName: "Jolanda",
        changedAt: new Date().toISOString(),
      },
    });
    renderSheet({ api: api({ updateOption }) });
    await user.clear(screen.getByLabelText("Adulti"));
    await user.type(screen.getByLabelText("Adulti"), "120");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByText("Vedi cosa è cambiato"));
    // The summaries use U+00A0 after "€" (DES-F1): compare them as the product writes them.
    const text = dialog.textContent ?? "";
    const nb = (expected: string) => expected.replaceAll("€ ", `€${NBSP}`);
    expect(text).toContain("Prezzi a persona");
    expect(text).toContain(nb("Adulti € 95 · Bambini come gli adulti · Neonati gratis"));
    expect(text).toContain(nb("Adulti € 120 · Bambini come gli adulti · Neonati € 0"));
    expect(text).toContain("Altri costi");
    expect(text).toContain(nb("1 costo: Open bar € 10 a persona (bambini € 5)"));
    expect(text).toContain(
      nb(
        "3 costi: Open bar € 10 a persona (bambini € 5), Affitto sala € 2.000 una volta sola, Fuochi € 1.500 una volta sola (solo se lo vuoi)",
      ),
    );
  });
});

// FEAT-2026-012 (AC11-AC17): the party price in the location sheet. Main and party prices and
// numbers are all different, so a swapped argument changes a total (REV-1).
const PARTY_CONTEXT: EstimateContext = {
  setting: {
    source: "manual",
    manualAdults: 70,
    manualChildren: 20,
    manualInfants: 2,
    manualPartyAdults: 30,
    manualPartyChildren: 0,
    manualPartyInfants: 0,
    updatedBy: null,
  },
  counts: null,
  band: null,
  writesReady: true,
  partyReady: true,
};

function PartyHarness({
  initial,
  partyReady = true,
  partyPeople = 30,
}: {
  initial: CostsFormState;
  partyReady?: boolean;
  partyPeople?: number;
}) {
  const [state, setState] = useState(initial);
  return (
    <CostsSection
      state={state}
      onChange={setState}
      errors={{ prices: {}, rows: {} }}
      partyReady={partyReady}
      partyPeople={partyPeople}
      renderTotal={() => <p>totale</p>}
      liveText={() => "totale"}
    />
  );
}

const withUnitCost = (n: number): CostsFormState => ({
  ...EMPTY_COSTS,
  rows: Array.from({ length: n }, (_, i) => ({
    ...newCostRow(),
    name: `Navetta ${i + 1}`,
    kind: "per_unit" as const,
    amount: "40",
    quantity: "30",
  })),
});

describe("CostsSection party price (AC12, AC17)", () => {
  it("shows 'Prezzo party a persona' right after 'Prezzo a persona' with its accessible names and help", () => {
    render(<PartyHarness initial={EMPTY_COSTS} />);
    const legends = screen.getAllByRole("group").map((g) => g.querySelector("legend")?.textContent);
    expect(legends.slice(0, 2)).toEqual(["Prezzo a persona", "Prezzo party a persona"]);
    expect(screen.getByRole("textbox", { name: "Prezzo party, adulti" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Prezzo party, bambini" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Prezzo party, neonati" })).toBeTruthy();
    // The main fields keep their own names: the two sets are never confused.
    expect(screen.getByRole("textbox", { name: "Adulti" })).toBeTruthy();
    const party = screen.getByRole("group", { name: "Prezzo party a persona" });
    expect(party.getAttribute("aria-describedby")).toBe(
      screen.getByText("0 se il party non costa; vuoto se non lo so.").id,
    );
  });

  it("hides everything party below partyReady: the sheet is as before", () => {
    render(<PartyHarness initial={withUnitCost(1)} partyReady={false} />);
    expect(screen.queryByText("Prezzo party a persona")).toBeNull();
    expect(screen.queryByRole("textbox", { name: /Prezzo party/ })).toBeNull();
    expect(screen.queryByTestId("party-double-count")).toBeNull();
    expect(screen.queryByText(/Conta solo chi viene a tutto/)).toBeNull();
  });

  it("with party people and no adult price the field says the total is incomplete; filling it removes the message", async () => {
    const user = userEvent.setup();
    render(<PartyHarness initial={EMPTY_COSTS} />);
    const message = "Manca il prezzo party: senza, il totale è incompleto.";
    const adult = screen.getByRole("textbox", { name: "Prezzo party, adulti" });
    expect(screen.getByText(message)).toBeTruthy();
    expect(adult.getAttribute("aria-describedby")).toContain(
      screen.getByText(message).getAttribute("id"),
    );
    await user.type(adult, "0");
    expect(screen.queryByText(message)).toBeNull();
  });

  it("every party field is described by its hint (DES-V2)", () => {
    render(<PartyHarness initial={EMPTY_COSTS} />);
    const description = (name: string) => {
      const field = screen.getByRole("textbox", { name });
      return (field.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .filter(Boolean)
        .map((id) => document.getElementById(id)?.textContent)
        .join(" ");
    };
    expect(description("Prezzo party, adulti")).toBe(
      "Manca il prezzo party: senza, il totale è incompleto.",
    );
    expect(description("Prezzo party, bambini")).toBe("Vuoto: come gli adulti");
    expect(description("Prezzo party, neonati")).toBe("Vuoto: gratis");
  });

  it("no message with 0 party people", () => {
    render(<PartyHarness initial={EMPTY_COSTS} partyPeople={0} />);
    expect(screen.queryByText(/Manca il prezzo party/)).toBeNull();
  });

  it("the 'A persona' help says it counts only who comes to everything", async () => {
    const user = userEvent.setup();
    render(<PartyHarness initial={EMPTY_COSTS} />);
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    await user.click(screen.getByRole("radio", { name: "A persona" }));
    expect(
      screen.getByText("Conta adulti e bambini, non i neonati. Conta solo chi viene a tutto."),
    ).toBeTruthy();
  });

  it("the double-counting alert uses the singular for 1 person", () => {
    render(<PartyHarness initial={withUnitCost(1)} partyPeople={1} />);
    expect(
      screen.getByText(
        "Hai 1 persona solo al party. Se un costo a quantità la conta già, non contarla due volte.",
      ),
    ).toBeTruthy();
  });

  it("the double-counting alert is one per sheet, only with party people and a per-unit cost (AC17)", async () => {
    const user = userEvent.setup();
    const alert =
      "Hai 30 persone solo al party. Se un costo a quantità le conta già, non contarle due volte.";
    // two per-unit rows: still one alert
    const { unmount } = render(<PartyHarness initial={withUnitCost(2)} />);
    expect(screen.getAllByText(alert)).toHaveLength(1);
    expect(screen.getByTestId("party-double-count").getAttribute("role")).toBe("status");
    unmount();
    // no per-unit cost: none
    const second = render(<PartyHarness initial={rowsOf(2)} />);
    expect(screen.queryByTestId("party-double-count")).toBeNull();
    second.unmount();
    // 0 party people: none
    const third = render(<PartyHarness initial={withUnitCost(1)} partyPeople={0} />);
    expect(screen.queryByTestId("party-double-count")).toBeNull();
    third.unmount();
    // it follows the list live: add a per-unit cost, then remove it
    render(<PartyHarness initial={EMPTY_COSTS} />);
    expect(screen.queryByTestId("party-double-count")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    await user.click(screen.getByRole("radio", { name: "A quantità" }));
    expect(screen.getByText(alert)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /^Elimina/ }));
    expect(screen.queryByTestId("party-double-count")).toBeNull();
  });
});

describe("liveTotalText with party people (AC13, AC14)", () => {
  const main = { adults: 70, children: 20, infants: 2 };
  const party = { adults: 30, children: 0, infants: 0 };
  const price = (euro: number | null): PerPersonPrices => ({
    adultCents: euro === null ? null : euro * 100,
    childCents: null,
    infantCents: null,
  });
  const live = (prices: PerPersonPrices, partyPrices: PerPersonPrices) =>
    liveTotalText(estimate(prices, partyPrices, [], { main, party }), { main, party }).replaceAll(
      NBSP,
      " ",
    );

  it("complete: 'per 92 persone + 30 solo al party', each price on its own people", () => {
    // 90 x 95 + 30 x 40 = 9.750 (swapped: 90 x 40 + 30 x 95 = 6.450)
    expect(live(price(95), price(40))).toBe(
      "Totale stimato € 9.750 per 92 persone + 30 solo al party",
    );
  });

  it("a single incomplete message for each missing price", () => {
    expect(live(price(95), price(null))).toBe(
      "Incompleta: manca il prezzo party, per 92 persone + 30 solo al party",
    );
    expect(live(price(null), price(40))).toBe(
      "Incompleta: manca il prezzo a persona, per 92 persone + 30 solo al party",
    );
    const hall = {
      id: ID_2,
      name: "Sala",
      kind: "one_off" as const,
      amountCents: 200000,
      childAmountCents: null,
      included: true,
    };
    const both = liveTotalText(estimate(price(null), price(null), [hall], { main, party }), {
      main,
      party,
    });
    expect(both).toBe(
      "Incompleta: mancano il prezzo a persona e il prezzo party, per 92 persone + 30 solo al party",
    );
  });
});

describe("OptionFormSheet with the party price", () => {
  const withParty = (over: Partial<OptionView> = {}) =>
    option({
      partyPricePerPerson: { adultCents: 4000, childCents: null, infantCents: null },
      ...over,
    });

  it("starts from the saved party price and sends it with the main price, never swapped (REV-1)", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: withParty(), costContext: PARTY_CONTEXT });
    const value = (name: string) =>
      (screen.getByRole("textbox", { name }) as HTMLInputElement).value;
    expect(value("Prezzo party, adulti")).toBe("40,00");
    expect(value("Adulti")).toBe("95,00");
    await user.clear(screen.getByRole("textbox", { name: "Prezzo party, adulti" }));
    await user.type(screen.getByRole("textbox", { name: "Prezzo party, adulti" }), "55");
    await user.type(screen.getByRole("textbox", { name: "Prezzo party, neonati" }), "0");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(props.api.updateOption).mock.calls[0]![0].option;
    expect(sent.pricePerPerson).toEqual({ adultCents: 9500, childCents: null, infantCents: 0 });
    expect(sent.partyPricePerPerson).toEqual({
      adultCents: 5500,
      childCents: null,
      infantCents: 0,
    });
  });

  it("an untouched party price writes nothing", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: withParty(), costContext: PARTY_CONTEXT });
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(props.api.updateOption).not.toHaveBeenCalled();
  });

  it("a new location sends the party price it was given", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: null, costContext: PARTY_CONTEXT });
    await user.type(screen.getByLabelText("Nome"), "Villa Z");
    await user.type(screen.getByRole("textbox", { name: "Adulti" }), "100");
    await user.type(screen.getByRole("textbox", { name: "Prezzo party, adulti" }), "30");
    await user.click(screen.getByRole("button", { name: "Aggiungi" }));
    await waitFor(() => expect(props.api.addOption).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(props.api.addOption).mock.calls[0]![0].option;
    expect(sent.pricePerPerson.adultCents).toBe(10000);
    expect(sent.partyPricePerPerson).toEqual({
      adultCents: 3000,
      childCents: null,
      infantCents: null,
    });
  });

  it("below partyReady the key is not sent and the fields are absent", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: withParty(), costContext: CONTEXT });
    expect(screen.queryByRole("textbox", { name: /Prezzo party/ })).toBeNull();
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalledTimes(1));
    expect(vi.mocked(props.api.updateOption).mock.calls[0]![0].option).not.toHaveProperty(
      "partyPricePerPerson",
    );
  });

  it("a bad party amount blocks the save next to its field", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: withParty(), costContext: PARTY_CONTEXT });
    await user.clear(screen.getByRole("textbox", { name: "Prezzo party, adulti" }));
    await user.type(screen.getByRole("textbox", { name: "Prezzo party, adulti" }), "abc");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(props.api.updateOption).not.toHaveBeenCalled();
    expect(
      screen.getByRole("textbox", { name: "Prezzo party, adulti" }).getAttribute("aria-invalid"),
    ).toBe("true");
  });

  it("the total reads 'per 92 persone + 30 solo al party' with the party line (AC13)", () => {
    renderSheet({ option: withParty(), costContext: PARTY_CONTEXT });
    const view = (screen.getByTestId("total-view").textContent ?? "").replaceAll(NBSP, " ");
    expect(view).toContain("per 92 persone + 30 solo al party");
    expect(view).toContain("Party · 30 adulti × € 40 = € 1.200");
    // 90 x 95 + 30 x 40 + Open bar (70 x 10 + 20 x 5, only who comes to everything) + 2.000
    expect(view).toContain(
      "Open bar · 92 persone a tutto: 70 adulti × € 10 + 20 bambini × € 5 = € 800",
    );
    expect(view).toContain("Totale stimato € 12.550");
  });

  it("DES-20: the conflict dialog shows 'Prezzo party a persona' as text, only when it differs", async () => {
    const user = userEvent.setup();
    const updateOption = vi.fn().mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "conflitto",
      conflict: {
        current: {
          title: "Villa X",
          pricePerPerson: { adultCents: 9500, childCents: null, infantCents: 0 },
          partyPricePerPerson: { adultCents: 4500, childCents: 2000, infantCents: null },
          costItems: option().costItems,
          version: 7,
        },
        changedByName: "Jolanda",
        changedAt: new Date().toISOString(),
      },
    });
    renderSheet({ option: withParty(), costContext: PARTY_CONTEXT, api: api({ updateOption }) });
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByText("Vedi cosa è cambiato"));
    const text = dialog.textContent ?? "";
    const nb = (expected: string) => expected.replaceAll("€ ", `€${NBSP}`);
    expect(text).toContain("Prezzo party a persona");
    expect(text).toContain(nb("Adulti € 40 · Bambini come gli adulti · Neonati gratis"));
    expect(text).toContain(nb("Adulti € 45 · Bambini € 20 · Neonati gratis"));
    expect(text).not.toContain("Prezzi a persona");
  });
});

// FEAT-2026-015: "Prezzo operatori" in the location sheet (AC1, AC6, AC7, AC12).
const OPS_CONTEXT: EstimateContext = { ...CONTEXT, operatorsReady: true, operators: 5 };

function OpsHarness({
  initial,
  operatorsReady = true,
  operators = 5,
  partyReady = false,
  partyPeople = 0,
}: {
  initial: CostsFormState;
  operatorsReady?: boolean;
  operators?: number;
  partyReady?: boolean;
  partyPeople?: number;
}) {
  const [state, setState] = useState(initial);
  return (
    <CostsSection
      state={state}
      onChange={setState}
      errors={{ prices: {}, rows: {} }}
      operatorsReady={operatorsReady}
      operators={operators}
      partyReady={partyReady}
      partyPeople={partyPeople}
      renderTotal={() => <p>totale</p>}
      liveText={() => "totale"}
    />
  );
}

describe("CostsSection operator price (AC1, AC6, AC7)", () => {
  it("shows the field after the party price, with its accessible name and help", () => {
    render(<OpsHarness initial={EMPTY_COSTS} partyReady partyPeople={30} />);
    const field = screen.getByRole("textbox", { name: "Prezzo operatori, a persona" });
    const party = screen.getByRole("group", { name: "Prezzo party a persona" });
    expect(party.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const help = screen.getByText(
      "Prezzo agevolato per fotografo, DJ e altri operatori. 0 se non si paga; vuoto se non lo so.",
    );
    const group = screen.getByRole("group", { name: "Prezzo operatori" });
    expect(group.getAttribute("aria-describedby")?.split(" ")[0]).toBe(help.id);
    expect(group.contains(field)).toBe(true);
  });

  it("with counted operators and an empty price: the hint says so; typing clears the text but keeps its slot (QA-20)", async () => {
    const user = userEvent.setup();
    render(<OpsHarness initial={EMPTY_COSTS} />);
    const message = "Manca il prezzo operatori: senza, il totale è incompleto.";
    const group = screen.getByRole("group", { name: "Prezzo operatori" });
    const describedBy = () =>
      (group.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent)
        .join(" ");
    expect(describedBy()).toContain(message);
    const slot = screen.getByText(message);
    await user.type(screen.getByRole("textbox", { name: "Prezzo operatori, a persona" }), "0");
    // the same element stays mounted, so nothing below it (Salva) moves; it is only empty now
    expect(slot.isConnected).toBe(true);
    expect(slot.textContent).toBe("");
    expect(slot.className).toContain("min-h-10");
  });

  it("with no counted operators there is no hint", () => {
    render(<OpsHarness initial={EMPTY_COSTS} operators={0} />);
    expect(screen.queryByText(/Manca il prezzo operatori/)).toBeNull();
    expect(screen.getByRole("textbox", { name: "Prezzo operatori, a persona" })).toBeTruthy();
  });

  it("below operatorsReady: no field, no help, no alert", () => {
    render(<OpsHarness initial={withUnitCost(1)} operatorsReady={false} />);
    expect(screen.queryByRole("textbox", { name: /Prezzo operatori/ })).toBeNull();
    expect(screen.queryByText(/operator/i)).toBeNull();
    expect(screen.queryByTestId("party-double-count")).toBeNull();
  });

  it.each([
    [5, 0, "Hai 5 operatori. Se un costo a quantità li conta già, non contarli due volte."],
    [1, 0, "Hai 1 operatore. Se un costo a quantità lo conta già, non contarlo due volte."],
    [
      5,
      30,
      "Hai 30 persone solo al party e 5 operatori. Se un costo a quantità li conta già, non contarli due volte.",
    ],
    [
      0,
      30,
      "Hai 30 persone solo al party. Se un costo a quantità le conta già, non contarle due volte.",
    ],
  ])("the double-count alert with %i operators and %i party people", (operators, party, text) => {
    render(
      <OpsHarness
        initial={withUnitCost(2)}
        operators={operators}
        partyReady={party > 0}
        partyPeople={party}
      />,
    );
    expect(screen.getAllByText(text)).toHaveLength(1);
    expect(screen.getByTestId("party-double-count").getAttribute("role")).toBe("status");
  });

  it("no alert without a per-unit cost, nor without operators and party people", () => {
    const { unmount } = render(<OpsHarness initial={rowsOf(2)} />);
    expect(screen.queryByTestId("party-double-count")).toBeNull();
    unmount();
    render(<OpsHarness initial={withUnitCost(1)} operators={0} />);
    expect(screen.queryByTestId("party-double-count")).toBeNull();
  });
});

describe("OptionFormSheet with the operator price", () => {
  const withOps = (cents: number | null) => option({ operatorPriceCents: cents });
  const field = () => screen.getByRole("textbox", { name: "Prezzo operatori, a persona" });

  it("starts from the saved price and sends the new one with the other prices", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: withOps(3500), costContext: OPS_CONTEXT });
    expect((field() as HTMLInputElement).value).toBe("35,00");
    await user.clear(field());
    await user.type(field(), "40");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(props.api.updateOption).mock.calls[0]![0].option;
    expect(sent.operatorPriceCents).toBe(4000);
    expect(sent.pricePerPerson).toEqual({ adultCents: 9500, childCents: null, infantCents: 0 });
  });

  it("0 is sent as 0 and an emptied field as null (0 is not empty)", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: withOps(3500), costContext: OPS_CONTEXT });
    await user.clear(field());
    await user.type(field(), "0");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalledTimes(1));
    expect(vi.mocked(props.api.updateOption).mock.calls[0]![0].option.operatorPriceCents).toBe(0);
    cleanup();
    const second = renderSheet({ option: withOps(3500), costContext: OPS_CONTEXT });
    await user.clear(field());
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(second.api.updateOption).toHaveBeenCalledTimes(1));
    expect(
      vi.mocked(second.api.updateOption).mock.calls[0]![0].option.operatorPriceCents,
    ).toBeNull();
  });

  it("an untouched price writes nothing", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: withOps(3500), costContext: OPS_CONTEXT });
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(props.api.updateOption).not.toHaveBeenCalled();
  });

  it("a new location sends the price it was given", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: null, costContext: OPS_CONTEXT });
    await user.type(screen.getByLabelText("Nome"), "Villa Z");
    await user.type(screen.getByRole("textbox", { name: "Adulti" }), "100");
    await user.type(field(), "30");
    await user.click(screen.getByRole("button", { name: "Aggiungi" }));
    await waitFor(() => expect(props.api.addOption).toHaveBeenCalledTimes(1));
    expect(vi.mocked(props.api.addOption).mock.calls[0]![0].option.operatorPriceCents).toBe(3000);
  });

  it("below operatorsReady the key is not sent and the field is absent", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: withOps(3500), costContext: CONTEXT });
    expect(screen.queryByRole("textbox", { name: /Prezzo operatori/ })).toBeNull();
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalledTimes(1));
    expect(vi.mocked(props.api.updateOption).mock.calls[0]![0].option).not.toHaveProperty(
      "operatorPriceCents",
    );
  });

  it("a bad amount blocks the save next to its field", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ option: withOps(3500), costContext: OPS_CONTEXT });
    await user.clear(field());
    await user.type(field(), "abc");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(props.api.updateOption).not.toHaveBeenCalled();
    expect(field().getAttribute("aria-invalid")).toBe("true");
  });

  it("the total reads 'per 92 persone · 5 operatori' with the operators line", () => {
    renderSheet({ option: withOps(3500), costContext: OPS_CONTEXT });
    const view = (screen.getByTestId("total-view").textContent ?? "").replaceAll(NBSP, " ");
    expect(view).toContain("per 92 persone · 5 operatori");
    expect(view).toContain("Operatori · 5 × € 35 = € 175");
    expect(screen.getByTestId("live-total").textContent).toContain("5 operatori");
  });

  it("an empty price with counted operators: 'Incompleta: manca il prezzo operatori'", () => {
    renderSheet({ option: withOps(null), costContext: OPS_CONTEXT });
    expect(screen.getByTestId("total-view").textContent).toContain(
      "Incompleta: manca il prezzo operatori",
    );
  });

  it("the conflict dialog shows 'Prezzo operatori' when it differs", async () => {
    const user = userEvent.setup();
    const updateOption = vi.fn().mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "conflitto",
      conflict: {
        current: {
          title: "Villa X",
          pricePerPerson: { adultCents: 9500, childCents: null, infantCents: 0 },
          operatorPriceCents: 4500,
          costItems: option().costItems,
          version: 7,
        },
        changedByName: "Jolanda",
        changedAt: new Date().toISOString(),
      },
    });
    renderSheet({
      option: withOps(3500),
      costContext: OPS_CONTEXT,
      api: api({ updateOption }),
    });
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByText("Vedi cosa è cambiato"));
    const text = (dialog.textContent ?? "").replaceAll(NBSP, " ");
    expect(text).toContain("Prezzo operatori");
    expect(text).toContain("€ 45");
    expect(text).toContain("€ 35");
  });
});

// FEAT-2026-017 (R-17): the switch "Conta anche chi viene solo al party" on the "A persona" costs.
const COUNTS_PARTY_CONTEXT: EstimateContext = { ...PARTY_CONTEXT, partyCostsReady: true };
const SWITCH_NAME = /^Conta anche chi viene solo al party/;
const GROUP_SENTENCE =
  "I costi a persona che contano anche chi viene solo al party si sommano al prezzo party.";
const TYPE_HELP_NEW =
  "Conta adulti e bambini, non i neonati. Conta chi viene a tutto; con l'interruttore anche chi viene solo al party.";

function PartyCostsHarness({
  initial,
  partyReady = true,
  partyCostsReady = true,
  partyPeople = 30,
}: {
  initial: CostsFormState;
  partyReady?: boolean;
  partyCostsReady?: boolean;
  partyPeople?: number;
}) {
  const [state, setState] = useState(initial);
  return (
    <CostsSection
      state={state}
      onChange={setState}
      errors={{ prices: {}, rows: {} }}
      partyReady={partyReady}
      partyCostsReady={partyCostsReady}
      partyPeople={partyPeople}
      renderTotal={() => <p>totale</p>}
      liveText={() => "totale"}
    />
  );
}

const personRows = (...names: string[]): CostsFormState => ({
  ...EMPTY_COSTS,
  rows: names.map((name) => ({
    ...newCostRow(),
    name,
    kind: "per_person" as const,
    amount: "5",
  })),
});

describe("CostsSection switch 'Conta anche chi viene solo al party' (R-17, AC1)", () => {
  it("is off by default, named per row, described by its help, and works from the keyboard", async () => {
    const user = userEvent.setup();
    render(<PartyCostsHarness initial={personRows("Confettata", "")} />);
    const first = screen.getByRole("switch", {
      name: "Conta anche chi viene solo al party: Confettata",
    });
    const second = screen.getByRole("switch", {
      name: "Conta anche chi viene solo al party: costo 2",
    });
    expect(first.getAttribute("aria-checked")).toBe("false");
    expect(second.getAttribute("aria-checked")).toBe("false");
    const help = screen.getAllByText("Stesso importo, anche per i bambini. Neonati mai.")[0]!;
    expect(first.getAttribute("aria-describedby")).toBe(help.id);
    first.focus();
    await user.keyboard(" ");
    expect(first.getAttribute("aria-checked")).toBe("true");
    expect(second.getAttribute("aria-checked")).toBe("false");
    await user.keyboard(" ");
    expect(first.getAttribute("aria-checked")).toBe("false");
  });

  it("sits on its own row above 'Contalo nel totale' and only on 'A persona'", () => {
    render(
      <PartyCostsHarness
        initial={{
          ...personRows("Confettata"),
          rows: [
            ...personRows("Confettata").rows,
            { ...newCostRow(), name: "Sala", kind: "one_off", amount: "9" },
            { ...newCostRow(), name: "Navetta", kind: "per_unit", amount: "9", quantity: "2" },
          ],
        }}
      />,
    );
    expect(screen.getAllByRole("switch", { name: SWITCH_NAME })).toHaveLength(1);
    const item = screen.getByRole("listitem", { name: "Costo 1: Confettata" });
    const switches = within(item).getAllByRole("switch");
    expect(
      switches.map((s) => s.getAttribute("aria-label")?.startsWith("Conta anche") ?? false),
    ).toEqual([true, false]);
    const all = Array.from(item.querySelectorAll("[role=switch]"));
    expect(
      all[0]!.compareDocumentPosition(all[1]!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("changing the type drops it: back on 'A persona' it is off", async () => {
    const user = userEvent.setup();
    render(<PartyCostsHarness initial={personRows("Confettata")} />);
    await user.click(screen.getByRole("switch", { name: SWITCH_NAME }));
    await user.click(screen.getByRole("radio", { name: "Una volta sola" }));
    expect(screen.queryByRole("switch", { name: SWITCH_NAME })).toBeNull();
    await user.click(screen.getByRole("radio", { name: "A persona" }));
    expect(screen.getByRole("switch", { name: SWITCH_NAME }).getAttribute("aria-checked")).toBe(
      "false",
    );
  });

  it("is there with 0 party people (PO-21) and absent below partyCostsReady", () => {
    const { unmount } = render(
      <PartyCostsHarness initial={personRows("Confettata")} partyPeople={0} />,
    );
    expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeTruthy();
    unmount();
    render(<PartyCostsHarness initial={personRows("Confettata")} partyCostsReady={false} />);
    expect(screen.queryByRole("switch", { name: SWITCH_NAME })).toBeNull();
  });

  it("the help of the type has three states: new, today's with partyReady only, plain without", () => {
    const { unmount } = render(<PartyCostsHarness initial={personRows("Confettata")} />);
    expect(screen.getByText(TYPE_HELP_NEW)).toBeTruthy();
    unmount();
    const second = render(
      <PartyCostsHarness initial={personRows("Confettata")} partyCostsReady={false} />,
    );
    expect(
      screen.getByText("Conta adulti e bambini, non i neonati. Conta solo chi viene a tutto."),
    ).toBeTruthy();
    second.unmount();
    render(
      <PartyCostsHarness
        initial={personRows("Confettata")}
        partyCostsReady={false}
        partyReady={false}
      />,
    );
    expect(screen.getByText("Conta adulti e bambini, non i neonati.")).toBeTruthy();
  });

  it("the party group says the costs add up to the party price only with the probe (DES-22)", () => {
    const { unmount } = render(<PartyCostsHarness initial={EMPTY_COSTS} />);
    const group = screen.getByRole("group", { name: "Prezzo party a persona" });
    expect(group.textContent).toContain(
      `0 se il party non costa; vuoto se non lo so. ${GROUP_SENTENCE}`,
    );
    unmount();
    render(<PartyCostsHarness initial={EMPTY_COSTS} partyCostsReady={false} />);
    expect(screen.queryByText(new RegExp(GROUP_SENTENCE))).toBeNull();
  });

  it("'scrivi 0' appears with a lit cost and the empty party price, and goes away live", async () => {
    const user = userEvent.setup();
    render(<PartyCostsHarness initial={personRows("Confettata")} />);
    const plain = "Manca il prezzo party: senza, il totale è incompleto.";
    const zero = "Manca il prezzo party. Se è già tutto nei costi, scrivi 0.";
    expect(screen.getByText(plain)).toBeTruthy();
    await user.click(screen.getByRole("switch", { name: SWITCH_NAME }));
    expect(screen.getByText(zero)).toBeTruthy();
    expect(screen.queryByText(plain)).toBeNull();
    await user.click(screen.getByRole("switch", { name: SWITCH_NAME }));
    expect(screen.getByText(plain)).toBeTruthy();
    await user.click(screen.getByRole("switch", { name: SWITCH_NAME }));
    await user.type(screen.getByRole("textbox", { name: "Prezzo party, adulti" }), "0");
    expect(screen.queryByText(zero)).toBeNull();
  });
});

describe("parseCosts and lenientCosts with the switch (R-17)", () => {
  const lit = (
    kind: "per_person" | "one_off" | "per_unit",
    alsoParty: boolean,
  ): CostsFormState => ({
    ...EMPTY_COSTS,
    rows: [
      {
        id: ID_1,
        name: "Confettata",
        kind,
        amount: "5",
        childAmount: "",
        quantity: kind === "per_unit" ? "3" : "",
        included: true,
        alsoParty,
      },
    ],
  });

  it("a lit 'A persona' cost is stored with alsoParty: true, an off one has no key", () => {
    const on = parseCosts(lit("per_person", true));
    const off = parseCosts(lit("per_person", false));
    expect(on.ok && JSON.stringify(on.items[0])).toBe(
      `{"id":"${ID_1}","name":"Confettata","kind":"per_person","amountCents":500,"childAmountCents":null,"included":true,"alsoParty":true}`,
    );
    expect(off.ok && "alsoParty" in off.items[0]!).toBe(false);
  });

  it("a stray flag on another kind is never stored", () => {
    for (const kind of ["one_off", "per_unit"] as const) {
      const parsed = parseCosts(lit(kind, true));
      expect(parsed.ok && "alsoParty" in parsed.items[0]!).toBe(false);
    }
  });

  it("the live total sees the flag", () => {
    expect(lenientCosts(lit("per_person", true)).items[0]).toMatchObject({ alsoParty: true });
    expect(lenientCosts(lit("per_person", false)).items[0]).not.toHaveProperty("alsoParty");
  });

  it("costsToFormState reads the flag back, off for the others", () => {
    const state = costsToFormState({ adultCents: null, childCents: null, infantCents: null }, [
      {
        id: ID_1,
        name: "A",
        kind: "per_person",
        amountCents: 1,
        childAmountCents: null,
        included: true,
        alsoParty: true,
      },
      {
        id: ID_2,
        name: "B",
        kind: "per_person",
        amountCents: 1,
        childAmountCents: null,
        included: true,
      },
    ]);
    expect(state.rows.map((r) => r.alsoParty)).toEqual([true, false]);
  });
});

describe("OptionFormSheet with the switch (R-17)", () => {
  const litItem = {
    id: ID_1,
    name: "Confettata",
    kind: "per_person" as const,
    amountCents: 500,
    childAmountCents: 300,
    included: true,
    alsoParty: true as const,
  };

  it("saves the key and the unit/party handshake follows what the sheet saw", async () => {
    const user = userEvent.setup();
    const props = renderSheet({
      option: option({ costItems: [{ ...litItem, alsoParty: undefined } as never] }),
      costContext: COUNTS_PARTY_CONTEXT,
    });
    await user.click(screen.getByRole("switch", { name: SWITCH_NAME }));
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(props.api.updateOption).mock.calls[0]![0];
    expect(sent.option.costItems[0]).toMatchObject({ alsoParty: true });
    // Nothing lit was in the list the sheet started from: no level 3.
    expect(sent.partyCostsSeen).toBe(false);
  });

  it("a lit cost in the start list sends partyCostsSeen, and turning it off is sent as such", async () => {
    const user = userEvent.setup();
    const props = renderSheet({
      option: option({ costItems: [litItem] }),
      costContext: COUNTS_PARTY_CONTEXT,
    });
    const toggle = screen.getByRole("switch", { name: SWITCH_NAME });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    await user.click(toggle);
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(props.api.updateOption).mock.calls[0]![0];
    expect(sent.partyCostsSeen).toBe(true);
    expect(sent.option.costItems[0]).not.toHaveProperty("alsoParty");
  });

  it("an 'A quantità' cost alone does not claim level 3", async () => {
    const user = userEvent.setup();
    const props = renderSheet({
      option: option({
        costItems: [
          ...option().costItems,
          {
            id: "44444444-4444-4444-8444-444444444444",
            name: "Navetta",
            kind: "per_unit",
            amountCents: 4000,
            childAmountCents: null,
            quantity: 30,
            included: true,
          },
        ],
      }),
      costContext: COUNTS_PARTY_CONTEXT,
    });
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(props.api.updateOption).mock.calls[0]![0];
    expect(sent).toMatchObject({ unitCostsSeen: true, partyCostsSeen: false });
  });

  it("below the probe there is no switch and the sheet saves as before", async () => {
    const user = userEvent.setup();
    const props = renderSheet({ costContext: PARTY_CONTEXT });
    expect(screen.queryByRole("switch", { name: SWITCH_NAME })).toBeNull();
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalledTimes(1));
    expect(vi.mocked(props.api.updateOption).mock.calls[0]![0].partyCostsSeen).toBe(false);
  });

  it("conflict: the row reads '(bambini € 3, anche solo al party)' and 'Salva comunque' sends partyCostsSeen", async () => {
    const user = userEvent.setup();
    const updateOption = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        code: "conflict",
        message: "conflitto",
        conflict: {
          current: {
            title: "Villa X",
            pricePerPerson: { adultCents: 9500, childCents: null, infantCents: 0 },
            costItems: [litItem, { ...litItem, id: ID_2, childAmountCents: null, included: false }],
            version: 7,
          },
          changedByName: "Jolanda",
          changedAt: new Date().toISOString(),
        },
      })
      .mockResolvedValue({ ok: true, data: { version: 8 } });
    renderSheet({ api: api({ updateOption }), costContext: COUNTS_PARTY_CONTEXT });
    await user.type(screen.getAllByLabelText("Nome")[0]!, " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByText("Vedi cosa è cambiato"));
    const text = (dialog.textContent ?? "").replaceAll(NBSP, " ");
    expect(text).toContain(
      "2 costi: Confettata € 5 a persona (bambini € 3, anche solo al party), Confettata € 5 a persona (anche solo al party) (solo se lo vuoi)",
    );
    expect(updateOption.mock.calls[0]![0].partyCostsSeen).toBe(false);
    await user.click(within(dialog).getByRole("button", { name: /Salva comunque/ }));
    await waitFor(() => expect(updateOption).toHaveBeenCalledTimes(2));
    expect(updateOption.mock.calls[1]![0]).toMatchObject({ version: 7, partyCostsSeen: true });
  });
});
