// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setReadingAgain } from "@/components/return-read";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/invitati" }));

vi.mock("sonner", async () => {
  const actual = await vi.importActual<typeof import("sonner")>("sonner");
  const toast = Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() });
  return { ...actual, toast };
});

const actions = vi.hoisted(() => ({
  markPresenceAction: vi.fn(),
  restoreResponsesAction: vi.fn(),
  setDeadlineAction: vi.fn(),
  dismissDateNoticeAction: vi.fn(),
}));
vi.mock("./actions", () => actions);

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import { toast } from "sonner";
import { SelectionBar } from "@/features/guests/SelectionBar";
import { DateNotice } from "./DateNotice";
import { DeadlineSheet } from "./DeadlineSheet";
import { MarkPresenceDialog } from "./MarkPresenceDialog";
import { usePresenceActions } from "./use-presence-actions";
import type { MarkChanged, RsvpResponse } from "./view";

const ok = <T,>(data: T) => ({ ok: true as const, data });
const fail = (code: string, message = "boom") => ({ ok: false as const, code, message });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  // `readAgain` asks the app before reading again
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 200 })),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const answer = (guestId: string, over: Partial<RsvpResponse> = {}): RsvpResponse => ({
  guestId,
  status: "yes",
  diet: [],
  dietNote: null,
  answeredAt: "2027-01-01T10:00:00Z",
  source: "couple",
  ...over,
});
const idsOf = (n: number) => Array.from({ length: n }, (_, i) => `g${i}`);
const changedOf = (n: number, from = "g0"): MarkChanged[] =>
  idsOf(n).map((id, i) => ({
    id: i === 0 ? from : `${from}-${id}`,
    previous: null,
    token: "2027-02-01T10:00:00.000001+00:00",
  }));
const outcome = (n: number, extra = { unchanged: 0, skipped: 0 }) =>
  ok({ changed: changedOf(n), ...extra });

// ---------------------------------------------------------------- SelectionBar

describe("SelectionBar with 'Segna presenza' (DES-72)", () => {
  const base = {
    selectedCount: 3,
    filteredCount: 10,
    groups: [],
    busy: false,
    onSelectAll: vi.fn(),
    onClear: vi.fn(),
    onDone: vi.fn(),
    onAssignGroup: vi.fn().mockResolvedValue(true),
    onDelete: vi.fn(),
  };

  it("shows the four buttons and moves the assignments under 'Assegna…'", async () => {
    const onMarkPresence = vi.fn();
    render(<SelectionBar {...base} onMarkPresence={onMarkPresence} />);
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names).toEqual(
      expect.arrayContaining(["Segna presenza", "Assegna…", "Elimina", "Fine"]),
    );
    expect(screen.queryByRole("button", { name: "Assegna a gruppo" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Segna presenza" }));
    expect(onMarkPresence).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "Assegna…" }));
    expect(await screen.findByRole("button", { name: "Assegna a gruppo" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Assegna a tavolo" })).toBeNull(); // no tables
  });

  it("offers 'Assegna a tavolo' only with a live table, and the sheet is the same", async () => {
    const table = { id: "t1", name: "Tavolo 1" } as never;
    render(
      <SelectionBar
        {...base}
        tables={[table]}
        onAssignTable={vi.fn().mockResolvedValue(true)}
        onMarkPresence={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Assegna…" }));
    await userEvent.click(await screen.findByRole("button", { name: "Assegna a tavolo" }));
    expect(await screen.findByText(/andranno al tavolo scelto/)).toBeTruthy();
  });

  it("is the bar of R-03 without the prop", () => {
    render(<SelectionBar {...base} />);
    expect(screen.getByRole("button", { name: "Assegna a gruppo" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Segna presenza" })).toBeNull();
  });
});

// ---------------------------------------------------------------- MarkPresenceDialog

describe("MarkPresenceDialog", () => {
  const responses = [
    answer("g0", { source: "guest", diet: ["vegan"] }),
    answer("g1"),
    answer("g2", { status: "no", source: "guest" }),
  ];
  const open = (
    ids = idsOf(7),
    over: Partial<React.ComponentProps<typeof MarkPresenceDialog>> = {},
  ) => {
    const props = { ids, responses, onOpenChange: vi.fn(), onDone: vi.fn(), ...over };
    render(<MarkPresenceDialog {...props} />);
    return props;
  };
  const primary = () =>
    screen.getAllByRole("button").find((b) => /^Segna( |$)/.test(b.textContent ?? ""))!;

  it("starts with no choice: 'Scegli cosa segnare.' and the button off", () => {
    open();
    expect(screen.getByText("Segna presenza di 7 persone")).toBeTruthy();
    expect(screen.getByText("Scegli cosa segnare.")).toBeTruthy();
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("aria-checked"))).toEqual([
      "false",
      "false",
      "false",
    ]);
    expect((primary() as HTMLButtonElement).disabled).toBe(true);
  });

  it("Sì: real numbers, D10 'restano come sono'", async () => {
    open();
    await userEvent.click(screen.getByRole("radio", { name: "Sì" }));
    expect(screen.getByText("Segno Sì per 5 persone.")).toBeTruthy();
    expect(screen.getByText("1 aveva già risposto, 1 dall'invitato.")).toBeTruthy();
    expect(screen.getByText("2 hanno già detto Sì: restano come sono.")).toBeTruthy();
    expect(screen.queryByText(/preferenz/)).toBeNull();
    expect(primary().textContent).toBe("Segna Sì");
  });

  it("No: the preferences that will be cleared are a status line", async () => {
    open();
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    expect(screen.getByText("Segno No per 6 persone.")).toBeTruthy();
    const line = screen.getByText("1 preferenza verrà cancellata.");
    expect(line.getAttribute("role")).toBe("status");
    expect(screen.getByText("1 ha già detto No: resta come è.")).toBeTruthy();
  });

  it("In attesa: 'Tolgo la risposta' and the nobody-to-change case", async () => {
    open();
    await userEvent.click(screen.getByRole("radio", { name: "In attesa" }));
    expect(screen.getByText("Tolgo la risposta a 3 persone.")).toBeTruthy();
    expect(primary().textContent).toBe("Segna in attesa");
    cleanup();
    open(["g1", "g9"], { responses: [answer("g1", { status: "no" })] });
    await userEvent.click(screen.getByRole("radio", { name: "In attesa" }));
    // g1 answered, g9 did not: one to change
    expect(screen.getByText("Tolgo la risposta a 1 persona.")).toBeTruthy();
    expect(screen.getByText("1 è già in attesa: resta come è.")).toBeTruthy();
    cleanup();
    open(["g9"], { responses: [] });
    await userEvent.click(screen.getByRole("radio", { name: "In attesa" }));
    expect(screen.getByText("Nessuna persona da cambiare.")).toBeTruthy();
    expect((primary() as HTMLButtonElement).disabled).toBe(true);
  });

  it("runs in batches: 'Segno… N di M', cannot be closed meanwhile, then the true outcome", async () => {
    const gates: ((v: unknown) => void)[] = [];
    actions.markPresenceAction.mockImplementation(
      () => new Promise((resolve) => gates.push(resolve)),
    );
    const props = open(idsOf(2500), { responses: [] });
    await userEvent.click(screen.getByRole("radio", { name: "Sì" }));
    await userEvent.click(primary());
    expect(await screen.findByText("Segno… 0 di 2500")).toBeTruthy();
    expect(actions.markPresenceAction.mock.calls[0]![0].ids).toHaveLength(1000);
    expect(actions.markPresenceAction.mock.calls[0]![0].status).toBe("yes");
    // not dismissable: Esc, Annulla and the buttons are inert
    await userEvent.keyboard("{Escape}");
    expect(props.onOpenChange).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Annulla" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((primary() as HTMLButtonElement).disabled).toBe(true);
    await act(async () => gates[0]!(outcome(1000)));
    expect(await screen.findByText("Segno… 1000 di 2500")).toBeTruthy();
    await act(async () => gates[1]!(outcome(1000)));
    expect(await screen.findByText("Segno… 2000 di 2500")).toBeTruthy();
    await act(async () => gates[2]!(outcome(400, { unchanged: 100, skipped: 0 })));
    await waitFor(() => expect(props.onOpenChange).toHaveBeenCalledWith(false));
    expect(props.onDone).toHaveBeenCalledOnce();
    expect(nav.refresh).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenCalledWith(
      "2400 persone segnate Sì. 100 erano già Sì, non toccate.",
      expect.objectContaining({
        duration: expect.any(Number),
        action: expect.objectContaining({ label: "Annulla" }),
      }),
    );
    const options = vi.mocked(toast).mock.calls[0]![1] as { duration: number };
    expect(options.duration).toBeGreaterThanOrEqual(10_000);
  });

  it("a later batch failing rolls back the earlier ones: all or nothing", async () => {
    const first = outcome(1000);
    actions.markPresenceAction
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(fail("generic", "Non sono riuscito a salvare la presenza. Riprova."));
    actions.restoreResponsesAction.mockResolvedValueOnce(ok({ restored: 1000, left: 0 }));
    const props = open(idsOf(2500), { responses: [] });
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await userEvent.click(primary());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Non ho segnato nessuno: qualcosa non ha funzionato. Riprova.",
      ),
    );
    const items = actions.restoreResponsesAction.mock.calls[0]![0].items as { id: string }[];
    expect(items.map((i) => i.id)).toEqual(first.data.changed.map((c) => c.id));
    expect(nav.refresh).toHaveBeenCalled();
    expect(props.onOpenChange).not.toHaveBeenCalled();
    expect(screen.queryByText(/Segno…/)).toBeNull(); // buttons are back
  });

  it("a lost batch or a lost undo reads again only once the app answers (REV-1)", async () => {
    let answers: (v: Response) => void = () => {};
    const probe = vi.fn(() => new Promise<Response>((r) => (answers = r)));
    vi.stubGlobal("fetch", probe);
    actions.markPresenceAction.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => usePresenceActions());
    await act(async () => void (await result.current.mark(["g1"], "yes")));
    expect(probe).toHaveBeenCalledTimes(1);
    expect(nav.refresh).not.toHaveBeenCalled();
    await act(async () => answers(new Response(null, { status: 200 })));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("a thrown batch (network): outcome unknown, earlier batches rolled back, always refreshed", async () => {
    actions.markPresenceAction
      .mockResolvedValueOnce(outcome(1000))
      .mockRejectedValueOnce(new Error("offline"));
    actions.restoreResponsesAction.mockResolvedValueOnce(ok({ restored: 1000, left: 0 }));
    open(idsOf(2500), { responses: [] });
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await userEvent.click(primary());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Non so se l'ultimo gruppo è stato salvato. Ricarica la pagina e controlla.",
      ),
    );
    expect(actions.restoreResponsesAction).toHaveBeenCalledOnce();
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("a server failure coded 'unknown' keeps its own text (REV-76), not the thrown-call one", async () => {
    actions.markPresenceAction.mockResolvedValueOnce({
      ok: false,
      code: "unknown",
      message: "Non sono riuscito a segnare. Riprova.",
    });
    open(idsOf(3), { responses: [] });
    await userEvent.click(screen.getByRole("radio", { name: "Sì" }));
    await userEvent.click(primary());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Non sono riuscito a segnare. Riprova."),
    );
  });

  it("a thrown first batch also refreshes and does not claim nothing was marked", async () => {
    actions.markPresenceAction.mockRejectedValueOnce(new Error("offline"));
    open(idsOf(3), { responses: [] });
    await userEvent.click(screen.getByRole("radio", { name: "Sì" }));
    await userEvent.click(primary());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Non so se l'ultimo gruppo è stato salvato. Ricarica la pagina e controlla.",
      ),
    );
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("when the rollback cannot finish it says how many stayed marked", async () => {
    actions.markPresenceAction
      .mockResolvedValueOnce(outcome(1000))
      .mockResolvedValueOnce(fail("generic"));
    actions.restoreResponsesAction.mockResolvedValueOnce(fail("generic"));
    open(idsOf(2500), { responses: [] });
    await userEvent.click(screen.getByRole("radio", { name: "No" }));
    await userEvent.click(primary());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Ne sono rimaste segnate 1000 su 2500. Ricarica la pagina e controlla.",
      ),
    );
  });

  it("a first-batch failure shows the fixed message of the server", async () => {
    actions.markPresenceAction.mockResolvedValueOnce(
      fail("generic", "Non sono riuscito a salvare la presenza. Riprova."),
    );
    open(idsOf(3), { responses: [] });
    await userEvent.click(screen.getByRole("radio", { name: "Sì" }));
    await userEvent.click(primary());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Non sono riuscito a salvare la presenza. Riprova."),
    );
  });
});

// ---------------------------------------------------------------- Annulla in chunks (PO-1)

describe("usePresenceActions: Annulla", () => {
  type ToastOptions = {
    id: string;
    duration: number;
    action: { label: string; onClick: (e: { preventDefault: () => void }) => void };
  };

  async function markThenGrab(n: number) {
    actions.markPresenceAction.mockImplementation(async ({ ids }: { ids: string[] }) =>
      ok({ changed: changedOf(ids.length, ids[0]), unchanged: 0, skipped: 0 }),
    );
    const { result } = renderHook(() => usePresenceActions());
    await act(async () => {
      await result.current.mark(idsOf(n), "yes");
    });
    const first = vi.mocked(toast).mock.calls.at(-1)!;
    return { message: first[0] as string, options: first[1] as unknown as ToastOptions };
  }
  const press = async (options: ToastOptions) => {
    const event = { preventDefault: vi.fn() };
    await act(async () => options.action.onClick(event));
    return event;
  };

  it("lasts at least 10 s, restores every chunk and tells the result", async () => {
    const { options } = await markThenGrab(1500);
    expect(options.duration).toBeGreaterThanOrEqual(10_000);
    actions.restoreResponsesAction
      .mockResolvedValueOnce(ok({ restored: 1000, left: 0 }))
      .mockResolvedValueOnce(ok({ restored: 499, left: 1 }));
    nav.refresh.mockClear();
    const event = await press(options);
    expect(event.preventDefault).toHaveBeenCalled(); // the toast stays while it works
    expect(actions.restoreResponsesAction).toHaveBeenCalledTimes(2);
    expect(actions.restoreResponsesAction.mock.calls[0]![0].items).toHaveLength(1000);
    expect(actions.restoreResponsesAction.mock.calls[1]![0].items).toHaveLength(500);
    expect(toast).toHaveBeenLastCalledWith(
      "Ripristinate 1499 persone. 1 è cambiata nel frattempo e non è stata toccata.",
    );
    expect(nav.refresh).toHaveBeenCalledOnce();
  });

  it("two marks across remounts get two distinct toast ids", async () => {
    const first = await markThenGrab(3);
    const second = await markThenGrab(3); // a new hook instance, as after a dialog remount
    expect(first.options.id).not.toBe(second.options.id);
  });

  it("says 'Ripristino…' while it runs and ignores a second press", async () => {
    const { options } = await markThenGrab(10);
    let release: (v: unknown) => void = () => {};
    actions.restoreResponsesAction.mockImplementation(
      () => new Promise((resolve) => (release = resolve)),
    );
    await press(options);
    const running = vi.mocked(toast).mock.calls.at(-1)!;
    expect((running[1] as unknown as ToastOptions).action.label).toBe("Ripristino…");
    expect((running[1] as unknown as ToastOptions).id).toBe(options.id);
    await press(options); // the first toast's button pressed again
    expect(actions.restoreResponsesAction).toHaveBeenCalledOnce();
    await act(async () => release(ok({ restored: 10, left: 0 })));
    expect(toast).toHaveBeenLastCalledWith("Ripristinate 10 persone.");
    expect(toast.dismiss).toHaveBeenCalledWith(options.id);
  });

  it("stops at the first failed chunk and counts what came back (PO-1)", async () => {
    const { options } = await markThenGrab(2500); // chunks 1000, 1000, 500
    actions.restoreResponsesAction
      .mockResolvedValueOnce(ok({ restored: 1000, left: 0 }))
      .mockResolvedValueOnce(fail("generic", "Non sono riuscito ad annullare. Riprova."));
    nav.refresh.mockClear();
    await press(options);
    expect(actions.restoreResponsesAction).toHaveBeenCalledTimes(2); // the third never runs
    expect(toast.error).toHaveBeenCalledWith(
      "Annulla non completato: 1000 ripristinate, 1500 no. Ricarica la pagina e controlla.",
    );
    expect(nav.refresh).toHaveBeenCalledOnce();
  });

  it("a thrown chunk (dropped connection) stops the same way", async () => {
    const { options } = await markThenGrab(1200);
    actions.restoreResponsesAction.mockRejectedValueOnce(new Error("offline"));
    await press(options);
    expect(toast.error).toHaveBeenCalledWith(
      "Annulla non completato: 0 ripristinate, 1200 no. Ricarica la pagina e controlla.",
    );
  });
});

// ---------------------------------------------------------------- DeadlineSheet

describe("DeadlineSheet", () => {
  const TODAY = "2027-05-10";
  const mount = (over: Partial<React.ComponentProps<typeof DeadlineSheet>> = {}) => {
    const props = {
      responsesUntil: null,
      version: 0,
      weddingDate: "2027-09-03",
      today: TODAY,
      onOpenChange: vi.fn(),
      ...over,
    } satisfies React.ComponentProps<typeof DeadlineSheet>;
    const view = render(<DeadlineSheet {...props} />);
    return { props, view };
  };
  const field = () => screen.getByLabelText("Rispondono entro il") as HTMLInputElement;
  const type = (value: string) => fireEvent.change(field(), { target: { value } });
  const save = () => userEvent.click(screen.getByRole("button", { name: "Salva" }));

  it("has the title, the 23:59 line, the BR6 sentence and the focus on the date", async () => {
    mount();
    expect(screen.getByText("Scadenza delle risposte")).toBeTruthy();
    expect(screen.getByText("Valgono fino alle 23:59 di quel giorno.")).toBeTruthy();
    expect(
      screen.getByText(
        "I messaggi che hai già mandato restano come sono: chi apre il link vede sempre la scadenza aggiornata.",
      ),
    ).toBeTruthy();
    expect(field().min).toBe(TODAY);
    await waitFor(() => expect(document.activeElement).toBe(field()));
    expect(screen.queryByRole("button", { name: "Togli la scadenza" })).toBeNull();
  });

  it("today: 'stasera alle 23:59' as a status, no extra confirmation", async () => {
    mount();
    type(TODAY);
    const line = screen.getByText("Le risposte si chiudono stasera alle 23:59.");
    expect(line.getAttribute("role")).toBe("status");
    actions.setDeadlineAction.mockResolvedValue(ok({ version: 1, responsesUntil: TODAY }));
    await save();
    expect(actions.setDeadlineAction).toHaveBeenCalledWith({ until: TODAY, expectedVersion: 0 });
    expect(toast).toHaveBeenCalledWith("Scadenza salvata.");
  });

  it("only one warning: past date + 30 that day wins, else after the wedding", () => {
    mount();
    const lines = () => screen.queryAllByRole("status").map((n) => n.textContent);
    type("2027-12-01");
    expect(lines()).toEqual([
      "Le risposte si chiudono comunque il 3 ottobre, 30 giorni dopo il matrimonio: vale quella data.",
    ]);
    type("2027-09-20");
    expect(lines()).toEqual(["È dopo la data del matrimonio (3 settembre)."]);
    type("2027-06-12"); // before both: no warning
    expect(lines()).toEqual([]);
  });

  it("no warning without a wedding date", () => {
    mount({ weddingDate: null });
    type("2027-12-01");
    expect(screen.queryByText(/comunque|È dopo la data/)).toBeNull();
  });

  it("a past date is refused on the field without calling the server", async () => {
    mount();
    type("2027-05-09");
    await save();
    expect(
      screen.getByText("Questa data è già passata. Scegline una da oggi in poi."),
    ).toBeTruthy();
    expect(actions.setDeadlineAction).not.toHaveBeenCalled();
  });

  it("deadline_past from the server (midnight passed) is the same text", async () => {
    mount();
    type("2027-06-12");
    actions.setDeadlineAction.mockResolvedValue(fail("deadline_past"));
    await save();
    expect(
      await screen.findByText("Questa data è già passata. Scegline una da oggi in poi."),
    ).toBeTruthy();
  });

  it("deadline_invalid: 'Scegli una data entro i prossimi 3 anni.' on the field", async () => {
    mount();
    type("2031-06-12");
    actions.setDeadlineAction.mockResolvedValue(fail("deadline_invalid"));
    await save();
    expect(await screen.findByText("Scegli una data entro i prossimi 3 anni.")).toBeTruthy();
    expect(field().getAttribute("aria-invalid")).toBe("true");
  });

  it("an empty field is not 'Togli la scadenza': it asks for a date", async () => {
    mount();
    await save();
    expect(screen.getByText("Scegli una data.")).toBeTruthy();
    expect(actions.setDeadlineAction).not.toHaveBeenCalled();
  });

  it("deadline_changed: the new date shows, the field follows, the person saves again", async () => {
    const { props, view } = mount({ responsesUntil: "2027-06-12", version: 2 });
    type("2027-06-20");
    actions.setDeadlineAction.mockResolvedValue(fail("deadline_changed"));
    await save();
    expect(actions.setDeadlineAction).toHaveBeenCalledWith({
      until: "2027-06-20",
      expectedVersion: 2,
    });
    expect(nav.refresh).toHaveBeenCalled();
    expect(await screen.findByText(/Il tuo partner ha appena cambiato la scadenza/)).toBeTruthy();
    // the refresh brings the partner's value
    view.rerender(<DeadlineSheet {...props} responsesUntil="2027-07-01" version={3} />);
    expect(
      screen.getByText(
        "Il tuo partner ha appena cambiato la scadenza: ora è il 1 luglio. Controlla e salva di nuovo.",
      ),
    ).toBeTruthy();
    expect(field().value).toBe("2027-07-01");
    expect(props.onOpenChange).not.toHaveBeenCalled();
    actions.setDeadlineAction.mockResolvedValue(ok({ version: 4, responsesUntil: "2027-07-01" }));
    await save();
    expect(actions.setDeadlineAction).toHaveBeenLastCalledWith({
      until: "2027-07-01",
      expectedVersion: 3,
    });
  });

  it("'Togli la scadenza' exists only with a deadline and says 'Scadenza tolta.'", async () => {
    const { props } = mount({ responsesUntil: "2027-06-12", version: 1 });
    actions.setDeadlineAction.mockResolvedValue(ok({ version: 2, responsesUntil: null }));
    await userEvent.click(screen.getByRole("button", { name: "Togli la scadenza" }));
    expect(actions.setDeadlineAction).toHaveBeenCalledWith({ until: null, expectedVersion: 1 });
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Scadenza tolta."));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("a generic failure is an alert, the sheet stays open and 'Un attimo…' shows while saving", async () => {
    const { props } = mount();
    type("2027-06-12");
    let release: (v: unknown) => void = () => {};
    actions.setDeadlineAction.mockImplementation(() => new Promise((r) => (release = r)));
    await save();
    expect(screen.getByRole("button", { name: "Un attimo…" })).toBeTruthy();
    await act(async () =>
      release(fail("generic", "Non sono riuscito a salvare la scadenza. Riprova.")),
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Non sono riuscito a salvare la scadenza. Riprova.",
    );
    expect(props.onOpenChange).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------- DateNotice

describe("DateNotice", () => {
  const CHOSEN = "2027-03-01T10:00:00.123456+00:00";

  it("is nothing at zero", () => {
    const { container } = render(<DateNotice count={0} chosenAt={CHOSEN} canWrite />);
    expect(container.textContent).toBe("");
  });

  it("singular and plural, not an alert", () => {
    const view = render(<DateNotice count={1} chosenAt={CHOSEN} canWrite />);
    expect(
      screen.getByText(
        "1 persona ha risposto prima che la data fosse scelta: forse non la conosceva, rimanda il link se serve.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    view.rerender(<DateNotice count={4} chosenAt={CHOSEN} canWrite />);
    expect(
      screen.getByText(
        "4 persone hanno risposto prima che la data fosse scelta: forse non la conoscevano, rimanda il link se serve.",
      ),
    ).toBeTruthy();
  });

  it("read only: the text without 'Ho capito'", () => {
    render(<DateNotice count={2} chosenAt={CHOSEN} canWrite={false} />);
    expect(screen.getByText(/2 persone hanno risposto/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ho capito" })).toBeNull();
  });

  it("'Ho capito' hides it, says 'Avviso nascosto' and moves the focus to 'Presenze'", async () => {
    actions.dismissDateNoticeAction.mockResolvedValue(ok({ dismissedFor: CHOSEN }));
    const onFocusTarget = vi.fn();
    render(<DateNotice count={2} chosenAt={CHOSEN} canWrite onFocusTarget={onFocusTarget} />);
    await userEvent.click(screen.getByRole("button", { name: "Ho capito" }));
    expect(actions.dismissDateNoticeAction).toHaveBeenCalledWith({ chosenAt: CHOSEN });
    expect((await screen.findByRole("status")).textContent).toBe("Avviso nascosto");
    expect(screen.queryByText(/hanno risposto/)).toBeNull();
    expect(onFocusTarget).toHaveBeenCalledOnce();
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("a failed save keeps the notice and says so", async () => {
    actions.dismissDateNoticeAction.mockResolvedValue(fail("date_changed"));
    const onFocusTarget = vi.fn();
    render(<DateNotice count={2} chosenAt={CHOSEN} canWrite onFocusTarget={onFocusTarget} />);
    await userEvent.click(screen.getByRole("button", { name: "Ho capito" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Non sono riuscito a nascondere l'avviso. Riprova."),
    );
    expect(nav.refresh).toHaveBeenCalled(); // a stale notice goes away
    expect(onFocusTarget).not.toHaveBeenCalled();
    expect(screen.getByText(/2 persone hanno risposto/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ho capito" })).toBeTruthy();
  });
});

/** REV-1: the partner's value reaching the page must not take the place of what is being written. */
describe("DeadlineSheet left open while the page is read again", () => {
  beforeEach(() => setReadingAgain(true));
  afterEach(() => setReadingAgain(false));
  it("keeps what was typed and the version seen: the database then says it changed", async () => {
    const props = {
      responsesUntil: "2027-06-12",
      version: 2,
      weddingDate: "2027-09-03",
      today: "2027-05-10",
      onOpenChange: vi.fn(),
    } satisfies React.ComponentProps<typeof DeadlineSheet>;
    const view = render(<DeadlineSheet {...props} />);
    const field = screen.getByLabelText("Rispondono entro il") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "2027-06-20" } });
    view.rerender(<DeadlineSheet {...props} responsesUntil="2027-07-01" version={3} />);
    expect(field.value).toBe("2027-06-20");
    actions.setDeadlineAction.mockResolvedValue(fail("deadline_changed"));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(actions.setDeadlineAction).toHaveBeenCalledWith({
      until: "2027-06-20",
      expectedVersion: 2,
    });
  });
});
