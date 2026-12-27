// @vitest-environment jsdom
// "Foglio per il catering" (FEAT-2026-039): the two choices, the states and what is never stored. Invented names.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import CateringError from "@/app/(app)/invitati/catering/error";
import { CateringScreen } from "./CateringScreen";
import type { CateringData } from "./data";
import { warningText } from "./SendSheet";

vi.mock("next/navigation", () => ({ usePathname: () => "/invitati/catering" }));
afterEach(cleanup);

const person = (id: string, extra: Partial<CateringData["guests"][number]> = {}) => ({
  id,
  firstName: id,
  lastName: null,
  category: "adult" as const,
  tableId: "t1",
  seat: 1,
  spouse: null,
  partyOnly: false,
  deletedAt: null,
  ...extra,
});
const data = (extra: Partial<CateringData> = {}): CateringData => ({
  guests: [person("Ada"), person("Bruno", { seat: 2 }), person("Carla", { seat: 3 })],
  tables: [{ id: "t1", name: "Tavolo 1", capacity: 8, deletedAt: null }],
  answers: [
    ["Ada", { presence: "yes", diet: ["vegan"], dietNote: "noci" }],
    ["Bruno", { presence: "pending", diet: [], dietNote: null }],
    ["Carla", { presence: "no", diet: [], dietNote: null }],
  ],
  couple: "Jolanda & Tito",
  date: "12 giugno 2027",
  place: "Villa dei Cipressi",
  updated: "27 dicembre 2026, 14.32",
  ...extra,
});

describe("CateringScreen", () => {
  it("starts with both choices off, and changes the sheet when they are turned on", async () => {
    const storage = vi.spyOn(Storage.prototype, "setItem");
    const log = vi.spyOn(console, "log");
    render(<CateringScreen data={data()} />);
    const sheet = () => screen.getByTestId("catering-sheet").textContent;
    expect(screen.getByTestId("catering-summary").textContent).toBe(
      "1 persona confermata · 1 non ha ancora risposto",
    );
    expect(sheet()).toContain("Manca 1 risposta");
    expect(sheet()).toContain("noci (posto 1)");
    expect(sheet()).not.toMatch(/Ada|In attesa/);
    expect(screen.getByText("1 persona che ha detto no ha ancora un posto.")).toBeTruthy();

    await userEvent.click(screen.getByRole("switch", { name: "Conta anche chi non ha risposto" }));
    expect(sheet()).toContain("In attesa: 1 (posto 2)");
    await userEvent.click(screen.getByRole("switch", { name: "Scrivi i nomi" }));
    expect(sheet()).toContain("noci (Ada, posto 1)");
    expect(storage).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(window.location.href).not.toMatch(/vegan|noci/);
  });

  it("says that nobody has confirmed, and offers no sheet to send", async () => {
    render(
      <CateringScreen
        data={data({ answers: [["Ada", { presence: "no", diet: [], dietNote: null }]] })}
      />,
    );
    expect(screen.queryByTestId("catering-sheet")).toBeNull();
    expect(screen.queryByRole("button", { name: "Manda" })).toBeNull();
    expect(screen.getByText(/Ancora nessuno ha confermato/)).toBeTruthy();
    await userEvent.click(screen.getByRole("switch", { name: "Conta anche chi non ha risposto" }));
    expect(screen.getByTestId("catering-sheet")).toBeTruthy();
  });

  it("does not say the sheet counts only the couple once the awaited ones are in it", async () => {
    const couple = [person("Tito", { spouse: "A" }), person("Bruno", { seat: 2 })];
    render(<CateringScreen data={data({ guests: couple, answers: [] })} />);
    const line = /il foglio conta solo voi/;
    expect(screen.getByText(line)).toBeTruthy();
    await userEvent.click(screen.getByRole("switch", { name: "Conta anche chi non ha risposto" }));
    expect(screen.queryByText(line)).toBeNull();
  });

  it("gives the focus back to Manda when the sheet closes", async () => {
    render(<CateringScreen data={data()} />);
    const opener = screen.getByRole("button", { name: "Manda" });
    opener.focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("dialog")).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("reads again on Riprova", async () => {
    const retry = vi.fn();
    const reset = vi.fn();
    const props = { error: new Error("boom"), retry, reset };
    render(<CateringError {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(retry).toHaveBeenCalledOnce();
    expect(reset).not.toHaveBeenCalled();
  });

  it("warns about the diets before sending", () => {
    expect(warningText(14)).toBe(
      "Contiene le diete e le allergie di 14 persone. Mandatelo solo a chi cucina.",
    );
    expect(warningText(1)).toContain("di 1 persona.");
    expect(warningText(0)).toContain("Non ci sono diete né allergie");
  });
});
