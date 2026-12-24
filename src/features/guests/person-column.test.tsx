// @vitest-environment jsdom
// The right column of Persone on a computer: who is shown, and "Presenza" in one touch.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast, Toaster } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitForToastTimers } from "../../../tests/support/toasts";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/invitati",
}));
const actions = vi.hoisted(() => ({ removeEntityAction: vi.fn() }));
vi.mock("./actions", () => actions);
vi.mock("./tables-actions", () => ({}));
const rsvpActions = vi.hoisted(() => ({
  setResponseAction: vi.fn(),
  restoreResponsesAction: vi.fn(),
}));
vi.mock("@/features/rsvp/actions", () => rsvpActions);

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
// a computer: every min-width query matches
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: query.includes("min-width"),
  media: query,
  addEventListener() {},
  removeEventListener() {},
}));

import type { RsvpSnapshot } from "@/features/rsvp/view";
import type { GuestView } from "./data";
import { GuestsScreen } from "./GuestsScreen";

waitForToastTimers();

const person = (id: string, firstName: string): GuestView => ({
  id,
  firstName,
  lastName: "Prova",
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId: null,
  tableId: null,
  deletedAt: null,
  version: 1,
});
const PEOPLE = [person("g1", "Anna"), person("g2", "Bruno"), person("g3", "Carla")];

function screenOf(guests: GuestView[], snapshot: Partial<RsvpSnapshot> = {}) {
  return (
    <>
      <GuestsScreen
        snapshot={{ guests, groups: [], tables: [] }}
        partners={{ a: "Tito", b: "Jolanda" }}
        canWrite
        rsvp={{
          snapshot: {
            expiresOn: null,
            links: [],
            responses: [],
            resendGuestIds: [],
            responsesUntil: null,
            writesReady: true,
            ...snapshot,
          },
          now: "2026-12-24T10:00:00Z",
          couple: ["Tito", "Jolanda"],
          canWrite: true,
        }}
      />
      <Toaster />
    </>
  );
}
const column = (name: string) => screen.getByRole("region", { name: `${name} Prova` });

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  toast.dismiss();
  cleanup();
});

describe("the person in the column (design §3)", () => {
  it("is the first one, then the chosen row, then the next one after a delete", async () => {
    actions.removeEntityAction.mockResolvedValue({ ok: true, data: { version: 2 } });
    const { rerender } = render(screenOf(PEOPLE));
    expect(column("Anna")).toBeTruthy();
    const row = screen.getByRole("button", { name: /^Bruno Prova/ });
    await userEvent.click(row);
    expect(row.getAttribute("aria-current")).toBe("true");
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(within(column("Bruno")).getByRole("button", { name: "Elimina" }));
    rerender(screenOf(PEOPLE.filter((g) => g.id !== "g2")));
    expect(column("Carla")).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Carla Prova/ })),
    );
  });

  it("writes the presence on one touch, and 'Annulla' takes it back", async () => {
    rsvpActions.setResponseAction.mockResolvedValue({
      ok: true,
      data: { changed: true, previous: null, response: { status: "yes", updated_at: "t1" } },
    });
    rsvpActions.restoreResponsesAction.mockResolvedValue({
      ok: true,
      data: { restored: 1, left: 0 },
    });
    render(screenOf(PEOPLE));
    const choices = within(column("Anna")).getByRole("radiogroup", {
      name: "Presenza di Anna Prova",
    });
    await userEvent.click(within(choices).getByRole("radio", { name: "Viene" }));
    expect(rsvpActions.setResponseAction).toHaveBeenCalledWith({
      guestId: "g1",
      status: "yes",
      diet: [],
      dietNote: null,
      expected: null,
    });
    await userEvent.click(await screen.findByRole("button", { name: "Annulla" }));
    expect(rsvpActions.restoreResponsesAction).toHaveBeenCalledWith({
      items: [{ id: "g1", token: "t1", previous: null }],
    });
  });

  it("asks before a change that deletes the preferences", async () => {
    render(
      screenOf(PEOPLE, {
        responses: [
          {
            guestId: "g1",
            status: "yes",
            diet: ["vegan"],
            dietNote: null,
            source: "guest",
            answeredAt: "2026-12-12T10:00:00Z",
            updatedAt: "t0",
          },
        ],
      }),
    );
    await userEvent.click(within(column("Anna")).getByRole("radio", { name: "Non viene" }));
    const ask = screen.getByRole("alertdialog");
    expect(ask.textContent).toContain("Le preferenze di Anna Prova verranno cancellate.");
    await userEvent.click(within(ask).getByRole("button", { name: "Annulla" }));
    expect(rsvpActions.setResponseAction).not.toHaveBeenCalled();
  });
});
