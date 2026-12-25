// @vitest-environment jsdom
// What the screen does for the Tavoli tab: the view switch and the focus around the table sheet.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/invitati",
}));
vi.mock("./actions", () => ({}));
const tableActions = vi.hoisted(() => ({ addTableAction: vi.fn(), updateTableAction: vi.fn() }));
vi.mock("./tables-actions", () => tableActions);

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
// a computer: every min-width query matches
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: query.includes("min-width"),
  media: query,
  addEventListener() {},
  removeEventListener() {},
}));

import type { TableView } from "./data";
import { GuestsScreen } from "./GuestsScreen";

afterEach(cleanup);

const table = (id: string, name: string): TableView => ({
  id,
  name,
  capacity: 8,
  deletedAt: null,
  version: 1,
});
const view = (tables: TableView[]) => (
  <GuestsScreen
    snapshot={{ guests: [], groups: [], tables }}
    partners={{ a: "Tito", b: "Jolanda" }}
    canWrite
  />
);
const column = () => screen.getByRole("region", { name: /Alfa|Beta|Gamma/ });

async function openTables(tables: TableView[]) {
  const user = userEvent.setup();
  const screenView = render(view(tables));
  await user.click(screen.getByRole("tab", { name: "Tavoli" }));
  return { user, ...screenView };
}

describe("Tavoli in the screen", () => {
  it("has one 'Elenco · Sala', between the tabs and their content (REV2-3)", async () => {
    await openTables([table("t1", "Alfa")]);
    const sala = screen.getByRole("radio", { name: "Sala" });
    expect(screen.getByRole("tabpanel").contains(sala)).toBe(false);
    expect(
      screen.getByRole("tablist").compareDocumentPosition(sala) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      sala.compareDocumentPosition(screen.getByRole("tabpanel")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("gives the focus back to the button that opened the form, closed or saved", async () => {
    tableActions.updateTableAction.mockResolvedValue({ ok: true, data: { version: 2 } });
    const { user } = await openTables([table("t1", "Alfa")]);
    const edit = () => within(column()).getByRole("button", { name: /Nome, forma/ });
    for (const finish of [
      () => user.keyboard("{Escape}"),
      async () => {
        await user.type(screen.getByRole("textbox", { name: "Nome del tavolo" }), " due");
        await user.click(screen.getByRole("button", { name: "Salva" }));
      },
    ]) {
      await user.click(edit());
      await screen.findByRole("dialog");
      await finish();
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      // past the moment the screen would look for the table on the map
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(document.activeElement).toBe(edit());
    }
  });

  it("chooses a table just created from Elenco, once the screen has read it", async () => {
    tableActions.addTableAction.mockResolvedValue({ ok: true, data: { tableId: "t3" } });
    const tables = [table("t1", "Alfa"), table("t2", "Beta")];
    const { user, rerender } = await openTables(tables);
    await user.click(screen.getByRole("button", { name: "Crea tavolo" }));
    await user.type(screen.getByRole("textbox", { name: "Nome del tavolo" }), "Gamma");
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Crea tavolo" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    rerender(view([...tables, table("t3", "Gamma")]));
    expect(screen.getByRole("region", { name: /Gamma/ })).toBeTruthy();
  });
});
