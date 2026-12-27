// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setReadingAgain } from "@/components/return-read";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/invitati" }));
vi.mock("sonner", async () => {
  const actual = await vi.importActual<typeof import("sonner")>("sonner");
  return { ...actual, toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }) };
});
const actions = vi.hoisted(() => ({
  createLinksAction: vi.fn(),
  setSplitAction: vi.fn(),
  setNameOrderAction: vi.fn(),
}));
vi.mock("./actions", () => actions);
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import { GroupedList, type ListHandlers } from "@/features/guests/GuestList";
import { buildRsvpModel } from "@/features/guests/rsvp-model";
import { buildSections } from "@/features/guests/view";
import type { GroupView, GuestView } from "@/features/guests/data";
import { CreateAllDialog } from "./CreateAllDialog";
import { divisionOf } from "./division";
import { moveName, NameOrderList, type OrderedPerson } from "./NameOrder";
import { SplitGroupSheet } from "./SplitGroupSheet";
import { linkTargetOf, type Recipient, type RsvpSnapshot, type RsvpSplit } from "./view";

const ok = <T,>(data: T) => ({ ok: true as const, data });
const GROUP = "00000000-0000-4000-8000-0000000000a0";
const SPLIT_A = "00000000-0000-4000-8000-0000000000b1";
const SPLIT_B = "00000000-0000-4000-8000-0000000000b2";
const NOW = new Date("2027-06-01T10:00:00Z");
const NAMES = ["Marta", "Luca", "Sofia", "Leo", "Nina"] as const;
const CATEGORY = ["adult", "adult", "child", "child", "infant"] as const;
const id = (i: number) => `00000000-0000-4000-8000-00000000000${i + 1}`;
const [MARTA, LUCA, SOFIA, LEO, NINA] = NAMES.map((_, i) => id(i)) as [
  string,
  string,
  string,
  string,
  string,
];

const guest = (i: number): GuestView => ({
  id: id(i),
  firstName: NAMES[i]!,
  lastName: "Bianchi",
  category: CATEGORY[i]!,
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId: GROUP,
  tableId: null,
  deletedAt: null,
  version: 1,
});
const people = NAMES.map((_, i) => guest(i));
const group = (rsvpMode: GroupView["rsvpMode"] = "custom"): GroupView => ({
  id: GROUP,
  name: "Famiglia Bianchi",
  deletedAt: null,
  version: 7,
  rsvpMode,
});
const split = (
  sid: string,
  guestIds: string[],
  originGuestId: string | null = null,
): RsvpSplit => ({
  id: sid,
  groupId: GROUP,
  originGuestId,
  guestIds,
});
const snapshot = (splits: RsvpSplit[], extra: Partial<RsvpSnapshot> = {}): RsvpSnapshot => ({
  expiresOn: "2027-10-03",
  links: [],
  resendGuestIds: [],
  responses: [],
  splits,
  peopleOrder: people.map((p) => p.id),
  ...extra,
});

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("moveName (design §2.5, REV2-4)", () => {
  const ids = people.map((p) => p.id);
  it("swaps with the neighbour, also across age: a child the couple puts first stays first", () => {
    expect(moveName(ids, MARTA, 1)).toEqual([LUCA, MARTA, SOFIA, LEO, NINA]);
    expect(moveName(ids, SOFIA, -1)).toEqual([MARTA, SOFIA, LUCA, LEO, NINA]);
  });
  it("stops at the ends", () => {
    expect(moveName(ids, MARTA, -1)).toBeNull();
    expect(moveName(ids, NINA, 1)).toBeNull();
  });
});

describe("NameOrderList", () => {
  const map = new Map<string, OrderedPerson>(
    people.map((p) => [p.id, { id: p.id, label: p.firstName }]),
  );
  const list = (canWrite = true) =>
    render(<NameOrderList ids={[MARTA, LUCA, SOFIA]} people={map} canWrite={canWrite} />);
  const names = () =>
    screen.getAllByRole("listitem").map((li) => li.textContent?.trim().split(/\s/)[0]);

  it("saves each move with the order that was seen and says the new place", async () => {
    actions.setNameOrderAction.mockResolvedValue(ok({ order: [LUCA, MARTA, SOFIA] }));
    list();
    await userEvent.click(screen.getByRole("button", { name: "Sposta giù: Marta" }));
    expect(actions.setNameOrderAction).toHaveBeenCalledWith({
      expected: [MARTA, LUCA, SOFIA],
      order: [LUCA, MARTA, SOFIA],
    });
    expect(names()).toEqual(["Luca", "Marta", "Sofia"]);
    expect((await screen.findByRole("status")).textContent).toBe("Marta è ora al posto 2 di 3.");
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("a button that cannot move is aria-disabled, stays focusable and does nothing", async () => {
    list();
    const up = screen.getByRole("button", { name: "Sposta su: Marta" });
    expect(up.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(up);
    expect(actions.setNameOrderAction).not.toHaveBeenCalled();
  });

  it("a partner who moved names first: the message, a reload, the old order back", async () => {
    actions.setNameOrderAction.mockResolvedValue({
      ok: false,
      code: "order_changed",
      message: "L'ordine dei nomi è cambiato nel frattempo. Ho ricaricato la pagina.",
    });
    list();
    await userEvent.click(screen.getByRole("button", { name: "Sposta giù: Marta" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "L'ordine dei nomi è cambiato",
    );
    expect(names()).toEqual(["Marta", "Luca", "Sofia"]);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("read-only: names only, no commands", () => {
    list(false);
    expect(screen.queryByRole("button")).toBeNull();
    expect(names()).toEqual(["Marta", "Luca", "Sofia"]);
  });
});

describe("SplitGroupSheet (AC17)", () => {
  function sheet(
    splits: RsvpSplit[],
    extra: { impact?: { stop: number; needed: number }; members?: GuestView[] } = {},
  ) {
    const members = extra.members ?? people;
    const snap = snapshot(splits);
    const onOpenChange = vi.fn();
    const impactOf = vi.fn(() => extra.impact ?? { stop: 0, needed: 0 });
    render(
      <SplitGroupSheet
        groupId={GROUP}
        groupName="Famiglia Bianchi"
        version={7}
        people={members}
        division={divisionOf(
          GROUP,
          members.map((m) => m.id),
          snap,
        )}
        links={snap.links}
        impactOf={impactOf}
        onOpenChange={onOpenChange}
      />,
    );
    return { onOpenChange, impactOf };
  }
  const heading = (text: string) => screen.getByRole("heading", { name: text });
  const moveSelect = (name: string) => screen.getByLabelText(`Sposta in: ${name} Bianchi`);
  const saved = [split(SPLIT_A, [MARTA, LUCA, SOFIA]), split(SPLIT_B, [LEO, NINA])];

  it("shows a card per saved invitation, each person in exactly one, and the rule", () => {
    sheet(saved);
    expect(
      screen.getByText("Ogni persona è in un solo invito. Ogni invito ha il suo link."),
    ).toBeTruthy();
    expect(heading("Invito 1 (3)")).toBeTruthy();
    expect(heading("Invito 2 (2)")).toBeTruthy();
    expect(screen.getAllByLabelText(/^Sposta in: /)).toHaveLength(5);
  });

  it("the first division starts with everybody in Invito 1", () => {
    sheet([]);
    expect(heading("Invito 1 (5)")).toBeTruthy();
    expect(screen.queryByText("Ha un invito tutto suo.")).toBeNull();
  });

  it("a person added after has a card of their own, marked as new", () => {
    sheet([split(SPLIT_A, [MARTA, LUCA]), split(SPLIT_B, [SOFIA, LEO])]);
    expect(heading("Invito 3 (1)")).toBeTruthy();
    expect(screen.getByText("Ha un invito tutto suo.")).toBeTruthy();
  });

  it("closing with unsaved changes asks first; Continua keeps the work, Chiudi leaves", async () => {
    const { onOpenChange } = sheet(saved);
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    onOpenChange.mockClear();
    await userEvent.selectOptions(moveSelect("Nina"), "Invito 1 (3)");
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Chiudere senza salvare?")).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Continua" }));
    expect(heading("Invito 1 (4)")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Chiudi" }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("Sposta in moves a person, counts follow, the focus follows, saving sends every person once", async () => {
    actions.setSplitAction.mockResolvedValue(ok({ version: 8, splits: saved }));
    const { onOpenChange } = sheet(saved);
    await userEvent.selectOptions(moveSelect("Nina"), "Invito 1 (3)");
    expect(heading("Invito 1 (4)")).toBeTruthy();
    expect(heading("Invito 2 (1)")).toBeTruthy();
    expect((await screen.findByText("Nina Bianchi è ora in Invito 1.")).getAttribute("role")).toBe(
      "status",
    );
    expect(document.activeElement).toBe(moveSelect("Nina"));
    await userEvent.click(screen.getByRole("button", { name: "Salva la divisione" }));
    const call = actions.setSplitAction.mock.calls[0]![0];
    expect(call).toMatchObject({ groupId: GROUP, version: 7, mode: "custom" });
    expect(call.splits).toEqual([
      { id: SPLIT_A, originGuestId: null, guestIds: [MARTA, LUCA, NINA, SOFIA].sort(order) },
      { id: SPLIT_B, originGuestId: null, guestIds: [LEO] },
    ]);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("an emptied invitation is removed only after confirmation, and saving needs that", async () => {
    actions.setSplitAction.mockResolvedValue(ok({ version: 8, splits: [] }));
    sheet(saved);
    await userEvent.selectOptions(moveSelect("Leo"), "Invito 1 (3)");
    await userEvent.selectOptions(moveSelect("Nina"), "Invito 1 (4)");
    expect(heading("Invito 2 (0)")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Salva la divisione" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      screen.getByText("Un invito è senza persone: toglilo o spostaci qualcuno."),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Togli" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/Il suo link smette di funzionare/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Togli" }));
    expect(screen.queryByRole("heading", { name: /Invito 2/ })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Aggiungi un invito" }),
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Salva la divisione" }));
    expect(actions.setSplitAction.mock.calls[0]![0].splits).toHaveLength(1);
  });

  it("a new empty invitation is removed at once; adding is off while one is empty", async () => {
    sheet(saved);
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi un invito" }));
    expect(heading("Invito 3 (0)")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Aggiungi un invito" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Togli" }));
    expect(screen.queryByRole("heading", { name: /Invito 3/ })).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("asks first with both numbers when links already sent would stop", async () => {
    actions.setSplitAction.mockResolvedValue(ok({ version: 8, splits: saved }));
    sheet(saved, { impact: { stop: 1, needed: 2 } });
    await userEvent.click(screen.getByRole("button", { name: "Salva la divisione" }));
    expect(actions.setSplitAction).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByText(/1 link già mandato smette di funzionare e ne servono 2 nuovi/),
    ).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cambia" }));
    await waitFor(() => expect(actions.setSplitAction).toHaveBeenCalledTimes(1));
  });

  it("a partner who wrote first: clear message, reload, and the work is still there", async () => {
    actions.setSplitAction.mockResolvedValue({
      ok: false,
      code: "group_changed",
      message: "Il tuo partner ha appena cambiato questo gruppo. Ho ricaricato la pagina.",
    });
    const { onOpenChange } = sheet(saved);
    await userEvent.selectOptions(moveSelect("Nina"), "Invito 1 (3)");
    await userEvent.click(screen.getByRole("button", { name: "Salva la divisione" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Il tuo partner ha appena cambiato questo gruppo");
    expect(alert.textContent).toContain("La tua divisione è ancora qui");
    expect(nav.refresh).toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(heading("Invito 1 (4)")).toBeTruthy();
  });

  it("names are ordered inside the card and saved apart, with the order the server returned", async () => {
    actions.setSplitAction.mockResolvedValue(ok({ version: 8, splits: saved }));
    actions.setNameOrderAction.mockResolvedValue(ok({ order: [LUCA, MARTA, SOFIA] }));
    sheet(saved);
    expect(
      screen
        .getByRole("button", { name: "Sposta su: Marta Bianchi" })
        .getAttribute("aria-disabled"),
    ).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Sposta giù: Marta Bianchi" }));
    expect(await screen.findByText("Marta Bianchi è ora al posto 2 di 3.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Salva la divisione" }));
    await waitFor(() =>
      expect(actions.setNameOrderAction).toHaveBeenCalledWith({
        expected: [MARTA, LUCA, SOFIA],
        order: [LUCA, MARTA, SOFIA],
      }),
    );
  });

  it("REV2-2: the order step throws: the sheet is not locked, it says the division is saved and offers Riprova", async () => {
    actions.setSplitAction.mockResolvedValue(ok({ version: 8, splits: saved }));
    actions.setNameOrderAction.mockRejectedValueOnce(new Error("offline"));
    let answers: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => (answers = resolve))),
    );
    const { onOpenChange } = sheet(saved);
    await userEvent.click(screen.getByRole("button", { name: "Sposta giù: Marta Bianchi" }));
    await userEvent.click(screen.getByRole("button", { name: "Salva la divisione" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("La divisione è salvata, ma l'ordine dei nomi no.");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(actions.setSplitAction).toHaveBeenCalledTimes(1);
    // no answer: the screen is read again only once the app answers (REV-1)
    expect(nav.refresh).not.toHaveBeenCalled();
    answers(new Response(null, { status: 200 }));
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    // busy ended: the buttons work and Riprova saves the order only
    actions.setNameOrderAction.mockResolvedValue(ok({ order: [LUCA, MARTA, SOFIA] }));
    await userEvent.click(screen.getByRole("button", { name: "Riprova" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(actions.setSplitAction).toHaveBeenCalledTimes(1);
  });
});

// people of one card keep the order of the names: adults, children, infants (the draft puts them there)
function order(a: string, b: string): number {
  return people.findIndex((p) => p.id === a) - people.findIndex((p) => p.id === b);
}

describe("InvitationRows and the Persone list (AC17)", () => {
  const live = people;
  function listed(canWrite: boolean) {
    const snap = snapshot([split(SPLIT_A, [MARTA, LUCA, SOFIA]), split(SPLIT_B, [LEO, NINA])], {
      links: [
        {
          id: "link-a",
          groupId: null,
          guestId: null,
          splitId: SPLIT_A,
          working: true,
          revokedAt: null,
          sharedAt: "2027-05-20T10:00:00Z",
          createdAt: "2027-05-01T00:00:00Z",
        },
      ],
      responses: [
        {
          guestId: MARTA,
          status: "yes",
          diet: [],
          dietNote: null,
          answeredAt: "2027-05-21T10:00:00Z",
        },
      ],
    });
    const model = buildRsvpModel(live, [group()], snap, NOW);
    const onSend = vi.fn();
    const onSplit = vi.fn();
    const handlers: ListHandlers = {
      rsvp: {
        canWrite,
        guests: model.guests,
        groups: model.groups,
        onSend,
        onMode: vi.fn(),
        onNames: vi.fn(),
        onSplit,
      },
      selecting: false,
      selected: new Set(),
      tableLabels: null,
      onSelect: vi.fn(),
      onOpen: vi.fn(),
      onShowMore: vi.fn(),
      onToggle: vi.fn(),
      onAddToGroup: vi.fn(),
      onRename: vi.fn(),
      onDeleteGroup: vi.fn(),
    };
    render(
      <GroupedList
        sections={buildSections(live, [group()], false)}
        collapsed={false}
        state={{ shown: {}, open: {} }}
        partners={{ a: "Jolanda", b: "Tito" }}
        handlers={handlers}
      />,
    );
    return { onSend, onSplit, model };
  }

  it("one row per invitation: all the names, one sign, who answered, never the group name", () => {
    listed(true);
    const rows = screen.getAllByTestId("invitation-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain("Marta, Luca e Sofia");
    expect(rows[0]!.textContent).toContain("Condiviso il 20 maggio");
    expect(rows[0]!.textContent).toContain("1 sì");
    expect(rows[1]!.textContent).toContain("Leo e Nina");
    expect(rows[1]!.textContent).toContain("Nessun link");
    expect(
      within(screen.getByTestId("invitation-rows")).queryByText(/Famiglia Bianchi/),
    ).toBeNull();
  });

  it("Invia opens the link of that invitation; Dividi il gruppo reopens the division", async () => {
    const { onSend, onSplit } = listed(true);
    await userEvent.click(screen.getByRole("button", { name: "Invia il link di Leo e Nina" }));
    expect(onSend).toHaveBeenCalledWith(expect.objectContaining({ kind: "split", id: SPLIT_B }));
    await userEvent.click(screen.getByRole("button", { name: "Dividi il gruppo" }));
    expect(onSplit).toHaveBeenCalledTimes(1);
  });

  it("Sposta i nomi opens the order of that invitation", async () => {
    listed(true);
    await userEvent.click(
      screen.getByRole("button", { name: "Sposta i nomi: Marta, Luca e Sofia" }),
    );
    expect(screen.getByRole("button", { name: "Sposta giù: Marta" })).toBeTruthy();
  });

  it("read-only: the same text, no buttons", () => {
    listed(false);
    const rows = within(screen.getByTestId("invitation-rows"));
    expect(rows.getAllByTestId("invitation-row")).toHaveLength(2);
    expect(rows.queryByRole("button")).toBeNull();
  });
});

describe("a divided group takes the right link target (BR15)", () => {
  const recipient: Recipient = {
    kind: "split",
    id: SPLIT_A,
    name: "Marta e Luca",
    memberIds: [MARTA, LUCA],
    groupId: GROUP,
  };
  it("links are created for the invitation, not for a person", () => {
    expect(linkTargetOf(recipient)).toEqual({ splitId: SPLIT_A });
  });
  it("Crea link per tutti sends the split id", async () => {
    actions.createLinksAction.mockResolvedValue(ok({ created: 1 }));
    render(<CreateAllDialog recipients={[recipient]} dateChosen onOpenChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Crea link" }));
    expect(actions.createLinksAction).toHaveBeenCalledWith({ targets: [{ splitId: SPLIT_A }] });
  });
});

/** REV-1 */
describe("SplitGroupSheet left open while the page is read again", () => {
  beforeEach(() => setReadingAgain(true));
  afterEach(() => setReadingAgain(false));
  it("saves against the version it was opened with", async () => {
    actions.setSplitAction.mockResolvedValue({ ok: false, code: "group_changed", message: "No." });
    const snap = snapshot([]);
    const sheet = (version: number) => (
      <SplitGroupSheet
        groupId={GROUP}
        groupName="Famiglia Bianchi"
        version={version}
        people={people}
        division={divisionOf(
          GROUP,
          people.map((m) => m.id),
          snap,
        )}
        links={snap.links}
        impactOf={() => ({ stop: 0, needed: 0 })}
        onOpenChange={() => {}}
      />
    );
    const view = render(sheet(7));
    view.rerender(sheet(8));
    await userEvent.click(screen.getByRole("button", { name: "Salva la divisione" }));
    expect(actions.setSplitAction).toHaveBeenCalledWith(expect.objectContaining({ version: 7 }));
  });
});
