// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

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
import { parseCosts, newCostRow, EMPTY_COSTS, type CostsFormState } from "./cost-form";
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
    partnerName: "Jessica",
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
          included: true,
        },
        {
          id: ID_2,
          name: "Sala",
          kind: "one_off",
          amount: "2.000",
          childAmount: "7",
          included: false,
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
      rows: [{ id: ID_1, name: " ", kind: "", amount: "", childAmount: "", included: true }],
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
    const user = userEvent.setup();
    render(<Harness initial={EMPTY_COSTS} />);
    const live = screen.getByTestId("live-total");
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(live.getAttribute("role")).toBe("status");
    await user.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
    const item = screen.getByRole("listitem");
    await user.type(within(item).getByLabelText("Nome"), "Sala");
    await user.click(within(item).getByRole("radio", { name: "Una volta sola" }));
    await user.type(within(item).getByLabelText("Importo"), "100");
    expect(live.textContent).toBe("righe contate: 0");
    await waitFor(() => expect(live.textContent).toBe("righe contate: 1"), { timeout: 2500 });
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
    const text = screen.getByTestId("live-total").textContent;
    expect(text).toContain("Totale stimato € 11.400");
    expect(text).toContain("per 92 persone");
    expect(text).toContain("Con gli extra a scelta: € 12.900");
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
    await user.type(screen.getByLabelText("Nome"), " 2");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(props.api.updateOption).toHaveBeenCalled());
    expect(vi.mocked(props.api.updateOption).mock.calls[0]![0].option.costItems).toEqual(
      option().costItems,
    );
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
        changedByName: "Jessica",
        changedAt: new Date().toISOString(),
      },
    });
    renderSheet({ api: api({ updateOption }) });
    await user.clear(screen.getByLabelText("Adulti"));
    await user.type(screen.getByLabelText("Adulti"), "120");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByText("Vedi cosa è cambiato"));
    const text = dialog.textContent ?? "";
    expect(text).toContain("Prezzi a persona");
    expect(text).toContain("Adulti € 95 · Bambini come gli adulti · Neonati gratis");
    expect(text).toContain("Adulti € 120 · Bambini come gli adulti · Neonati € 0");
    expect(text).toContain("Altri costi");
    expect(text).toContain("1 costo: Open bar € 10 a persona (bambini € 5)");
    expect(text).toContain(
      "3 costi: Open bar € 10 a persona (bambini € 5), Affitto sala € 2.000 una volta sola, Fuochi € 1.500 una volta sola (solo se lo vuoi)",
    );
  });
});
