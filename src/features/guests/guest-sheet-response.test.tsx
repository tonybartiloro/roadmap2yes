// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setReadingAgain } from "@/components/return-read";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/invitati" }));

vi.mock("sonner", async () => {
  const actual = await vi.importActual<typeof import("sonner")>("sonner");
  const toast = Object.assign(vi.fn(actual.toast), {
    error: vi.fn(),
    dismiss: actual.toast.dismiss,
  });
  return { ...actual, toast };
});

const guestActions = vi.hoisted(() => ({
  addGuestAction: vi.fn(),
  updateGuestAction: vi.fn(),
  undoPartyAction: vi.fn(),
}));
vi.mock("./actions", () => guestActions);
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
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
  dispatchEvent: () => false,
  onchange: null,
}));

import { toast, Toaster } from "sonner";
import { DIET_OPTIONS } from "@/features/rsvp/constants";
import { RsvpPersonCard } from "@/features/rsvp/public/RsvpPersonCard";
import { NOTE_MAX } from "@/features/rsvp/public/state";
import { ResponseFields } from "@/features/rsvp/ResponseFields";
import type { ResponseRow, RsvpResponse } from "@/features/rsvp/view";
import type { GuestView } from "./data";
import { GuestSheet, type GuestSheetRsvp } from "./GuestSheet";
import { waitForToastTimers } from "../../../tests/support/toasts";

waitForToastTimers();

const ID = "00000000-0000-4000-8000-000000000001";
const GUEST: GuestView = {
  id: ID,
  firstName: "Mario",
  lastName: "Rossi",
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId: null,
  tableId: null,
  deletedAt: null,
  version: 1,
};
const TOKEN = "2026-06-12T10:00:00.123456+00:00";
const ROW: ResponseRow = {
  status: "yes",
  diet: ["vegan"],
  diet_note: "Noci",
  source: "guest",
  answered_at: TOKEN,
  updated_at: TOKEN,
};
const RESPONSE: RsvpResponse = {
  guestId: ID,
  status: "yes",
  diet: ["vegan"],
  dietNote: "Noci",
  answeredAt: TOKEN,
  source: "guest",
  updatedAt: TOKEN,
};
const NEW_ROW: ResponseRow = {
  ...ROW,
  status: "no",
  diet: [],
  diet_note: null,
  source: "couple",
  updated_at: "2026-06-13T09:00:00.654321+00:00",
};
const PARTNERS = { a: "Tito", b: "Jolanda" };

function sheet(
  rsvp: Partial<GuestSheetRsvp> | null = {},
  props: { guest?: GuestView | null; onOpenChange?: (open: boolean) => void } = {},
) {
  const onOpenChange = props.onOpenChange ?? vi.fn();
  const full: GuestSheetRsvp | undefined = rsvp
    ? {
        presence: "yes",
        response: RESPONSE,
        invite: null,
        canWrite: true,
        writesReady: true,
        ...rsvp,
      }
    : undefined;
  render(
    <>
      <GuestSheet
        open
        canWrite
        onOpenChange={onOpenChange}
        guest={props.guest === undefined ? GUEST : props.guest}
        groups={[]}
        guests={[GUEST]}
        partners={PARTNERS}
        onDelete={vi.fn()}
        onStale={vi.fn()}
        rsvp={full}
      />
      <Toaster />
    </>,
  );
  return onOpenChange;
}

const conflictOf = (current: Record<string, unknown> | null) => ({
  ok: false as const,
  code: "conflict" as const,
  message: "x",
  conflict: { current, changedByName: null, changedAt: null },
});
const outcome = (previous: ResponseRow | null, response: ResponseRow | null) => ({
  ok: true as const,
  data: { changed: true, previous, response },
});
const save = () => userEvent.click(screen.getByRole("button", { name: "Salva" }));
const editSurname = () => userEvent.type(screen.getByRole("textbox", { name: "Cognome" }), "i");

beforeEach(() => {
  vi.resetAllMocks();
  guestActions.updateGuestAction.mockResolvedValue({ ok: true, data: { version: 2 } });
  rsvpActions.setResponseAction.mockResolvedValue(outcome(ROW, NEW_ROW));
  rsvpActions.restoreResponsesAction.mockResolvedValue({
    ok: true,
    data: { restored: 1, left: 0 },
  });
});
afterEach(() => {
  toast.dismiss();
  cleanup();
  vi.useRealTimers();
});

describe("fields shared with the public form (P5)", () => {
  it("same diet order, labels and NOTE_MAX in both forms", () => {
    const { unmount } = render(
      <ResponseFields
        draft={{ status: "yes", diet: [], note: "" }}
        onChange={vi.fn()}
        warning={null}
      />,
    );
    const mine = screen.getAllByRole("checkbox").map((c) => c.closest("label")?.textContent);
    const myNote = screen.getByLabelText(/Allergie o altro/);
    expect(myNote.getAttribute("maxlength")).toBe(String(NOTE_MAX));
    unmount();
    render(
      <RsvpPersonCard
        person={{
          id: ID,
          first_name: "Mario",
          last_name: null,
          category: "adult",
          status: "yes",
          diet: [],
          diet_note: null,
          answered_at: null,
        }}
        value={{ status: "yes", diet: [], note: "" }}
        enhanced
        coupleLabel="Tito e Jolanda"
        onChange={vi.fn()}
      />,
    );
    const theirs = screen.getAllByRole("checkbox").map((c) => c.closest("label")?.textContent);
    expect(mine).toEqual(theirs);
    expect(mine).toEqual(DIET_OPTIONS.map((o) => o.label));
    expect(screen.getByLabelText(/Allergie o altro/).getAttribute("maxlength")).toBe("200");
    expect(NOTE_MAX).toBe(200);
  });
});

describe("response in the person sheet", () => {
  it("fixing a surname does not touch the response (AC4)", async () => {
    const onOpenChange = sheet();
    await userEvent.type(screen.getByRole("textbox", { name: "Cognome" }), "i");
    await save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(guestActions.updateGuestAction).toHaveBeenCalledTimes(1);
    expect(rsvpActions.setResponseAction).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("Modifiche salvate.");
  });

  it("shows who answered last", () => {
    sheet();
    expect(screen.getByText(/Ultima risposta: 12 giugno, dall'invitato/)).toBeTruthy();
    cleanup();
    sheet({ response: { ...RESPONSE, source: "couple" } });
    expect(screen.getByText(/Ultima risposta: 12 giugno, da voi/)).toBeTruthy();
  });

  it("saves the person first, then the answer with the token untouched", async () => {
    const calls: string[] = [];
    guestActions.updateGuestAction.mockImplementation(async () => {
      calls.push("guest");
      return { ok: true, data: { version: 2 } };
    });
    rsvpActions.setResponseAction.mockImplementation(async () => {
      calls.push("response");
      return outcome(ROW, { ...ROW, diet: ["vegan", "gluten_free"], updated_at: "later" });
    });
    const onOpenChange = sheet();
    await editSurname();
    await userEvent.click(screen.getByRole("checkbox", { name: "Senza glutine" }));
    await save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(calls).toEqual(["guest", "response"]);
    expect(rsvpActions.setResponseAction).toHaveBeenCalledWith({
      guestId: ID,
      status: "yes",
      diet: ["vegan", "gluten_free"],
      dietNote: "Noci",
      expected: TOKEN,
    });
    expect(toast).toHaveBeenCalledWith("Modifiche salvate.");
  });

  it("conflict on the person first: one dialog, then the answer is written", async () => {
    guestActions.updateGuestAction
      .mockResolvedValueOnce(conflictOf({ version: 5 }))
      .mockResolvedValueOnce({ ok: true, data: { version: 6 } });
    sheet();
    await editSurname();
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await save();
    const dialog = await screen.findByRole("alertdialog");
    expect(rsvpActions.setResponseAction).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva comunque" }));
    await waitFor(() => expect(rsvpActions.setResponseAction).toHaveBeenCalledTimes(1));
    expect(guestActions.updateGuestAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ version: 5 }),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("cancelling the person's conflict writes no answer", async () => {
    guestActions.updateGuestAction.mockResolvedValueOnce(conflictOf({ version: 5 }));
    const onOpenChange = sheet();
    await editSurname();
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await save();
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Annulla" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(rsvpActions.setResponseAction).not.toHaveBeenCalled();
  });

  it("conflict on the answer: header by source, both rows, 'Salva comunque' uses the current token", async () => {
    const current: ResponseRow = {
      ...ROW,
      diet: ["gluten_free"],
      diet_note: null,
      updated_at: "token-2",
    };
    rsvpActions.setResponseAction
      .mockResolvedValueOnce({ ok: false, code: "conflict", message: "x", current })
      .mockResolvedValueOnce(outcome(current, NEW_ROW));
    const onOpenChange = sheet();
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await save();
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/L'invitato ha modificato questo elemento/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Vedi cosa è cambiato" }));
    expect(within(dialog).getByRole("rowheader", { name: "Presenza" })).toBeTruthy();
    expect(within(dialog).getByRole("rowheader", { name: "Preferenze" })).toBeTruthy();
    expect(within(dialog).getByText("Nessuna")).toBeTruthy();
    expect(within(dialog).getByText("Senza glutine")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva comunque" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(rsvpActions.setResponseAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ expected: "token-2" }),
    );
  });

  it("answer conflict from the partner or a vanished row says 'Il tuo partner'", async () => {
    rsvpActions.setResponseAction.mockResolvedValueOnce({
      ok: false,
      code: "conflict",
      message: "x",
      current: null,
    });
    sheet();
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await save();
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/Il tuo partner ha modificato/)).toBeTruthy();
  });

  it("both conflicts come one after the other, never together", async () => {
    guestActions.updateGuestAction
      .mockResolvedValueOnce(conflictOf({ version: 5 }))
      .mockResolvedValueOnce({ ok: true, data: { version: 6 } });
    rsvpActions.setResponseAction
      .mockResolvedValueOnce({ ok: false, code: "conflict", message: "x", current: ROW })
      .mockResolvedValueOnce(outcome(ROW, NEW_ROW));
    const onOpenChange = sheet();
    await editSurname();
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await save();
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Salva comunque",
      }),
    );
    await waitFor(() => expect(rsvpActions.setResponseAction).toHaveBeenCalledTimes(1));
    const second = await screen.findByRole("alertdialog");
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    await userEvent.click(within(second).getByRole("button", { name: "Salva comunque" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("after a lost answer it does not claim the presence was not saved", async () => {
    rsvpActions.setResponseAction.mockRejectedValueOnce(new Error("offline"));
    sheet();
    await editSurname();
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await save();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "I dati di Mario Rossi sono salvati. Non so se la presenza di Mario Rossi è stata salvata. Controlla.",
    );
  });

  it("partial save keeps the sheet open and the retry writes only the answer", async () => {
    rsvpActions.setResponseAction
      .mockResolvedValueOnce({ ok: false, code: "unknown", message: "Non sono riuscito." })
      .mockResolvedValueOnce(outcome(ROW, NEW_ROW));
    const onOpenChange = sheet();
    await editSurname();
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await save();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "I dati di Mario Rossi sono salvati, la presenza no. Riprova a salvare.",
    );
    expect(document.activeElement).toBe(alert);
    expect(onOpenChange).not.toHaveBeenCalled();
    await save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(guestActions.updateGuestAction).toHaveBeenCalledTimes(1);
    expect(rsvpActions.setResponseAction).toHaveBeenCalledTimes(2);
  });

  it("only the answer changed: the person is not written", async () => {
    const onOpenChange = sheet();
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(guestActions.updateGuestAction).not.toHaveBeenCalled();
    expect(rsvpActions.setResponseAction).toHaveBeenCalledTimes(1);
  });

  it("only the answer changed and it fails: the text is the presence one", async () => {
    rsvpActions.setResponseAction.mockResolvedValueOnce({
      ok: false,
      code: "unknown",
      message: "Non sono riuscito a salvare la presenza. Riprova.",
    });
    const onOpenChange = sheet();
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await save();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Non sono riuscito a salvare la presenza. Riprova.");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(guestActions.updateGuestAction).not.toHaveBeenCalled();
  });

  it("warns before deleting preferences, not when there are none", async () => {
    sheet();
    expect(screen.queryByText(/verranno cancellate/)).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    expect(screen.getByText("Le preferenze di Mario Rossi verranno cancellate.")).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "In attesa" }));
    expect(screen.getByText(/verranno cancellate/)).toBeTruthy();
    cleanup();
    sheet({ response: { ...RESPONSE, diet: [], dietNote: null } });
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    expect(screen.queryByText(/verranno cancellate/)).toBeNull();
  });

  it("Annulla lasts 10 s and restores answer, preferences, origin and date", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    sheet();
    await user.click(screen.getByRole("radio", { name: "No" }));
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const text = "Modifiche salvate. Le preferenze di Mario Rossi sono state cancellate.";
    const toaster = () => document.querySelector("[data-sonner-toaster]") as HTMLElement;
    await waitFor(() => expect(within(toaster()).getByText(text)).toBeTruthy());
    act(() => void vi.advanceTimersByTime(9000));
    expect(within(toaster()).getByText(text)).toBeTruthy();
    // The sheet is modal in this harness (onOpenChange is a spy), so click without pointer events.
    fireEvent.click(within(toaster()).getByRole("button", { name: "Annulla" }));
    expect(rsvpActions.restoreResponsesAction).toHaveBeenCalledWith({
      items: [
        {
          id: ID,
          token: NEW_ROW.updated_at,
          previous: {
            status: "yes",
            diet: ["vegan"],
            diet_note: "Noci",
            source: "guest",
            answered_at: TOKEN,
          },
        },
      ],
    });
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Risposta di Mario Rossi ripristinata."),
    );
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("no Annulla when no preferences were deleted", async () => {
    const onOpenChange = sheet({ response: { ...RESPONSE, diet: [], dietNote: null } });
    rsvpActions.setResponseAction.mockResolvedValue(
      outcome({ ...ROW, diet: [], diet_note: null }, NEW_ROW),
    );
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith("Modifiche salvate.");
  });

  it("hides the write controls without permission, on the old schema, and when adding", () => {
    sheet({ canWrite: false });
    expect(screen.queryByRole("radio", { name: "In attesa" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Presenza" })).toBeTruthy();
    cleanup();
    sheet({ writesReady: false });
    expect(screen.queryByRole("radio", { name: "In attesa" })).toBeNull();
    cleanup();
    sheet({ writesReady: undefined });
    expect(screen.queryByRole("radio", { name: "Sì" })).toBeNull();
    cleanup();
    sheet({}, { guest: null });
    expect(screen.queryByRole("radio", { name: "Sì" })).toBeNull();
  });

  it("after closing, focus returns to the row of the person even when the rows were rebuilt (DES-111)", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      const [rev, setRev] = useState(0);
      return (
        <ul>
          <li data-testid="guest-row">
            <button key={`other-${rev}`} type="button" data-guest-id="other">
              Mario Rossi
            </button>
          </li>
          <li data-testid="guest-row">
            <button
              key={rev}
              type="button"
              data-guest-id={ID}
              data-mine="yes"
              onClick={() => setOpen(true)}
            >
              Mario Rossi
            </button>
          </li>
          {open ? (
            <GuestSheet
              open
              canWrite
              onOpenChange={() => {
                setRev((r) => r + 1); // the refresh after Salva rebuilds the row
                setOpen(false);
              }}
              guest={GUEST}
              groups={[]}
              guests={[GUEST]}
              partners={PARTNERS}
              onDelete={vi.fn()}
              onStale={vi.fn()}
            />
          ) : null}
        </ul>
      );
    }
    render(<Harness />);
    // Two people with the same name: the focus goes to the right one, found by id.
    await userEvent.click(document.querySelector<HTMLElement>('[data-mine="yes"]')!);
    await userEvent.click(await screen.findByRole("button", { name: "Annulla" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(document.querySelector(`[data-guest-id="${ID}"]`)),
    );
  });
});

describe('"Viene a" in the person form (FEAT-2026-012, AC1, AC2)', () => {
  const HINT = "Chi viene solo al party non ha posto a tavola.";
  const TABLE = { id: "t1", name: "Tavolo 3", capacity: 8, deletedAt: null, version: 1 };
  const form = (
    guest: GuestView | null,
    props: { canWrite?: boolean; partyReady?: boolean; tables?: (typeof TABLE)[] } = {},
  ) =>
    render(
      <>
        <GuestSheet
          open
          canWrite={props.canWrite ?? true}
          partyReady={props.partyReady ?? true}
          onOpenChange={vi.fn()}
          guest={guest}
          groups={[]}
          tables={props.tables ?? []}
          guests={guest ? [guest] : []}
          partners={PARTNERS}
          onDelete={vi.fn()}
          onStale={vi.fn()}
        />
        <Toaster />
      </>,
    );

  it("a new person starts on 'Tutto' with the help text", () => {
    form(null);
    expect((screen.getByRole("radio", { name: "Tutto" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(HINT)).toBeTruthy();
  });

  it("a person who cannot write sees the value as text, not as a field", () => {
    form({ ...GUEST, partyOnly: true }, { canWrite: false });
    expect(screen.getByText("Viene a: solo al party")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Solo al party" })).toBeNull();
  });

  it("a spouse has no field, and below m3 nobody has one", () => {
    const { unmount } = form({ ...GUEST, spouse: "A" });
    expect(screen.queryByRole("radio", { name: "Solo al party" })).toBeNull();
    unmount();
    form(GUEST, { partyReady: false });
    expect(screen.queryByText("Viene a")).toBeNull();
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it("a party-only person shows the help text in place of 'Tavolo' and 'Cambia posto'", () => {
    form({ ...GUEST, partyOnly: true }, { tables: [TABLE] });
    expect(screen.queryByLabelText("Tavolo")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cambia posto" })).toBeNull();
    expect(screen.getAllByText(HINT)).toHaveLength(1);
  });

  it("marking an unseated person saves at once (no confirmation), keeping the table out of it", async () => {
    form(GUEST, { tables: [TABLE] });
    await userEvent.click(screen.getByRole("radio", { name: "Solo al party" }));
    await save();
    await waitFor(() => expect(guestActions.updateGuestAction).toHaveBeenCalled());
    expect(guestActions.updateGuestAction).toHaveBeenCalledWith(
      expect.objectContaining({ guestId: ID, partyOnly: true }),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("'Annulla' of the saved mark sends the entry built before the save", async () => {
    guestActions.undoPartyAction.mockResolvedValue({
      ok: true,
      data: { restored: 1, skipped: 0, seatMoved: 0, message: "Rimesse a posto." },
    });
    const seated = { ...GUEST, tableId: "t1", seat: 4 };
    form(seated, { tables: [TABLE] });
    await userEvent.click(screen.getByRole("radio", { name: "Solo al party" }));
    await save();
    await userEvent.click(await screen.findByRole("button", { name: "Segna comunque" }));
    await waitFor(() => expect(guestActions.updateGuestAction).toHaveBeenCalled());
    const [, options] = vi.mocked(toast).mock.calls.at(-1) as unknown as [
      string,
      { duration: number; action: { onClick: () => void } },
    ];
    expect(options.duration).toBeGreaterThanOrEqual(8_000);
    options.action.onClick();
    await waitFor(() =>
      expect(guestActions.undoPartyAction).toHaveBeenCalledWith({
        previous: [
          {
            id: ID,
            op: "party",
            group_id: null,
            table_id: "t1",
            deleted: false,
            seat: 4,
            party_only: false,
          },
        ],
      }),
    );
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Rimesse a posto."));
  });
});

/** REV-1 */
describe("an answer changed while the sheet is open", () => {
  beforeEach(() => setReadingAgain(true));
  afterEach(() => setReadingAgain(false));
  it("sends the one the sheet showed, so the database can ask", async () => {
    const partners = PARTNERS;
    const sheetWith = (response: RsvpResponse) => (
      <GuestSheet
        open
        canWrite
        onOpenChange={vi.fn()}
        guest={GUEST}
        groups={[]}
        guests={[GUEST]}
        partners={partners}
        onDelete={vi.fn()}
        onStale={vi.fn()}
        rsvp={{ presence: "yes", response, invite: null, canWrite: true, writesReady: true }}
      />
    );
    const view = render(sheetWith(RESPONSE));
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    view.rerender(sheetWith({ ...RESPONSE, updatedAt: "2026-06-13T09:00:00.000000+00:00" }));
    await save();
    expect(rsvpActions.setResponseAction).toHaveBeenCalledWith(
      expect.objectContaining({ expected: TOKEN }),
    );
  });
});
