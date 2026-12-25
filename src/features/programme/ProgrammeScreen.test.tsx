// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  usePathname: () => "/invitati/programma",
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => ({
  addMomentAction: vi.fn(),
  updateMomentAction: vi.fn(),
  deleteMomentAction: vi.fn(),
  restoreMomentAction: vi.fn(),
  setVisibleAction: vi.fn(),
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

import {
  addMomentAction,
  deleteMomentAction,
  restoreMomentAction,
  setVisibleAction,
  updateMomentAction,
} from "./actions";
import { ProgrammeScreen } from "./ProgrammeScreen";
import type { Moment, ProgrammeData } from "./types";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const moment = (id: string, over: Partial<Moment> = {}): Moment => ({
  id,
  version: 1,
  starts: "16:30",
  title: `Momento ${id}`,
  audience: "wedding",
  place: null,
  note: null,
  ...over,
});

const MOMENTS = [
  moment("a", { title: "Cerimonia" }),
  moment("b", { title: "Ballo", starts: "22:00", audience: "all", note: "Scarpe comode" }),
  moment("c", { title: "Spaghettata", starts: "01:00", audience: "party" }),
];

function show(over: Partial<ProgrammeData> = {}) {
  const user = userEvent.setup();
  render(
    <ProgrammeScreen
      moments={MOMENTS}
      visible={false}
      canWrite
      partyGuests={false}
      day="2027-06-12"
      place="Tenuta di Castelvecchio, Fiesole"
      times={{ ceremony: "16:30", party: "21:00" }}
      {...over}
    />,
  );
  return user;
}

const list = () => within(screen.getByTestId("moment-list"));
const preview = () => within(screen.getByTestId("programme-preview"));
const toggle = () => screen.getByRole("switch", { name: "Mostra il programma agli invitati" });

describe("the list", () => {
  it("writes hour, audience and 'Dopo mezzanotte', without the note", () => {
    show();
    expect(list().getByRole("button", { name: "Modifica Cerimonia, 16.30" })).toBeTruthy();
    expect(list().getByText("Solo party")).toBeTruthy();
    expect(list().getByText("Dopo mezzanotte")).toBeTruthy();
    expect(list().queryByText("Scarpe comode")).toBeNull();
  });

  it("is read only for who cannot write: no add, no pencil, the state in words", () => {
    show({ canWrite: false });
    expect(screen.queryByRole("button", { name: "Aggiungi un momento" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Modifica/ })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText("Spento: lo vedete solo voi.")).toBeTruthy();
    expect(screen.getByTestId("programme-preview")).toBeTruthy();
  });

  it("disables 'Aggiungi' at 40 moments and says why", () => {
    show({ moments: Array.from({ length: 40 }, (_, i) => moment(`m${i}`)) });
    const add = screen.getByRole("button", { name: "Aggiungi un momento" });
    expect(add.matches(":disabled")).toBe(true);
    expect(screen.getByText("Avete raggiunto i 40 momenti.")).toBeTruthy();
  });

  it("warns when who comes only to the party would see nothing", () => {
    show({ partyGuests: true, moments: [MOMENTS[0]!] });
    expect(screen.getByTestId("party-notice").textContent).toContain(
      "Chi viene solo al party per ora non vede nessun momento.",
    );
  });

  it("does not warn when a moment is for them", () => {
    show({ partyGuests: true });
    expect(screen.queryByTestId("party-notice")).toBeNull();
  });
});

describe("the preview", () => {
  it("shows each kind of guest their own moments, with the guests' section", async () => {
    const user = show();
    expect(preview().getByText("Anteprima: gli invitati non lo vedono ancora.")).toBeTruthy();
    expect(preview().getByText("sabato 12 giugno 2027")).toBeTruthy();
    expect(preview().getByText("Cerimonia")).toBeTruthy();
    expect(preview().queryByText("Spaghettata")).toBeNull();
    await user.click(preview().getByRole("button", { name: "Chi viene solo al party" }));
    expect(preview().getByText("Spaghettata")).toBeTruthy();
    expect(preview().queryByText("Cerimonia")).toBeNull();
  });

  it("says when a kind of guest sees nothing", async () => {
    const user = show({ moments: [MOMENTS[0]!] });
    await user.click(preview().getByRole("button", { name: "Chi viene solo al party" }));
    expect(
      preview().getByText("Chi viene solo al party per ora non vede nessun programma."),
    ).toBeTruthy();
  });
});

describe("the switch", () => {
  it("cannot be turned on with nothing written", () => {
    show({ moments: [] });
    expect((toggle() as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Scrivete prima un momento.")).toBeTruthy();
  });

  it("asks before showing, and hides at once with 'Annulla'", async () => {
    vi.mocked(setVisibleAction).mockResolvedValue({ ok: true, data: { visible: true } });
    const user = show();
    await user.click(toggle());
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("Mostrare il programma agli invitati?");
    expect(setVisibleAction).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Mostra" }));
    expect(setVisibleAction).toHaveBeenCalledWith({ visible: true });
    await user.click(toggle());
    expect(setVisibleAction).toHaveBeenLastCalledWith({ visible: false });
    expect(mocks.toast).toHaveBeenCalledWith(
      "Programma nascosto agli invitati.",
      expect.objectContaining({ action: expect.objectContaining({ label: "Annulla" }) }),
    );
  });
});

describe("the sheet", () => {
  it("asks for hour and title, and starts from 'Solo matrimonio'", async () => {
    const user = show();
    await user.click(screen.getByRole("button", { name: "Aggiungi un momento" }));
    const sheet = within(screen.getByRole("dialog"));
    expect(sheet.getByRole("radio", { name: "Solo matrimonio" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    await user.click(sheet.getByRole("button", { name: "Salva" }));
    expect(sheet.getByText("Scrivete l'ora.")).toBeTruthy();
    expect(sheet.getByText("Scrivete il titolo.")).toBeTruthy();
    expect(document.activeElement).toBe(sheet.getByLabelText("Ora"));
    expect(addMomentAction).not.toHaveBeenCalled();
    await user.type(sheet.getByLabelText("Ora"), "01:30");
    expect(sheet.getByText("Dopo mezzanotte: va in fondo al programma.")).toBeTruthy();
  });

  it("opens a suggestion with the time of the invitation, and saves it", async () => {
    vi.mocked(addMomentAction).mockResolvedValue({ ok: true, data: { id: "n", version: 1 } });
    const user = show({ moments: [] });
    await user.click(screen.getByRole("button", { name: "Party" }));
    const sheet = within(screen.getByRole("dialog"));
    expect(sheet.getByText(/Lasciatelo vuoto se è Tenuta di Castelvecchio, Fiesole/)).toBeTruthy();
    await user.click(sheet.getByRole("button", { name: "Salva" }));
    expect(addMomentAction).toHaveBeenCalledWith({
      starts: "21:00",
      title: "Party",
      audience: "all",
      place: null,
      note: null,
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says that guests read every save while it is on", async () => {
    const user = show({ visible: true });
    await user.click(screen.getByRole("button", { name: "Modifica Cerimonia, 16.30" }));
    expect(screen.getByText("Gli invitati lo vedono appena salvate.")).toBeTruthy();
  });

  it("opens the conflict dialog instead of overwriting", async () => {
    vi.mocked(updateMomentAction).mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "x",
      conflict: {
        current: { ...MOMENTS[0]!, title: "Rito", version: 2 },
        changedByName: "Jolanda",
        changedAt: null,
      },
    });
    const user = show();
    await user.click(screen.getByRole("button", { name: "Modifica Cerimonia, 16.30" }));
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(screen.getByRole("alertdialog").textContent).toContain(
      "Jolanda ha modificato questo momento («Cerimonia»)",
    );
  });

  it("says that the other partner deleted the moment", async () => {
    vi.mocked(updateMomentAction).mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "x",
      conflict: { current: null, changedByName: null, changedAt: null },
    });
    const user = show();
    await user.click(screen.getByRole("button", { name: "Modifica Cerimonia, 16.30" }));
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(screen.getByRole("alert").textContent).toBe("Questo momento non c'è più.");
  });

  it("deletes with 'Annulla'", async () => {
    vi.mocked(deleteMomentAction).mockResolvedValue({ ok: true, data: { version: 2 } });
    vi.mocked(restoreMomentAction).mockResolvedValue({ ok: true, data: { version: 3 } });
    const user = show();
    await user.click(screen.getByRole("button", { name: "Modifica Cerimonia, 16.30" }));
    await user.click(screen.getByRole("button", { name: "Elimina" }));
    expect(deleteMomentAction).toHaveBeenCalledWith({ id: "a", version: 1 });
    expect(mocks.toast).toHaveBeenCalledWith(
      "«Cerimonia» eliminato.",
      expect.objectContaining({ duration: 10_000 }),
    );
    mocks.toast.mock.calls[0]![1].action.onClick();
    await vi.waitFor(() =>
      expect(restoreMomentAction).toHaveBeenCalledWith({ id: "a", version: 2 }),
    );
  });
});
