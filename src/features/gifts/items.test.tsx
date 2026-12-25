// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/regali" }));

vi.mock("sonner", async () => {
  const actual = await vi.importActual<typeof import("sonner")>("sonner");
  const toast = Object.assign(vi.fn(actual.toast), {
    error: vi.fn(),
    dismiss: actual.toast.dismiss,
  });
  return { ...actual, toast };
});

const actions = vi.hoisted(() => ({
  addItemAction: vi.fn(),
  updateItemAction: vi.fn(),
  setPromisedAction: vi.fn(),
  removeItemAction: vi.fn(),
  restoreItemAction: vi.fn(),
  removeReservationAction: vi.fn(),
  restoreReservationAction: vi.fn(),
}));
vi.mock("./actions", () => actions);

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
HTMLElement.prototype.setPointerCapture = () => {};
HTMLElement.prototype.scrollIntoView = () => {};

import { toast } from "sonner";
import type { GiftItem, GiftReceived, GiftReservation } from "@/domain/gifts";
import { createRef } from "react";
import { ItemsPanel, type ItemsPanelHandle, type ItemsPanelProps } from "./ItemsPanel";

// The project has no jest-dom: the few matchers this file needs, as plain DOM checks.
interface DomMatchers<R = unknown> {
  toBeVisible(): R;
  toHaveFocus(): R;
  toHaveAttribute(name: string, value?: string): R;
  toBeChecked(): R;
  toBeDisabled(): R;
  toBeEnabled(): R;
  toHaveAccessibleDescription(text: string): R;
  toHaveTextContent(text: string): R;
  toHaveStyle(style: Record<string, string>): R;
}
declare module "vitest" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars
  interface Assertion<R extends void | Promise<void> = void, T = unknown> extends DomMatchers<R> {}
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface AsymmetricMatchersContaining extends DomMatchers {}
}
const pass = (ok: boolean, message: string) => ({ pass: ok, message: () => message });
expect.extend({
  toBeVisible: (el: HTMLElement) => pass(el.isConnected, "not in the document"),
  toHaveFocus: (el: HTMLElement) => pass(document.activeElement === el, "no focus"),
  toHaveAttribute: (el: HTMLElement, name: string, value?: string) =>
    pass(
      value === undefined ? el.hasAttribute(name) : el.getAttribute(name) === value,
      `attribute ${name} is ${el.getAttribute(name)}`,
    ),
  toBeChecked: (el: HTMLElement) => pass(el.getAttribute("aria-checked") === "true", "not checked"),
  toBeDisabled: (el: HTMLButtonElement) => pass(el.disabled, "not disabled"),
  toBeEnabled: (el: HTMLButtonElement) => pass(!el.disabled, "disabled"),
  toHaveAccessibleDescription: (el: HTMLElement, text: string) => {
    const ids = (el.getAttribute("aria-describedby") ?? "").split(" ");
    const got = ids.map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
    return pass(got === text, `description is "${got}"`);
  },
  toHaveTextContent: (el: HTMLElement, text: string) =>
    pass((el.textContent ?? "").includes(text), `text is "${el.textContent}"`),
  toHaveStyle: (el: HTMLElement, style: Record<string, string>) =>
    pass(
      Object.entries(style).every(([k, v]) => el.style.getPropertyValue(k) === v),
      `style is ${el.getAttribute("style")}`,
    ),
});

let n = 0;
function item(extra: Partial<GiftItem> = {}): GiftItem {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    kind: "item",
    name: `Voce ${n}`,
    url: null,
    amountCents: null,
    notes: null,
    promised: false,
    promisedBy: null,
    deletedAt: null,
    version: 1,
    createdAt: `2026-12-01T10:00:${String(n).padStart(2, "0")}Z`,
    ...extra,
  };
}
function got(itemId: string | null, extra: Partial<GiftReceived> = {}): GiftReceived {
  n += 1;
  return {
    id: `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    itemId,
    giver: "Anna Rossi",
    what: itemId ? null : "Busta",
    amountCents: null,
    receivedOn: "2026-12-03",
    thankedOn: null,
    notes: null,
    deletedAt: null,
    version: 1,
    createdAt: "2026-12-03T10:00:00Z",
    ...extra,
  };
}

const onMarkReceived = vi.fn();
const onShowReceived = vi.fn();
/** The panel with the screen's "+" beside it: the command that adds lives in the page header. */
function renderPanel(props: Partial<ItemsPanelProps> = {}) {
  const panel = createRef<ItemsPanelHandle>();
  return render(
    <>
      {props.canWrite === false ? null : (
        <button type="button" onClick={() => panel.current?.openNew()}>
          Aggiungi un regalo
        </button>
      )}
      <ItemsPanel
        ref={panel}
        items={[]}
        received={[]}
        canWrite
        atLimit={false}
        onMarkReceived={onMarkReceived}
        onShowReceived={onShowReceived}
        {...props}
      />
    </>,
  );
}
const ok = (version = 2) => ({ ok: true as const, data: { version } });

beforeEach(() => {
  vi.clearAllMocks();
  n = 0;
});
afterEach(() => {
  cleanup();
});

describe("AC3 add and edit an item", () => {
  it("AC3: the type has no preselection and the errors go under the fields, focus on the first", async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole("button", { name: "Aggiungi un regalo" }));
    expect(screen.getByRole("radio", { name: "Regalo" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Quota" })).not.toBeChecked();

    await user.click(screen.getByRole("button", { name: "Aggiungi" }));
    expect(screen.getByText("Scegli se è un regalo o una quota.")).toBeVisible();
    expect(screen.getByText("Scrivi il nome del regalo.")).toBeVisible();
    expect(screen.getByRole("radio", { name: "Regalo" })).toHaveFocus();
    expect(actions.addItemAction).not.toHaveBeenCalled();
  });

  it("AC3: a link that is not http(s) and a bad amount are refused before sending", async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole("button", { name: "Aggiungi un regalo" }));
    await user.click(screen.getByRole("radio", { name: "Regalo" }));
    await user.type(screen.getByLabelText("Nome"), "Servizio di piatti");
    await user.type(screen.getByLabelText("Link (facoltativo)"), "javascript:alert(1)");
    await user.type(screen.getByLabelText("Prezzo indicativo"), "abc");
    await user.click(screen.getByRole("button", { name: "Aggiungi" }));
    expect(
      screen.getByText("Scrivi un indirizzo che inizia con http:// o https://."),
    ).toBeVisible();
    expect(screen.getByText("Scrivi un importo valido, come 95,50.")).toBeVisible();
    expect(actions.addItemAction).not.toHaveBeenCalled();
  });

  it("AC3: saves a new Regalo in cents and the focus goes to its row", async () => {
    const user = userEvent.setup();
    const created = item({ name: "Servizio di piatti" });
    actions.addItemAction.mockResolvedValue({ ok: true, data: { itemId: created.id } });
    const view = renderPanel();
    await user.click(screen.getByRole("button", { name: "Aggiungi un regalo" }));
    await user.click(screen.getByRole("radio", { name: "Regalo" }));
    await user.type(screen.getByLabelText("Nome"), "Servizio di piatti");
    await user.type(screen.getByLabelText("Prezzo indicativo"), "95,50");
    await user.click(screen.getByRole("button", { name: "Aggiungi" }));
    await waitFor(() =>
      expect(actions.addItemAction).toHaveBeenCalledWith({
        kind: "item",
        name: "Servizio di piatti",
        url: null,
        amountCents: 9550,
        notes: null,
      }),
    );
    // the page refreshes with the new row: the focus lands on it
    view.rerender(
      <>
        {null}
        <ItemsPanel
          items={[created]}
          received={[]}
          canWrite
          atLimit={false}
          onMarkReceived={onMarkReceived}
          onShowReceived={onShowReceived}
        />
      </>,
    );
    await waitFor(() => expect(document.getElementById(`item-${created.id}`)).toHaveFocus());
  });

  it("AC3: a Quota goal of 0 is sent as 0 (a value, P8)", async () => {
    const user = userEvent.setup();
    actions.addItemAction.mockResolvedValue({ ok: true, data: { itemId: "x" } });
    renderPanel();
    await user.click(screen.getByRole("button", { name: "Aggiungi un regalo" }));
    await user.click(screen.getByRole("radio", { name: "Quota" }));
    await user.type(screen.getByLabelText("Nome"), "Viaggio");
    await user.type(screen.getByLabelText("Obiettivo"), "0");
    expect(screen.getByText("Lascia vuoto se non c'è un obiettivo.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Aggiungi" }));
    await waitFor(() =>
      expect(actions.addItemAction).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "fund", amountCents: 0 }),
      ),
    );
  });

  it("AC3: the external link opens in a new tab without referrer, as a plain anchor (AC14)", () => {
    renderPanel({ items: [item({ name: "Frullatore", url: "https://example.invalid/x" })] });
    const link = screen.getByRole("link", { name: /Apri il link/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("href", "https://example.invalid/x");
    expect(link).toHaveTextContent("(si apre in una nuova scheda)");
  });

  it("AC3: a stored link that is not http(s) renders no anchor (AC14)", () => {
    renderPanel({ items: [item({ name: "Frullatore", url: "javascript:alert(1)" })] });
    expect(screen.queryByRole("link", { name: /Apri il link/ })).toBeNull();
  });

  it("AC3: read-only has no commands and says so", () => {
    renderPanel({ items: [item({ name: "Frullatore" })], canWrite: false });
    expect(screen.queryByRole("button", { name: /Aggiungi|Segna|Altre azioni/ })).toBeNull();
    expect(screen.getByText("Puoi guardare la lista, ma non modificarla.")).toBeVisible();
  });

  it("DES-11: the type is disabled with its reason when live received gifts exist", async () => {
    const user = userEvent.setup();
    const fund = item({ kind: "fund", name: "Viaggio" });
    renderPanel({ items: [fund], received: [got(fund.id, { amountCents: 5000 })] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Viaggio" }));
    await user.click(screen.getByRole("button", { name: "Modifica" }));
    expect(screen.getByRole("radio", { name: "Quota" })).toBeDisabled();
    expect(
      screen.getByText("Non puoi cambiare il tipo: ci sono già regali ricevuti per questa voce."),
    ).toBeVisible();
  });

  it("AC10: the type is disabled with the choices reason when guests have chosen it", async () => {
    const user = userEvent.setup();
    const g = item({ name: "Frullatore" });
    renderPanel({ items: [g], reservations: [choice(g.id)] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    await user.click(screen.getByRole("button", { name: "Modifica" }));
    expect(screen.getByRole("radio", { name: "Regalo" })).toBeDisabled();
    expect(
      screen.getByText(
        "Il tipo non si cambia: ci sono già delle scelte degli invitati. Toglile prima.",
      ),
    ).toBeVisible();
  });

  it("DES-11: with only deleted received gifts the type can change", async () => {
    const user = userEvent.setup();
    const g = item({ name: "Frullatore" });
    renderPanel({ items: [g], received: [got(g.id, { deletedAt: "2026-12-04T10:00:00Z" })] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    await user.click(screen.getByRole("button", { name: "Modifica" }));
    expect(screen.getByRole("radio", { name: "Regalo" })).toBeEnabled();
  });
});

describe("AC11 edit conflict", () => {
  it("AC11: a conflict opens the existing dialog with readable values and nothing is overwritten", async () => {
    const user = userEvent.setup();
    const g = item({ name: "Frullatore", amountCents: 5000 });
    actions.updateItemAction.mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "x",
      conflict: {
        current: {
          kind: "item",
          name: "Frullatore",
          amountCents: 9550,
          promise: "by:Anna",
          version: 2,
        },
        changedByName: "Jolanda",
        changedAt: "2026-12-05T10:00:00Z",
      },
    });
    renderPanel({ items: [g] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    await user.click(screen.getByRole("button", { name: "Modifica" }));
    const money = screen.getByLabelText("Prezzo indicativo");
    await user.clear(money);
    await user.type(money, "60");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("ha modificato questo elemento («Frullatore»)");
    await user.click(within(dialog).getByRole("button", { name: "Vedi cosa è cambiato" }));
    expect(within(dialog).getByText(/€\s?95,50/)).toBeVisible();
    expect(within(dialog).getByText("Promesso da Anna")).toBeVisible();
    expect(actions.updateItemAction).toHaveBeenCalledTimes(1);
  });

  it("AC11: a server error with a field is shown under that field (kind_locked)", async () => {
    const user = userEvent.setup();
    const g = item({ name: "Frullatore" });
    actions.updateItemAction.mockResolvedValue({
      ok: false,
      code: "kind_locked",
      message: "Non puoi cambiare il tipo: ci sono già regali ricevuti per questa voce.",
      field: "kind",
    });
    renderPanel({ items: [g] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    await user.click(screen.getByRole("button", { name: "Modifica" }));
    await user.click(screen.getByRole("radio", { name: "Quota" }));
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByText(/Non puoi cambiare il tipo/)).toBeVisible();
  });
});

describe("AC4 states and promise", () => {
  it("AC4: states in text, with who and when", () => {
    const a = item({ name: "Piatti" });
    const b = item({ name: "Pentole", promised: true, promisedBy: "Zii di Marco" });
    const c = item({ name: "Lenzuola", promised: true });
    const d = item({ name: "Forno", promised: true, promisedBy: "Zia" });
    renderPanel({ items: [a, b, c, d], received: [got(d.id)] });
    expect(screen.getByText("Da regalare")).toBeVisible();
    expect(screen.getByText("Promesso da Zii di Marco")).toBeVisible();
    expect(screen.getByText("Promesso")).toBeVisible();
    // received wins over the promise, which is kept but hidden
    expect(screen.getByText("Ricevuto da Anna Rossi, il 3 dic 2026")).toBeVisible();
    expect(screen.queryByText("Promesso da Zia")).toBeNull();
    expect(screen.getByRole("button", { name: "Vedi il regalo ricevuto: Forno" })).toBeVisible();
  });

  it("AC4: 'Vedi il regalo ricevuto' hands the received id to the screen", async () => {
    const user = userEvent.setup();
    const d = item({ name: "Forno" });
    const r = got(d.id);
    renderPanel({ items: [d], received: [r], canWrite: false });
    await user.click(screen.getByRole("button", { name: "Vedi il regalo ricevuto: Forno" }));
    expect(onShowReceived).toHaveBeenCalledWith(r.id);
  });

  it("AC4: 'Segna ricevuto' asks the screen to open the received sheet for the item", async () => {
    const user = userEvent.setup();
    const g = item({ name: "Piatti" });
    renderPanel({ items: [g] });
    await user.click(screen.getByRole("button", { name: "Segna ricevuto: Piatti" }));
    expect(onMarkReceived).toHaveBeenCalledWith(g.id);
  });

  it("AC4: 'Segna promesso' asks 'Da chi (facoltativo)' and works with it empty (DES-10)", async () => {
    const user = userEvent.setup();
    const g = item({ name: "Piatti" });
    actions.setPromisedAction.mockResolvedValue(ok());
    renderPanel({ items: [g] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Piatti" }));
    await user.click(screen.getByRole("button", { name: "Segna promesso" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Da chi (facoltativo)")).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: "Segna promesso" }));
    await waitFor(() =>
      expect(actions.setPromisedAction).toHaveBeenCalledWith({
        id: g.id,
        version: 1,
        promised: true,
        promisedBy: null,
      }),
    );
  });

  it("AC4: 'Segna promesso' sends who promised", async () => {
    const user = userEvent.setup();
    const g = item({ name: "Piatti" });
    actions.setPromisedAction.mockResolvedValue(ok());
    renderPanel({ items: [g] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Piatti" }));
    await user.click(screen.getByRole("button", { name: "Segna promesso" }));
    await user.type(screen.getByLabelText("Da chi (facoltativo)"), " Zii di Marco ");
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Segna promesso" }),
    );
    await waitFor(() =>
      expect(actions.setPromisedAction).toHaveBeenCalledWith(
        expect.objectContaining({ promised: true, promisedBy: "Zii di Marco" }),
      ),
    );
  });

  it("AC6: 'Segna promesso' that loses to a reservation closes, names who, reloads and focuses the row", async () => {
    const user = userEvent.setup();
    const g = item({ name: "Piatti" });
    actions.setPromisedAction.mockResolvedValue({
      ok: false,
      code: "item_reserved",
      message: "L'ha appena prenotato Famiglia Verdi.",
    });
    renderPanel({ items: [g] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Piatti" }));
    await user.click(screen.getByRole("button", { name: "Segna promesso" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Segna promesso" }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("L'ha appena prenotato Famiglia Verdi.", {
        description: "«Piatti»",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(nav.refresh).toHaveBeenCalled();
    await waitFor(() => expect(document.getElementById(`item-${g.id}`)).toHaveFocus());
  });

  it("AC4: 'Togli promesso' is immediate with a toast whose Annulla puts the promise back", async () => {
    const user = userEvent.setup();
    const g = item({ name: "Pentole", promised: true, promisedBy: "Zii" });
    actions.setPromisedAction.mockResolvedValue(ok(2));
    renderPanel({ items: [g] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Pentole" }));
    await user.click(screen.getByRole("button", { name: "Togli promesso" }));
    await waitFor(() =>
      expect(actions.setPromisedAction).toHaveBeenCalledWith({
        id: g.id,
        version: 1,
        promised: false,
        promisedBy: null,
      }),
    );
    const call = vi.mocked(toast).mock.calls.find(([m]) => m === "Promesso tolto");
    const options = call?.[1] as {
      duration: number;
      action: { label: string; onClick: () => void };
    };
    expect(options.duration).toBeGreaterThanOrEqual(8000);
    expect(options.action.label).toBe("Annulla");
    actions.setPromisedAction.mockResolvedValue(ok(3));
    options.action.onClick();
    await waitFor(() =>
      expect(actions.setPromisedAction).toHaveBeenLastCalledWith({
        id: g.id,
        version: 2,
        promised: true,
        promisedBy: "Zii",
      }),
    );
  });
});

describe("AC5 Quota", () => {
  const fund = (goal: number | null) => item({ kind: "fund", name: "Viaggio", amountCents: goal });
  const gift = (f: GiftItem, cents: number, giver = "Anna") =>
    got(f.id, { amountCents: cents, giver });

  it("AC5: raised of goal with the bar and 40%", () => {
    const f = fund(300000);
    renderPanel({ items: [f], received: [gift(f, 120000)] });
    expect(screen.getByText(/€\s?1\.200 raccolti di €\s?3\.000/)).toBeVisible();
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "40");
    expect(bar).toHaveAttribute("aria-valuetext", "40 per cento");
    expect(screen.getByText("40%")).toBeVisible();
  });

  it("AC5: no goal, or a goal of 0, shows the raised amount without bar or percent (P8)", () => {
    const a = fund(null);
    const b = fund(0);
    renderPanel({ items: [a, b], received: [gift(a, 120000), gift(b, 5000)] });
    expect(screen.getByText(/€\s?1\.200 raccolti$/)).toBeVisible();
    expect(screen.getByText(/€\s?50 raccolti$/)).toBeVisible();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("AC5: a Quota with goal 0 has no amount in its header, like one without goal (P8)", () => {
    renderPanel({ items: [fund(0)] });
    expect(screen.getByText("Quota")).toBeVisible();
    expect(screen.queryByText(/Quota ·/)).toBeNull();
  });

  it("AC4: a Regalo with a price shows it after a spaced dot", () => {
    renderPanel({ items: [item({ amountCents: 9500 })] });
    expect(screen.getByText(/^Regalo · €\s?95(,00)?$/)).toBeVisible();
  });

  it("AC5: nothing yet says so", () => {
    renderPanel({ items: [fund(300000)] });
    expect(screen.getByText("Nessun contributo ancora")).toBeVisible();
  });

  it("AC5: over the goal the bar is full (capped at 100) and the text says it", () => {
    const f = fund(100000);
    renderPanel({ items: [f], received: [gift(f, 340000)] });
    expect(screen.getByText(/Obiettivo raggiunto · €\s?3\.400 di €\s?1\.000/)).toBeVisible();
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "100");
    expect(bar.firstElementChild).toHaveStyle({ width: "100%" });
    expect(screen.getByText("340%")).toBeVisible();
  });

  it("AC5: deleted contributions are not counted and the contributions open on request", async () => {
    const user = userEvent.setup();
    const f = fund(300000);
    renderPanel({
      items: [f],
      received: [
        gift(f, 120000, "Zii di Marco"),
        { ...gift(f, 99900, "Eliminato"), deletedAt: "2026-12-04T10:00:00Z" },
      ],
    });
    const toggle = screen.getByRole("button", { name: "Contributi (1)" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Zii di Marco · €\s?1\.200 · 3 dic 2026/)).toBeVisible();
    expect(screen.queryByText(/Eliminato/)).toBeNull();
  });
});

describe("AC10 delete with Annulla", () => {
  it("AC10: no received gifts, immediate, toast with Annulla for at least 8 s that restores", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Piatti" });
    const b = item({ name: "Pentole" });
    actions.removeItemAction.mockResolvedValue(ok(2));
    actions.restoreItemAction.mockResolvedValue(ok(3));
    renderPanel({ items: [a, b] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Piatti" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() =>
      expect(actions.removeItemAction).toHaveBeenCalledWith({ id: a.id, version: 1 }),
    );
    // the focus moves to the next row
    await waitFor(() => expect(document.getElementById(`item-${b.id}`)).toHaveFocus());
    const call = vi.mocked(toast).mock.calls.find(([m]) => m === "Voce eliminata");
    const options = call?.[1] as {
      duration: number;
      action: { label: string; onClick: () => void };
    };
    expect(options.duration).toBeGreaterThanOrEqual(8000);
    options.action.onClick();
    await waitFor(() =>
      expect(actions.restoreItemAction).toHaveBeenCalledWith({ id: a.id, version: 2 }),
    );
  });

  it("AC10: after Annulla the focus stays on the restored row even if the toast steals it back", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Piatti" });
    const b = item({ name: "Pentole" });
    actions.removeItemAction.mockResolvedValue(ok(2));
    actions.restoreItemAction.mockResolvedValue(ok(3));
    renderPanel({ items: [a, b] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Piatti" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(document.getElementById(`item-${b.id}`)).toHaveFocus());
    const options = vi
      .mocked(toast)
      .mock.calls.find(([m]) => m === "Voce eliminata")?.[1] as unknown as {
      action: { onClick: () => void };
    };
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      options.action.onClick();
      await waitFor(() => expect(document.getElementById(`item-${a.id}`)).toHaveFocus());
      // Sonner gives the focus back to the next row as the toast closes
      document.getElementById(`item-${b.id}`)?.focus();
      await vi.advanceTimersByTimeAsync(600);
      expect(document.getElementById(`item-${a.id}`)).toHaveFocus();
    } finally {
      vi.useRealTimers();
    }
  });

  it("AC10: deleting the last row sends the focus to the title", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Piatti" });
    actions.removeItemAction.mockResolvedValue(ok(2));
    renderPanel({ items: [a] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Piatti" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Lista", level: 2 })).toHaveFocus(),
    );
  });

  it("AC10: with received gifts a confirmation says they stay, focus on Annulla; Elimina deletes", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Fondo", kind: "fund" });
    actions.removeItemAction.mockResolvedValue(ok(2));
    renderPanel({
      items: [a],
      received: [
        got(a.id, { amountCents: 100 }),
        got(a.id, { amountCents: 200 }),
        got(a.id, { amountCents: 300 }),
      ],
    });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Fondo" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Eliminare «Fondo»?")).toBeVisible();
    expect(
      within(dialog).getByText("I 3 regali ricevuti restano, come fuori lista."),
    ).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Annulla" })).toHaveFocus();
    expect(actions.removeItemAction).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(actions.removeItemAction).toHaveBeenCalledTimes(1));
  });

  it("AC10: one received gift uses the singular", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Forno" });
    renderPanel({ items: [a], received: [got(a.id)] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Forno" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Il regalo ricevuto resta, come fuori lista.")).toBeVisible();
  });

  it("AC10: Annulla while cancelling the confirmation deletes nothing", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Forno" });
    renderPanel({ items: [a], received: [got(a.id)] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Forno" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    await user.click(await screen.findByRole("button", { name: "Annulla" }));
    expect(actions.removeItemAction).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("AC10/AC11: an undo that cannot restore shows the message and does not claim success", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Piatti" });
    actions.removeItemAction.mockResolvedValue(ok(2));
    actions.restoreItemAction.mockResolvedValue({
      ok: false,
      code: "item_already_received",
      message: "Non posso ripristinarlo: la voce ha già un regalo ricevuto.",
    });
    renderPanel({ items: [a] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Piatti" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(actions.removeItemAction).toHaveBeenCalled());
    const call = vi.mocked(toast).mock.calls.find(([m]) => m === "Voce eliminata");
    (call?.[1] as unknown as { action: { onClick: () => void } }).action.onClick();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Non posso ripristinarlo: la voce ha già un regalo ricevuto.",
        { description: "«Piatti»" },
      ),
    );
  });

  it("AC11: a delete that meets a newer version reloads the page", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Piatti" });
    actions.removeItemAction.mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "x",
      conflict: { current: null, changedByName: null, changedAt: null },
    });
    renderPanel({ items: [a] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Piatti" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalled();
  });
});

function choice(itemId: string, extra: Partial<GiftReservation> = {}): GiftReservation {
  n += 1;
  return {
    id: `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    itemId,
    kind: "item",
    groupId: "30000000-0000-4000-8000-000000000001",
    guestId: null,
    createdAt: "2026-12-05T10:00:00Z",
    label: "Famiglia Verdi",
    active: true,
    ...extra,
  };
}
const toastOptions = (message: string) =>
  vi.mocked(toast).mock.calls.find(([m]) => m === message)?.[1] as unknown as
    { duration: number; action?: { label: string; onClick: () => void } } | undefined;

describe("R-15 guests' choices on the couple's list", () => {
  it("AC8: a reserved Regalo says 'Prenotato da', with icon, distinct from Promesso and Ricevuto", () => {
    const a = item({ name: "Frullatore" });
    renderPanel({ items: [a], reservations: [choice(a.id)] });
    const row = screen.getByTestId("item-row");
    expect(row).toHaveTextContent("Prenotato da Famiglia Verdi");
    expect(row.querySelector("svg.lucide-bookmark-check")).not.toBeNull();
    expect(row).not.toHaveTextContent("Promesso");
    expect(row).not.toHaveTextContent("Da regalare");
    expect(row).not.toHaveTextContent("Ricevuto");
  });

  it("AC8: order is Ricevuto, Prenotato, Promesso, Da regalare, then the order of writing", () => {
    const free = item({ name: "Libera" });
    const promised = item({ name: "Promessa", promised: true, promisedBy: "Zia" });
    const reserved = item({ name: "Prenotata" });
    const done = item({ name: "Arrivata" });
    renderPanel({
      items: [free, promised, reserved, done],
      received: [got(done.id)],
      reservations: [choice(reserved.id)],
    });
    const names = screen
      .getAllByTestId("item-row")
      .map((r) => within(r).getByRole("heading").textContent);
    expect(names).toEqual(["Arrivata", "Prenotata", "Promessa", "Libera"]);
  });

  it("AC8: received and reserved stays Ricevuto and shows 'Prenotato da' below (BR3)", () => {
    const a = item({ name: "Forno" });
    renderPanel({ items: [a], received: [got(a.id)], reservations: [choice(a.id)] });
    const row = screen.getByTestId("item-row");
    expect(row).toHaveTextContent("Ricevuto da Anna Rossi");
    expect(row).toHaveTextContent("Prenotato da Famiglia Verdi");
  });

  it("AC8: no name says 'un invitato'; a recipient without an active link says so in text", () => {
    const a = item({ name: "Forno" });
    const b = item({ name: "Tostapane" });
    renderPanel({
      items: [a, b],
      reservations: [choice(a.id, { label: null, active: null }), choice(b.id, { active: false })],
    });
    const [first, second] = screen.getAllByTestId("item-row");
    expect(first).toHaveTextContent("Prenotato da un invitato");
    expect(first).not.toHaveTextContent("non più tra i link attivi");
    expect(second).toHaveTextContent("non più tra i link attivi");
  });

  it("AC9: a reserved Regalo has 'Togli prenotazione' and no 'Segna promesso'", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Frullatore" });
    renderPanel({ items: [a], reservations: [choice(a.id)] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    expect(screen.getByRole("button", { name: "Togli prenotazione: Frullatore" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Segna promesso" })).toBeNull();
  });

  it("AC9/D7: the confirmation says nobody is told, focus on Annulla; confirming removes with Annulla >= 8 s", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Frullatore" });
    const r = choice(a.id);
    actions.removeReservationAction.mockResolvedValue({
      ok: true,
      data: { itemId: a.id, kind: "item", groupId: r.groupId, guestId: null },
    });
    actions.restoreReservationAction.mockResolvedValue({ ok: true, data: { reservationId: "x" } });
    renderPanel({ items: [a], reservations: [r] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    await user.click(screen.getByRole("button", { name: "Togli prenotazione: Frullatore" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Togliere la prenotazione?")).toBeVisible();
    expect(
      within(dialog).getByText(
        "Togliere la prenotazione di Famiglia Verdi? Non riceverà nessun avviso: diglielo tu.",
      ),
    ).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Annulla" })).toHaveFocus();
    expect(actions.removeReservationAction).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Togli prenotazione" }));
    await waitFor(() => expect(actions.removeReservationAction).toHaveBeenCalledWith({ id: r.id }));
    await waitFor(() => expect(toastOptions("Prenotazione tolta.")).toBeDefined());
    const options = toastOptions("Prenotazione tolta.");
    expect(options?.duration).toBeGreaterThanOrEqual(8000);
    options?.action?.onClick();
    await waitFor(() =>
      expect(actions.restoreReservationAction).toHaveBeenCalledWith({
        itemId: a.id,
        groupId: r.groupId,
        guestId: null,
      }),
    );
  });

  it("AC17/BR15: an invitation's choice shows its names, and Annulla puts it back on the invitation", async () => {
    const user = userEvent.setup();
    const SPLIT = "40000000-0000-4000-8000-000000000001";
    const a = item({ name: "Frullatore" });
    const r = {
      ...choice(a.id, { groupId: null, label: "Marta, Luca e Sofia" }),
      splitId: SPLIT,
    };
    actions.removeReservationAction.mockResolvedValue({
      ok: true,
      data: { itemId: a.id, kind: "item", groupId: null, guestId: null, splitId: SPLIT },
    });
    actions.restoreReservationAction.mockResolvedValue({ ok: true, data: { reservationId: "x" } });
    renderPanel({ items: [a], reservations: [r] });
    // the names of the invitation, never the name of the group
    expect(screen.getByTestId("item-row")).toHaveTextContent("Prenotato da Marta, Luca e Sofia");
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    await user.click(screen.getByRole("button", { name: "Togli prenotazione: Frullatore" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Togli prenotazione" }));
    await waitFor(() => expect(toastOptions("Prenotazione tolta.")).toBeDefined());
    toastOptions("Prenotazione tolta.")?.action?.onClick();
    await waitFor(() =>
      expect(actions.restoreReservationAction).toHaveBeenCalledWith({
        itemId: a.id,
        groupId: null,
        guestId: null,
        splitId: SPLIT,
      }),
    );
  });

  it("AC9: Annulla in the confirmation gives the focus back to 'Altre azioni'", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Frullatore" });
    renderPanel({ items: [a], reservations: [choice(a.id)] });
    const more = screen.getByRole("button", { name: "Altre azioni: Frullatore" });
    await user.click(more);
    await user.click(screen.getByRole("button", { name: "Togli prenotazione: Frullatore" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Annulla" }),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Altre azioni: Frullatore" })).toHaveFocus(),
    );
  });

  it("REV-22: an unnamed recipient starts the delete sentence with a capital", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Frullatore" });
    renderPanel({ items: [a], reservations: [choice(a.id, { label: null, active: null })] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      "Un invitato l'ha prenotato: sparirà dalla sua pagina.",
    );
  });

  it("AC9: without an active link the confirmation adds that the item stays taken", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Frullatore" });
    renderPanel({ items: [a], reservations: [choice(a.id, { active: false })] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    await user.click(screen.getByRole("button", { name: "Togli prenotazione: Frullatore" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "Non ha più un link attivo: la voce resta presa finché non la togli.",
    );
  });

  it("AC9: Annulla in the confirmation takes nothing away", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Frullatore" });
    renderPanel({ items: [a], reservations: [choice(a.id)] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    await user.click(screen.getByRole("button", { name: "Togli prenotazione: Frullatore" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Annulla" }),
    );
    expect(actions.removeReservationAction).not.toHaveBeenCalled();
  });

  it("AC9: already taken away from another tab is a fact: 'Prenotazione tolta.' with nothing to undo", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Frullatore" });
    actions.removeReservationAction.mockResolvedValue({ ok: true, data: null });
    renderPanel({ items: [a], reservations: [choice(a.id)] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    await user.click(screen.getByRole("button", { name: "Togli prenotazione: Frullatore" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Togli prenotazione",
      }),
    );
    await waitFor(() => expect(toastOptions("Prenotazione tolta.")).toBeDefined());
    expect(toastOptions("Prenotazione tolta.")?.action).toBeUndefined();
  });

  it.each([
    ["item_taken", "Non posso ripristinarla: l'ha già presa qualcun altro."],
    ["item_deleted", "Non posso ripristinarla: la voce non c'è più."],
    ["target_gone", "Non posso ripristinarla: l'invitato non c'è più."],
  ])(
    "AC9: an Annulla that cannot restore says why (%s) and claims nothing",
    async (code, message) => {
      const user = userEvent.setup();
      const a = item({ name: "Frullatore" });
      actions.removeReservationAction.mockResolvedValue({
        ok: true,
        data: { itemId: a.id, kind: "item", groupId: "g", guestId: null },
      });
      actions.restoreReservationAction.mockResolvedValue({ ok: false, code, message });
      renderPanel({ items: [a], reservations: [choice(a.id)] });
      await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
      await user.click(screen.getByRole("button", { name: "Togli prenotazione: Frullatore" }));
      await user.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", {
          name: "Togli prenotazione",
        }),
      );
      await waitFor(() => expect(toastOptions("Prenotazione tolta.")).toBeDefined());
      toastOptions("Prenotazione tolta.")?.action?.onClick();
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(message, { description: "«Frullatore»" }),
      );
    },
  );

  it("AC8: a Quota shows 'Partecipano: N' and the names on request", async () => {
    const user = userEvent.setup();
    const f = item({ name: "Viaggio", kind: "fund" });
    renderPanel({
      items: [f],
      reservations: [
        choice(f.id, { kind: "fund", label: "Famiglia Verdi" }),
        choice(f.id, { kind: "fund", label: null, active: null }),
      ],
    });
    const row = screen.getByTestId("item-row");
    expect(row).toHaveTextContent("Partecipano: 2");
    expect(row).not.toHaveTextContent("Famiglia Verdi");
    await user.click(screen.getByRole("button", { name: "Partecipanti (2)" }));
    expect(row).toHaveTextContent("Famiglia Verdi");
    expect(row).toHaveTextContent("un invitato");
    expect(row).not.toHaveTextContent("Prenotato da");
  });

  it("AC9: 'Togli partecipazione' is immediate, with Annulla >= 8 s", async () => {
    const user = userEvent.setup();
    const f = item({ name: "Viaggio", kind: "fund" });
    const r = choice(f.id, {
      kind: "fund",
      guestId: "40000000-0000-4000-8000-000000000001",
      groupId: null,
    });
    actions.removeReservationAction.mockResolvedValue({
      ok: true,
      data: { itemId: f.id, kind: "fund", groupId: null, guestId: r.guestId },
    });
    actions.restoreReservationAction.mockResolvedValue({ ok: true, data: { reservationId: "x" } });
    renderPanel({ items: [f], reservations: [r] });
    await user.click(screen.getByRole("button", { name: "Partecipanti (1)" }));
    await user.click(
      screen.getByRole("button", { name: "Togli partecipazione: Famiglia Verdi · Viaggio" }),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(actions.removeReservationAction).toHaveBeenCalledWith({ id: r.id }));
    await waitFor(() => expect(toastOptions("Partecipazione tolta.")).toBeDefined());
    const options = toastOptions("Partecipazione tolta.");
    expect(options?.duration).toBeGreaterThanOrEqual(8000);
    options?.action?.onClick();
    await waitFor(() =>
      expect(actions.restoreReservationAction).toHaveBeenCalledWith({
        itemId: f.id,
        groupId: null,
        guestId: r.guestId,
      }),
    );
  });

  it("AC8: read-only sees the choices and has no command", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Frullatore" });
    const f = item({ name: "Viaggio", kind: "fund" });
    renderPanel({
      canWrite: false,
      items: [a, f],
      reservations: [choice(a.id), choice(f.id, { kind: "fund" })],
    });
    expect(screen.getByText("Prenotato da Famiglia Verdi")).toBeVisible();
    expect(screen.getByText("Partecipano: 1")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Partecipanti (1)" }));
    expect(screen.queryByRole("button", { name: /Togli/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Altre azioni/ })).toBeNull();
  });

  it("AC10: deleting a reserved Regalo asks, naming the recipient; Elimina deletes", async () => {
    const user = userEvent.setup();
    const a = item({ name: "Frullatore" });
    actions.removeItemAction.mockResolvedValue(ok(2));
    renderPanel({ items: [a], reservations: [choice(a.id)] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Frullatore" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Famiglia Verdi l'ha prenotato: sparirà dalla sua pagina.");
    expect(actions.removeItemAction).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(actions.removeItemAction).toHaveBeenCalledTimes(1));
  });

  it("AC10: deleting a Quota with participants (and received gifts) says both", async () => {
    const user = userEvent.setup();
    const f = item({ name: "Viaggio", kind: "fund" });
    renderPanel({
      items: [f],
      received: [got(f.id, { amountCents: 100 })],
      reservations: [choice(f.id, { kind: "fund" }), choice(f.id, { kind: "fund", label: "Anna" })],
    });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Viaggio" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("2 invitati partecipano: sparirà dalle loro pagine.");
    expect(dialog).toHaveTextContent("Il regalo ricevuto resta, come fuori lista.");
  });

  it("AC10: a Quota with a single participant uses the singular", async () => {
    const user = userEvent.setup();
    const f = item({ name: "Viaggio", kind: "fund" });
    renderPanel({ items: [f], reservations: [choice(f.id, { kind: "fund" })] });
    await user.click(screen.getByRole("button", { name: "Altre azioni: Viaggio" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      "1 invitato partecipa: sparirà dalla sua pagina.",
    );
  });
});

describe("empty and list order", () => {
  it("shows the empty text, with the invitation to add only when writing", () => {
    const { unmount } = renderPanel();
    expect(
      screen.getByText(/Non avete ancora scritto una lista\. Aggiungi i regali che desiderate\./),
    ).toBeVisible();
    unmount();
    renderPanel({ canWrite: false });
    expect(screen.queryByText(/Aggiungi i regali/)).toBeNull();
  });

  it("skips deleted items and keeps the order of writing", () => {
    renderPanel({
      items: [
        item({ name: "Seconda", createdAt: "2026-12-02T10:00:00Z" }),
        item({ name: "Prima", createdAt: "2026-12-01T10:00:00Z" }),
        item({ name: "Via", deletedAt: "2026-12-03T10:00:00Z" }),
      ],
    });
    const rows = screen.getAllByTestId("item-row");
    expect(rows.map((r) => within(r).getByRole("heading").textContent)).toEqual([
      "Prima",
      "Seconda",
    ]);
  });
});

describe("writes with no answer name the item and leave no button busy", () => {
  const lost = () => Promise.reject(new TypeError("Failed to fetch"));
  const said = (what: string) =>
    waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(`Non so se ${what} è stata salvata. Controlla.`),
    );
  const open = async (name: string, action: string) => {
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: `Altre azioni: ${name}` }));
    await user.click(screen.getByRole("button", { name: action }));
    return user;
  };

  it("delete", async () => {
    // The screen is read again only once the app answers the probe (REV-1).
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
    actions.removeItemAction.mockImplementation(lost);
    renderPanel({ items: [item({ name: "Piatti" })] });
    await open("Piatti", "Elimina");
    await said("l'eliminazione di «Piatti»");
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Segna ricevuto: Piatti" })).toBeEnabled();
  });

  it("'Togli promesso', and two in a row each with its own message", async () => {
    actions.setPromisedAction.mockImplementation(lost);
    renderPanel({
      items: [item({ name: "Piatti", promised: true }), item({ name: "Forno", promised: true })],
    });
    await open("Piatti", "Togli promesso");
    await open("Forno", "Togli promesso");
    await said("la promessa su «Piatti»");
    await said("la promessa su «Forno»");
    expect(screen.getByRole("button", { name: "Segna ricevuto: Forno" })).toBeEnabled();
  });

  it("a new item: the message is in the form, which keeps what was written", async () => {
    actions.addItemAction.mockImplementation(lost);
    renderPanel();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Aggiungi un regalo" }));
    await user.click(screen.getByRole("radio", { name: "Regalo" }));
    await user.type(screen.getByRole("textbox", { name: "Nome" }), "Vaso");
    await user.click(screen.getByRole("button", { name: "Aggiungi" }));
    const dialog = screen.getByRole("dialog");
    await waitFor(() =>
      expect(dialog).toHaveTextContent("Non so se la voce «Vaso» è stata salvata. Controlla."),
    );
    expect((screen.getByRole("textbox", { name: "Nome" }) as HTMLInputElement).value).toBe("Vaso");
    expect(within(dialog).getByRole("button", { name: "Aggiungi" })).toBeEnabled();
  });
});
