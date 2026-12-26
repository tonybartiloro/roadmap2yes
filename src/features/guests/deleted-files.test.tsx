// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GuestView } from "./data";
import { RecentlyDeleted } from "./RecentlyDeleted";

const counts = vi.hoisted(() => vi.fn());
vi.mock("@/features/photos/guest-files", () => ({ guestFileCounts: counts }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
beforeEach(() => {
  counts.mockReset();
});
afterEach(cleanup);

const person = (id: string, firstName: string) =>
  ({
    id,
    version: 1,
    firstName,
    lastName: "Rossi",
    deletedAt: "2027-07-01T10:00:00Z",
    groupId: null,
    tableId: null,
  }) as unknown as GuestView;

function open(guests: GuestView[]) {
  render(
    <RecentlyDeleted
      open
      onOpenChange={() => undefined}
      guests={guests}
      groups={[]}
      tables={[]}
      busy={false}
      onRestore={() => undefined}
      onPurge={() => undefined}
      onEmpty={() => undefined}
    />,
  );
}

async function ask(button: string): Promise<string> {
  await userEvent.click(screen.getByRole("button", { name: button }));
  return within(screen.getByRole("alertdialog")).getByText(/Non si può annullare/).textContent!;
}

describe("Elimina definitivamente, person with photos (BR8)", () => {
  it("gives the number of their photos and videos, which stay without the name", async () => {
    counts.mockResolvedValue({ a: 14 });
    open([person("a", "Anna"), person("b", "Bruno")]);
    await waitFor(() => expect(counts).toHaveBeenCalledWith(["a", "b"]));
    expect(await ask("Elimina definitivamente Anna Rossi")).toContain(
      "Le sue 14 foto e video restano, senza il nome.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(await ask("Elimina definitivamente Bruno Rossi")).toBe("Non si può annullare.");
  });

  it("emptying sums the people, and one file is said in the singular", async () => {
    counts.mockResolvedValue({ a: 14, b: 1 });
    open([person("a", "Anna"), person("b", "Bruno")]);
    await waitFor(() => expect(counts).toHaveBeenCalled());
    expect(await ask("Svuota persone")).toContain(
      "Le loro 15 foto e video restano, senza il nome.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(await ask("Elimina definitivamente Bruno Rossi")).toContain(
      "La sua foto (o video) resta, senza il nome.",
    );
  });

  it("without an answer the confirmation is the usual one", async () => {
    counts.mockImplementation(async () => {
      throw new Error("offline");
    });
    open([person("a", "Anna")]);
    expect(await ask("Elimina definitivamente Anna Rossi")).toBe("Non si può annullare.");
  });
});
