// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exportFileNames } from "@/domain/export";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const mocks = vi.hoisted(() => ({ prepareExportAction: vi.fn(), downloadText: vi.fn() }));
vi.mock("./actions", () => ({ prepareExportAction: mocks.prepareExportAction }));
vi.mock("./download", () => ({ downloadText: mocks.downloadText }));

import { ExportPanel } from "./ExportPanel";

import { exportMenuAction } from "@/features/guests/ExportButton";
import type { GuestView } from "@/features/guests/data";

const fileNames = exportFileNames("2026-11-24");
const bundle = {
  fileNames,
  json: "{}",
  tasksCsv: "t",
  budgetCsv: "b",
  guestsCsv: "g",
  giftsCsv: "r",
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ExportPanel", () => {
  it("lists the four files with the date in their names", () => {
    render(<ExportPanel fileNames={fileNames} />);
    expect(screen.getByText("roadmap2yes-2026-11-24.json")).toBeTruthy();
    expect(screen.getByText("roadmap2yes-compiti-2026-11-24.csv")).toBeTruthy();
    expect(screen.getByText("roadmap2yes-budget-2026-11-24.csv")).toBeTruthy();
    expect(screen.getByText("roadmap2yes-invitati-2026-11-24.csv")).toBeTruthy();
    expect(screen.getByText("roadmap2yes-regali-2026-11-24.csv")).toBeTruthy();
  });

  it("AC13: the fifth button 'Regali (CSV)' downloads only the gifts file and warns about third parties", async () => {
    mocks.prepareExportAction.mockResolvedValue({ ok: true, bundle });
    const user = userEvent.setup();
    render(<ExportPanel fileNames={fileNames} />);
    expect(screen.getByText("Regali (CSV)")).toBeTruthy();
    expect(screen.getByText(/nomi e importi di chi ti ha fatto un regalo/)).toBeTruthy();
    await user.click(screen.getByTestId("export-giftsCsv"));
    await waitFor(() => expect(mocks.downloadText).toHaveBeenCalledTimes(1));
    expect(mocks.downloadText).toHaveBeenCalledWith(
      "roadmap2yes-regali-2026-11-24.csv",
      "r",
      expect.stringContaining("text/csv"),
    );
  });

  it("the guests button says plainly that it exports everyone, filters or not (AC21)", async () => {
    mocks.prepareExportAction.mockResolvedValue({ ok: true, bundle });
    const user = userEvent.setup();
    render(<ExportPanel fileNames={fileNames} />);
    expect(screen.getByText(/tutti gli invitati, anche se hai dei filtri attivi/)).toBeTruthy();
    // AC12: the file carries answers, so the hint says to keep it safe
    expect(
      screen.getByText(/Include presenze e preferenze alimentari: custodiscilo con cura\./),
    ).toBeTruthy();
    await user.click(screen.getByTestId("export-guestsCsv"));
    await waitFor(() => expect(mocks.downloadText).toHaveBeenCalledTimes(1));
    expect(mocks.downloadText).toHaveBeenCalledWith(
      "roadmap2yes-invitati-2026-11-24.csv",
      "g",
      expect.stringContaining("text/csv"),
    );
  });

  it("downloads only the file asked for, then says it is ready", async () => {
    mocks.prepareExportAction.mockResolvedValue({ ok: true, bundle });
    const user = userEvent.setup();
    render(<ExportPanel fileNames={fileNames} />);
    await user.click(screen.getByTestId("export-tasksCsv"));
    await waitFor(() => expect(mocks.downloadText).toHaveBeenCalledTimes(1));
    expect(mocks.downloadText).toHaveBeenCalledWith(
      "roadmap2yes-compiti-2026-11-24.csv",
      "t",
      expect.stringContaining("text/csv"),
    );
    expect(screen.getByText("File pronto: roadmap2yes-compiti-2026-11-24.csv")).toBeTruthy();
  });

  it("shows a progress bar with text while it works", async () => {
    let finish: (value: unknown) => void = () => undefined;
    mocks.prepareExportAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    render(<ExportPanel fileNames={fileNames} />);
    await user.click(screen.getByTestId("export-json"));
    const bar = await screen.findByRole("progressbar", { name: "Avanzamento dell'esportazione" });
    expect(bar.getAttribute("aria-valuenow")).toBe("15");
    expect(screen.getByText("Raccolgo i dati del matrimonio…")).toBeTruthy();
    expect((screen.getByTestId("export-json") as HTMLButtonElement).disabled).toBe(true);
    finish({ ok: true, bundle });
    await waitFor(() => expect(screen.getByText(/File pronto/)).toBeTruthy());
  });

  it("says so when the file cannot be prepared and downloads nothing", async () => {
    mocks.prepareExportAction.mockResolvedValue({
      ok: false,
      code: "unknown",
      message: "Non riesco a preparare il file. Riprova.",
    });
    const user = userEvent.setup();
    render(<ExportPanel fileNames={fileNames} />);
    await user.click(screen.getByTestId("export-budgetCsv"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Non riesco a preparare il file. Riprova.",
    );
    expect(mocks.downloadText).not.toHaveBeenCalled();
  });
});

describe("exportMenuAction description (AC12, PO-2)", () => {
  const live = [{ id: "1", firstName: "Uno" } as GuestView];
  const names = { a: "Marco", b: "Anna" };

  it("with RSVP data it promises presences and asks to keep the file safe", () => {
    const action = exportMenuAction(live, [], names, new Map());
    expect(action.description).toBe(
      "Esporta tutti i 1 invitati, anche se hai dei filtri attivi. Include presenze e preferenze alimentari: custodiscilo con cura.",
    );
  });

  it("QA-F2: the number is the rows of the file: the spouses are not counted (AC14)", () => {
    const spouse = (id: string) => ({ id, firstName: "S", spouse: "A", deletedAt: null });
    const people = [
      ...live,
      { id: "2", firstName: "Due", deletedAt: null },
      spouse("s1"),
      spouse("s2"),
    ] as unknown as GuestView[];
    expect(exportMenuAction(people, [], names).description).toContain("tutti i 2 invitati");
    // only the spouses: nothing to export, as with an empty list (BR13)
    const only = exportMenuAction([spouse("s1")] as unknown as GuestView[], [], names);
    expect(only.disabled).toBe(true);
    expect(only.description).toBe("Nessun invitato da esportare.");
  });

  it("without RSVP data it does not promise them", () => {
    const action = exportMenuAction(live, [], names);
    expect(action.description).toBe(
      "Esporta tutti i 1 invitati, anche se hai dei filtri attivi. Presenze non disponibili ora: il file avrà solo l'anagrafica.",
    );
  });
});
