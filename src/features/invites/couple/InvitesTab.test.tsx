// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GuestView } from "@/features/guests/data";
import type { Recipient } from "@/features/rsvp/view";
import { coupleNames } from "@/domain/invites";
import { DEFAULT_SETTINGS, NO_TEXTS, type InvitesData } from "../data";
import { InvitesTab as Tab } from "./InvitesTab";
import type { TestInviteSheetProps } from "./TestInviteSheet";
import { useInvitesDraft } from "./use-invites-draft";

const actions = vi.hoisted(() => ({ saveSettings: vi.fn(), saveText: vi.fn(), reload: vi.fn() }));
vi.mock("../actions", () => ({
  saveSettingsAction: actions.saveSettings,
  saveTextAction: actions.saveText,
  reloadInvitesAction: actions.reload,
}));
const sheet = vi.hoisted(() => ({ props: null as unknown }));
vi.mock("./TestInviteSheet", () => ({
  TestInviteSheet: (props: { onOpenChange: (open: boolean) => void }) => {
    sheet.props = props;
    return <button onClick={() => props.onOpenChange(false)}>Chiudi la prova</button>;
  },
}));
vi.mock("../fonts", () => ({ inviteFonts: { garamond: "serif", italiana: "serif" }, inviteFontClassName: "fonts" }));
vi.mock("../public/player", () => ({
  motionChoice: () => "reduced",
  createInvitePlayer: () => ({ show() {}, idle() {}, play() {}, dispose() {}, freeze() {}, stats: () => null }),
}));
const refresh = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ refresh }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const data = (extra: Partial<InvitesData> = {}): InvitesData => ({
  settings: DEFAULT_SETTINGS,
  texts: NO_TEXTS,
  date: "2027-09-03",
  datePeriod: false,
  place: "Villa dei Cipressi, Fiesole",
  openLinkIds: [],
  ...extra,
});
const guest = (id: string, firstName: string): GuestView =>
  ({ id, firstName, lastName: "Prova", category: "adult", deletedAt: null, version: 1 }) as GuestView;
const recipients: Recipient[] = [{ kind: "group", id: "g", name: "Famiglia Prova", memberIds: ["1", "2"] }];
const guests = [guest("1", "Anna"), guest("2", "Luca")];

/** The tab with its state, as the page holds it. */
function InvitesTab({ queue = null, ...props }: Omit<Parameters<typeof Tab>[0], "draft" | "queue"> & { queue?: Parameters<typeof Tab>[0]["queue"] }) {
  const draft = useInvitesDraft(props.data, coupleNames(props.partnerA, props.partnerB, 1).length)!;
  return <Tab {...props} draft={draft} queue={queue} />;
}

const view = (props: { data?: InvitesData; canWrite?: boolean; a?: string | null; b?: string | null } = {}) =>
  render(
    <InvitesTab
      data={props.data ?? data()}
      partnerA={props.a === undefined ? "Jolanda" : props.a}
      partnerB={props.b === undefined ? "Tito" : props.b}
      recipients={recipients}
      guests={guests}
      counts={{ sent: 1, toSend: 2, resend: 0 }}
      canWrite={props.canWrite ?? true}
    />,
  );
const emailTab = () => fireEvent.mouseDown(screen.getByRole("tab", { name: "Email" }), { button: 0 });
const editMessage = () => fireEvent.click(screen.getByRole("button", { name: "Modifica il messaggio" }));
const phraseField = () => screen.getByLabelText("Frase dell'invito") as HTMLTextAreaElement;
const focus = (field: HTMLElement) => act(() => field.focus());
const saved = (over: Partial<typeof DEFAULT_SETTINGS> = {}) => ({
  ok: true,
  settings: { ...DEFAULT_SETTINGS, version: 1, ...over },
});

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("Riepilogo", () => {
  it("shows the numbers, the line of the design and no switch; no guest to invent (BR1)", () => {
    view();
    expect(screen.getByTestId("invite-counts").textContent).toBe("Mandati 1 · Da mandare 2");
    expect(screen.getByText("Gli invitati vedono l'invito quando lo mandate.")).toBeTruthy();
    expect(screen.queryByText(/invitato finto/)).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("Da rimandare: the number, and the button that leads to them only when there is somebody", () => {
    const onShowResend = vi.fn();
    const props = { data: data(), partnerA: "Jolanda", partnerB: "Tito", recipients, guests, canWrite: false, onShowResend };
    const { rerender } = render(<InvitesTab {...props} counts={{ sent: 1, toSend: 0, resend: 2 }} />);
    expect(screen.getByTestId("invite-counts").textContent).toBe("Mandati 1 · Da mandare 0 · Da rimandare 2");
    fireEvent.click(screen.getByRole("button", { name: "2 da rimandare, vedi chi sono" }));
    expect(onShowResend).toHaveBeenCalledTimes(1);
    rerender(<InvitesTab {...props} counts={{ sent: 3, toSend: 0, resend: 0 }} />);
    expect(screen.queryByRole("button", { name: /da rimandare/ })).toBeNull();
  });

  it("the chat: one button with somebody to send to; with the links expired, a notice and no button (AC3, AC4)", () => {
    const onOpen = vi.fn();
    const props = { data: data(), partnerA: "Jolanda", partnerB: "Tito", recipients, guests, canWrite: true, counts: { sent: 1, toSend: 2, resend: 0 } };
    const { rerender } = render(<InvitesTab {...props} queue={{ onOpen }} />);
    fireEvent.click(screen.getByRole("button", { name: "Manda in chat" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    rerender(<InvitesTab {...props} queue="expired" />);
    expect(screen.getByTestId("inv-links-expired").textContent).toContain("I link sono scaduti: sposta la data per riattivarli.");
    expect(screen.queryByRole("button", { name: /Manda (in chat|gli inviti)/ })).toBeNull();
    rerender(<InvitesTab {...props} queue={{ onOpen }} counts={{ sent: 3, toSend: 0, resend: 0 }} />);
    expect(screen.queryByRole("button", { name: /Manda (in chat|gli inviti)/ })).toBeNull();
  });

  it("a new time saved reads the page again: the invitations sent with the old one are to send again", async () => {
    actions.saveSettings.mockResolvedValue(saved({ ceremonyTime: "17:00" }));
    view();
    expect(refresh).not.toHaveBeenCalled();
    const field = screen.getByLabelText("Ora della cerimonia (facoltativa)");
    fireEvent.change(field, { target: { value: "17:00" } });
    fireEvent.blur(field);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(actions.saveSettings).toHaveBeenCalledTimes(1);
  });

  it("says what is missing with the link to fix it", () => {
    view({ data: data({ date: null, place: null }), a: null, b: null });
    expect(screen.getByTestId("missing-couple").textContent).toContain("Scrivi almeno il nome di uno sposo");
    expect(within(screen.getByTestId("missing-date")).getByRole("link", { name: "Vai a Data e location" }).getAttribute("href")).toBe("/scelte/date");
    expect(screen.getByTestId("missing-place").textContent).toContain("Luogo da confermare");
  });

  it("read-only: the line, and nothing to change", () => {
    view({ canWrite: false });
    expect(screen.getByText("Potete vedere gli inviti, non cambiarli.")).toBeTruthy();
    expect(screen.queryByText(/Le scelte si salvano da sole/)).toBeNull();
    focus(phraseField());
    expect(screen.queryByRole("button", { name: /Salva|Inserisci|Manda una prova|Modifica il messaggio/ })).toBeNull();
    expect((screen.getByRole("radio", { name: "Fioritura" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Save the date (facoltativo)", () => {
  const people = { wedding: [{ id: "1", name: "Anna Prova", group: null }], party: [] };
  const std = {
    scope: "u1:w1",
    couple: ["Jolanda", "Tito"],
    date: "2027-09-03",
    datePeriod: false,
    town: "Fiesole",
    looks: { wedding: { style: "ceralacca", palette: 1 }, party: { style: "nero-oro", palette: 1 } },
    cards: [],
    senders: {},
    step: null,
  } as const;
  const tab = (saveTheDate?: NonNullable<Parameters<typeof Tab>[0]["saveTheDate"]>) => (
    <InvitesTab
      data={data()}
      partnerA="Jolanda"
      partnerB="Tito"
      recipients={recipients}
      guests={guests}
      counts={{ sent: 1, toSend: 2, resend: 0 }}
      canWrite
      saveTheDate={saveTheDate}
    />
  );

  it("never sent: a quiet entry point after Messaggi, and the numbers of the invitations as they were (AC8, AC12)", () => {
    render(tab({ data: std, people }));
    expect(screen.getByRole("button", { name: "Prepara il save the date" })).toBeTruthy();
    expect(screen.getByTestId("std-entry").textContent).toContain("Facoltativo");
    expect(screen.getByTestId("invite-counts").textContent).toBe("Mandati 1 · Da mandare 2");
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(actions.saveSettings).not.toHaveBeenCalled();
  });

  it("a card sent with another day: said in the summary and in its box, and the summary leads there (AC3)", () => {
    const sent = {
      id: "c1",
      event: "wedding",
      channel: "message",
      date: "2027-06-12",
      datePeriod: false,
      town: "Fiesole",
      phrase: "Segnatevi la data",
      message: "La data è {data}",
      sentAt: "2027-03-05T10:00:00+00:00",
      sentBy: "u1",
    };
    render(tab({ data: { ...std, cards: [sent] } as never, people }));
    const notice = screen.getByTestId("inv-std-changed");
    expect(notice.textContent).toContain("Il save the date che avete mandato diceva 12 giugno 2027. Mandatene uno nuovo.");
    expect(screen.getByTestId("std-entry-changed").textContent).toContain("diceva 12 giugno 2027");
    fireEvent.click(within(notice).getByRole("button", { name: "Vai al save the date" }));
    expect(document.activeElement).toBe(screen.getByTestId("std-entry"));
  });

  it("without the archive in the database there is no entry point", () => {
    render(tab());
    expect(screen.queryByTestId("std-entry")).toBeNull();
  });
});

describe("Musica", () => {
  it("one choice for each event, saved at once, and Annulla puts Nessuna musica back", async () => {
    actions.saveSettings.mockResolvedValue(saved({ weddingMusic: "canone" }));
    view();
    fireEvent.click(screen.getByRole("radio", { name: "Canone, Pachelbel" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Salvato", expect.anything()));
    expect(actions.saveSettings).toHaveBeenCalledWith({
      version: 0,
      patch: { wedding_music: "canone" },
    });
    const undo = (toast.mock.calls[0]![1] as { action: { onClick: () => void } }).action;
    actions.saveSettings.mockResolvedValue(saved());
    act(() => undo.onClick());
    await waitFor(() =>
      expect(actions.saveSettings).toHaveBeenLastCalledWith({
        version: 1,
        patch: { wedding_music: null },
      }),
    );
  });
});

describe("Aspetto", () => {
  it("a style is saved at once with its colour, and Annulla puts it back", async () => {
    actions.saveSettings.mockResolvedValue(saved({ weddingStyle: "fioritura" }));
    view();
    fireEvent.click(screen.getByRole("radio", { name: "Fioritura" }));
    await waitFor(() => expect(actions.saveSettings).toHaveBeenCalled());
    expect(actions.saveSettings).toHaveBeenCalledWith({ version: 0, patch: { wedding_style: "fioritura", wedding_palette: 1 } });
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Salvato", expect.anything()));
    const undo = (toast.mock.calls[0]![1] as { action: { onClick: () => void } }).action;
    actions.saveSettings.mockResolvedValue(saved());
    act(() => undo.onClick());
    await waitFor(() => expect(actions.saveSettings).toHaveBeenCalledTimes(2));
    expect(actions.saveSettings).toHaveBeenLastCalledWith({ version: 1, patch: { wedding_style: "ceralacca", wedding_palette: 1 } });
  });

  it("every colour has its written name and going back to a style finds its colour", async () => {
    actions.saveSettings.mockImplementation(async ({ patch }: { patch: object }) => saved({ ...patch, version: 1 } as never));
    view();
    for (const name of ["Salvia e rosso", "Cipria e bordeaux", "Azzurro e blu", "Avorio e oro"]) {
      expect(screen.getByRole("radio", { name })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("radio", { name: "Azzurro e blu" }));
    fireEvent.click(screen.getByRole("radio", { name: "Fedi" }));
    fireEvent.click(screen.getByRole("radio", { name: "Ceralacca" }));
    await waitFor(() => expect(actions.saveSettings).toHaveBeenCalledTimes(3));
    expect(actions.saveSettings.mock.calls[2]![0].patch).toEqual({ wedding_style: "ceralacca", wedding_palette: 3 });
  });

  it("Party shows its own three styles", () => {
    view();
    fireEvent.click(screen.getByRole("radio", { name: "Party" }));
    const styles = within(screen.getByRole("radiogroup", { name: "Stile" }));
    for (const name of ["Nero e oro", "Champagne", "Luci in giardino"]) expect(styles.getByRole("radio", { name })).toBeTruthy();
  });

  it("a time is saved when the field is left; Togli l'ora puts the line away", async () => {
    actions.saveSettings.mockResolvedValue(saved({ ceremonyTime: "16:30" }));
    view();
    const field = screen.getByLabelText("Ora della cerimonia (facoltativa)");
    fireEvent.change(field, { target: { value: "16:30" } });
    expect(actions.saveSettings).not.toHaveBeenCalled();
    fireEvent.blur(field);
    await waitFor(() => expect(actions.saveSettings).toHaveBeenCalledWith({ version: 0, patch: { ceremony_time: "16:30" } }));
    await screen.findByRole("button", { name: "Togli l'ora" });
    actions.saveSettings.mockResolvedValue(saved());
    fireEvent.click(screen.getByRole("button", { name: "Togli l'ora" }));
    await waitFor(() => expect(actions.saveSettings).toHaveBeenLastCalledWith({ version: 1, patch: { ceremony_time: null } }));
  });

  it("Chi viene per primo shows both orders with the names", async () => {
    actions.saveSettings.mockResolvedValue(saved({ firstPartner: 2 }));
    view();
    fireEvent.click(screen.getByRole("radio", { name: "Tito e Jolanda" }));
    await waitFor(() => expect(actions.saveSettings).toHaveBeenCalledWith({ version: 0, patch: { first_partner: 2 } }));
    // the names in the menu follow it
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("a failed save goes back and offers Riprova", async () => {
    actions.saveSettings.mockResolvedValueOnce({ ok: false, code: "error", message: "Non sono riuscito a salvare. Riprova." });
    view();
    fireEvent.click(screen.getByRole("radio", { name: "Fioritura" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Non sono riuscito a salvare. Riprova.");
    expect((screen.getByRole("radio", { name: "Ceralacca" }) as HTMLButtonElement).getAttribute("aria-checked")).toBe("true");
    actions.saveSettings.mockResolvedValue(saved({ weddingStyle: "fioritura" }));
    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));
    await waitFor(() => expect(actions.saveSettings).toHaveBeenCalledTimes(2));
  });

  it("two quick changes, the second fails, the third succeeds: only the failed one is taken back, no false conflict", async () => {
    actions.saveSettings
      .mockResolvedValueOnce(saved({ firstPartner: 2, version: 1 }))
      .mockResolvedValueOnce({ ok: false, code: "error", message: "Non sono riuscito a salvare. Riprova." })
      .mockResolvedValueOnce(saved({ firstPartner: 2, partyTime: "21:00", version: 2 }));
    view();
    fireEvent.click(screen.getByRole("radio", { name: "Tito e Jolanda" }));
    const ceremony = screen.getByLabelText("Ora della cerimonia (facoltativa)") as HTMLInputElement;
    fireEvent.change(ceremony, { target: { value: "16:30" } });
    fireEvent.blur(ceremony);
    fireEvent.click(screen.getByRole("radio", { name: "Party" }));
    const party = screen.getByLabelText("Ora del party (facoltativa)");
    fireEvent.change(party, { target: { value: "21:00" } });
    fireEvent.blur(party);
    await waitFor(() => expect(actions.saveSettings).toHaveBeenCalledTimes(3));
    const calls = actions.saveSettings.mock.calls.map((c) => c[0]);
    expect(calls).toEqual([
      { version: 0, patch: { first_partner: 2 } },
      { version: 1, patch: { ceremony_time: "16:30" } },
      // the version of the person's own first save, never an old one
      { version: 1, patch: { party_time: "21:00" } },
    ]);
    expect(actions.reload).not.toHaveBeenCalled();
    await screen.findByRole("alert");
    expect(screen.getByRole("radio", { name: "Tito e Jolanda" }).getAttribute("aria-checked")).toBe("true");
    expect((screen.getByLabelText("Ora del party (facoltativa)") as HTMLInputElement).value).toBe("21:00");
    fireEvent.click(screen.getByRole("radio", { name: "Matrimonio" }));
    expect((screen.getByLabelText("Ora della cerimonia (facoltativa)") as HTMLInputElement).value).toBe("");
  });

  it("the partner saved first: the dialog, and Salva comunque saves on top of theirs", async () => {
    actions.saveSettings.mockResolvedValueOnce({ ok: false, code: "changed_elsewhere" });
    actions.reload.mockResolvedValue(data({ settings: { ...DEFAULT_SETTINGS, weddingStyle: "fedi", version: 4 } }));
    view();
    fireEvent.click(screen.getByRole("radio", { name: "Fioritura" }));
    expect(await screen.findByText(/Il tuo partner ha modificato l'aspetto degli inviti/)).toBeTruthy();
    expect(actions.saveSettings).toHaveBeenCalledTimes(1);
    actions.saveSettings.mockResolvedValue(saved({ weddingStyle: "fioritura", version: 5 }));
    fireEvent.click(screen.getByRole("button", { name: "Salva comunque" }));
    await waitFor(() => expect(actions.saveSettings).toHaveBeenCalledTimes(2));
    expect(actions.saveSettings).toHaveBeenLastCalledWith({ version: 4, patch: { wedding_style: "fioritura", wedding_palette: 1 } });
  });
});

describe("Frase", () => {
  const phrase = phraseField;

  it("starts with the default text: no Salva, no reset, no Inserisci (AC6)", () => {
    view();
    expect(phrase().value).toBe("Con gioia {vi} invitiamo al nostro matrimonio");
    expect(screen.queryByRole("button", { name: /Salva|Torna al testo|Inserisci/ })).toBeNull();
  });

  it("Inserisci is there only while the field has the focus; a changed text says Non salvato (AC6, AC7)", async () => {
    view();
    focus(phrase());
    expect(screen.getByRole("button", { name: "Inserisci Nomi" })).toBeTruthy();
    focus(screen.getByLabelText("Per chi"));
    expect(screen.queryByRole("button", { name: "Inserisci Nomi" })).toBeNull();
    expect(screen.queryByText("Non salvato")).toBeNull();
    fireEvent.change(phrase(), { target: { value: "Vi aspettiamo" } });
    expect(screen.getByText("Non salvato")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Salva la frase" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Torna al testo predefinito" })).toBeTruthy();
    expect(within(screen.getByRole("radio", { name: "Matrimonio" })).getByTestId("unsaved-dot")).toBeTruthy();
    expect(within(screen.getByRole("radio", { name: "Party" })).queryByTestId("unsaved-dot")).toBeNull();
    expect(screen.getByRole("radio", { name: "Matrimonio", description: "testo non salvato" })).toBeTruthy();
    expect(screen.getByText("testo non salvato", { selector: "span" }).hidden).toBe(true); // never met reading down the page
  });

  it("the buttons put the data where the cursor is", () => {
    view();
    fireEvent.change(phrase(), { target: { value: "Ciao  amici" } });
    focus(phrase());
    phrase().setSelectionRange(5, 5);
    fireEvent.click(screen.getByRole("button", { name: "Inserisci Nomi" }));
    expect(phrase().value).toBe("Ciao {nomi} amici");
  });

  it("an unknown piece or a text too long is not saved and says why", () => {
    view();
    fireEvent.change(phrase(), { target: { value: "Ciao {foo}" } });
    expect(screen.getByRole("alert").textContent).toBe("«{foo}» non lo conosco: scegli dai pulsanti.");
    expect((screen.getByRole("button", { name: "Salva la frase" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(phrase(), { target: { value: "a".repeat(91) } });
    expect(screen.getByRole("alert").textContent).toBe("Troppo lunga: massimo 90 caratteri.");
  });

  it("data that is not there yet is named, the default phrase is shown, and the text can be saved (BR5)", () => {
    view({ data: data({ place: null }) });
    fireEvent.change(phrase(), { target: { value: "Vi aspettiamo a {luogo}" } });
    const note = screen.getByText(/La frase usa il luogo, che non c'è ancora/);
    expect(note.textContent).toContain("l'invito mostra la frase predefinita");
    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByRole("button", { name: "Salva la frase" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("saves the text; a text equal to the default is saved as the default", async () => {
    actions.saveText.mockResolvedValue({ ok: true, value: "Vi aspettiamo", version: 1 });
    view();
    fireEvent.change(phrase(), { target: { value: "  Vi aspettiamo " } });
    fireEvent.click(screen.getByRole("button", { name: "Salva la frase" }));
    await waitFor(() =>
      expect(actions.saveText).toHaveBeenCalledWith({ event: "wedding", field: "phrase", version: 0, value: "Vi aspettiamo" }),
    );
    actions.saveText.mockResolvedValue({ ok: true, value: null, version: 2 });
    fireEvent.change(phrase(), { target: { value: "Con gioia {vi} invitiamo al nostro matrimonio" } });
    fireEvent.click(screen.getByRole("button", { name: "Salva la frase" }));
    await waitFor(() =>
      expect(actions.saveText).toHaveBeenLastCalledWith({ event: "wedding", field: "phrase", version: 1, value: null }),
    );
  });

  it("Torna al testo predefinito saves the default", async () => {
    actions.saveText.mockResolvedValue({ ok: true, value: null, version: 3 });
    view({ data: data({ texts: { ...NO_TEXTS, wedding: { ...NO_TEXTS.wedding, phrase: { value: "Un'altra frase", version: 2 } } } }) });
    expect(phrase().value).toBe("Un'altra frase");
    fireEvent.click(screen.getAllByRole("button", { name: "Torna al testo predefinito" })[0]!);
    await waitFor(() =>
      expect(actions.saveText).toHaveBeenCalledWith({ event: "wedding", field: "phrase", version: 2, value: null }),
    );
    expect(phrase().value).toBe("Con gioia {vi} invitiamo al nostro matrimonio");
  });
});

describe("Messaggi e anteprima", () => {
  it("the party preview has no real recipient when nobody is invited to the party alone: sample names, declared", () => {
    view();
    fireEvent.click(screen.getByRole("radio", { name: "Party" }));
    const select = screen.getByLabelText("Per chi") as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(["Nomi di esempio, non sono veri"]);
    expect(screen.getAllByText("Nomi di esempio, non sono veri").length).toBeGreaterThan(1);
  });

  it("a real recipient with the couple's names missing says the couple shown is a sample", () => {
    view({ a: null, b: null });
    const note = screen.getByTestId("sample-couple");
    expect(note.textContent).toContain("Mancano i vostri nomi: qui vedi nomi di esempio");
    expect(within(note).getByRole("link", { name: "Vai a Opzioni" }).getAttribute("href")).toBe("/altro/profili");
  });

  it("the phrase says that {vi} turns into ti or vi by itself, while it is being written", () => {
    view();
    focus(phraseField());
    expect(screen.getByText("{vi} diventa da solo «ti» o «vi».")).toBeTruthy();
  });

  it("Messaggi shows the finished chat message; the field comes with Modifica il messaggio (AC6)", () => {
    view();
    const chat = screen.getByTestId("finished-chat");
    expect(chat.textContent).toContain("Ciao Anna e Luca");
    expect(chat.textContent).toContain("/rsvp/il-loro-link");
    expect(screen.queryByLabelText("Messaggio in chat")).toBeNull();
    editMessage();
    const field = screen.getByLabelText("Messaggio in chat") as HTMLTextAreaElement;
    expect(field.value).toContain("Ciao {nomi}");
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "Ciao {nomi}, eccoci" } });
    expect(screen.getByTestId("finished-chat").textContent).toContain("Ciao Anna e Luca, eccoci");
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("switching Matrimonio/Party or Chat/Email never takes the focus into a message field (REV-5)", () => {
    render(
      <InvitesTab
        data={data()}
        partnerA="Jolanda"
        partnerB="Tito"
        recipients={recipients}
        guests={guests}
        counts={null}
        email={{ service: "on", toAll: null }}
        canWrite
      />,
    );
    const pick = (name: string) => {
      const radio = screen.getByRole("radio", { name: new RegExp(name) });
      focus(radio);
      fireEvent.click(radio);
      expect(document.activeElement).toBe(radio);
    };
    editMessage();
    expect(document.activeElement).toBe(screen.getByLabelText("Messaggio in chat"));
    pick("Party");
    pick("Matrimonio");
    emailTab();
    editMessage();
    expect(document.activeElement).toBe(screen.getByLabelText("Oggetto dell'email"));
    pick("Party");
    const chat = screen.getByRole("tab", { name: "Chat" });
    focus(chat);
    fireEvent.mouseDown(chat, { button: 0 });
    expect(document.activeElement).toBe(chat);
  });

  describe("emails to guests", () => {
    const onOpen = vi.fn();
    const withEmail = (email: Parameters<typeof InvitesTab>[0]["email"], more: { data?: InvitesData; canWrite?: boolean } = {}) =>
      render(
        <InvitesTab
          data={more.data ?? data()}
          partnerA="Jolanda"
          partnerB="Tito"
          recipients={recipients}
          guests={guests}
          counts={null}
          email={email}
          canWrite={more.canWrite ?? true}
        />,
      );

    it("an email waiting is something to send; with nobody who has an address there is no way by email", () => {
      // the fixtures have no address: nothing to offer by email, and no chat without a queue
      withEmail({ service: "on", toAll: { left: 3, started: false, others: 0, onOpen } });
      expect(screen.queryByRole("button", { name: "Manda gli inviti" })).toBeNull();
      cleanup();
      render(
        <InvitesTab
          data={data()}
          partnerA="Jolanda"
          partnerB="Tito"
          recipients={recipients}
          guests={[{ ...guest("1", "Anna"), email: "anna@example.test" }, guests[1]!]}
          counts={null}
          email={{ service: "on", toAll: { left: 3, started: false, others: 0, onOpen } }}
          canWrite
        />,
      );
      expect(screen.getByRole("button", { name: "Manda gli inviti" })).toBeTruthy();
    });

    it("off: a notice that says why and where; read only: nothing at all", () => {
      const { unmount } = withEmail({ service: "off", toAll: null });
      expect(screen.getByTestId("inv-email-off").textContent).toContain("Le email agli invitati non sono accese. Puoi mandare il link in chat");
      expect(screen.getByRole("link", { name: "Vai a Servizio email" }).getAttribute("href")).toBe("/altro/servizio-email");
      unmount();
      withEmail({ service: "off", toAll: null }, { canWrite: false });
      expect(screen.queryByTestId("inv-email-off")).toBeNull();
    });

    it("subject and text are in Messaggi, by event, and saved on their own (AC3)", async () => {
      actions.saveText.mockResolvedValue({ ok: true, value: "Ciao {nomi}", version: 1 });
      withEmail({ service: "off", toAll: null });
      emailTab();
      const mail = screen.getByTestId("finished-email").textContent;
      expect(mail).toContain("Da Jolanda e Tito");
      expect(mail).toContain("Jolanda e Tito si sposano: l'invito per Anna e Luca");
      expect(mail).toContain("Apri l'invito");
      editMessage();
      const subject = screen.getByLabelText("Oggetto dell'email") as HTMLTextAreaElement;
      expect(subject.value).toBe("{sposi} si sposano: l'invito per {nomi}");
      fireEvent.change(subject, { target: { value: "Ciao {nomi}" } });
      fireEvent.click(screen.getByRole("button", { name: "Salva l'oggetto" }));
      await waitFor(() =>
        expect(actions.saveText).toHaveBeenCalledWith({ event: "wedding", field: "subject", version: 0, value: "Ciao {nomi}" }),
      );
      fireEvent.change(subject, { target: { value: "Vi aspettiamo" } });
      expect(within(screen.getByRole("tab", { name: "Email" })).getByTestId("unsaved-dot")).toBeTruthy();
      expect(within(screen.getByRole("tab", { name: "Chat" })).queryByTestId("unsaved-dot")).toBeNull();
      fireEvent.click(screen.getByRole("radio", { name: "Party" }));
      expect((screen.getByLabelText("Testo dell'email") as HTMLTextAreaElement).value).toContain("si festeggia");
    });

    it("a piece of data that is missing: it can be saved, and it says the emails wait for it (BR5)", () => {
      withEmail({ service: "on", toAll: null }, { data: data({ place: null }) });
      emailTab();
      editMessage();
      fireEvent.change(screen.getByLabelText("Testo dell'email"), { target: { value: "Ci vediamo a {luogo}" } });
      expect(screen.getByText(/Qui c'è il luogo, che non avete ancora scelto: finché manca, le email non partono/)).toBeTruthy();
      expect((screen.getByRole("button", { name: "Salva il testo dell'email" }) as HTMLButtonElement).disabled).toBe(false);
    });
  });

  it("the preview is for a recipient of the list, or for sample names that say so", () => {
    view();
    const select = screen.getByLabelText("Per chi") as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(["Anna e Luca", "Nomi di esempio, non sono veri"]);
    expect(screen.getByRole("heading", { name: "Anteprima per Anna e Luca" })).toBeTruthy();
    fireEvent.change(select, { target: { value: "sample" } });
    expect(screen.getAllByText("Nomi di esempio, non sono veri").length).toBeGreaterThan(1);
    expect(screen.getByRole("heading", { name: "Anteprima per Marta, Luca, Sofia, Leo e Nina" })).toBeTruthy();
  });
});

describe("La pagina (FEAT-2026-030)", () => {
  it("the order: Riepilogo, the events, the preview, Aspetto, Musica, Cosa c'è scritto, Messaggi (AC1)", () => {
    view();
    // the invitation cards have headings of their own: only the ones of the page
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .filter((h) => h.id.startsWith("inv-"))
        .map((h) => h.textContent),
    ).toEqual(["Riepilogo", "Aspetto", "Musica", "Cosa c'è scritto", "Messaggi"]);
    const before = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const events = screen.getByRole("radiogroup", { name: "Invito per" });
    expect(before(events, screen.getByLabelText("Per chi"))).toBe(true);
    expect(before(screen.getByLabelText("Per chi"), screen.getByRole("heading", { name: "Aspetto" }))).toBe(true);
  });

  it("only the hour of the chosen event (AC5)", () => {
    view();
    expect(screen.queryByLabelText("Ora del party (facoltativa)")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Party" }));
    expect(screen.queryByLabelText("Ora della cerimonia (facoltativa)")).toBeNull();
    expect(screen.getByLabelText("Ora del party (facoltativa)")).toBeTruthy();
  });

  it("who is chosen does not get the party invitation: said with the names, and back on Matrimonio (AC8)", () => {
    view();
    const select = () => screen.getByLabelText("Per chi") as HTMLSelectElement;
    fireEvent.change(select(), { target: { value: "group:g" } });
    fireEvent.click(screen.getByRole("radio", { name: "Party" }));
    expect(screen.getByTestId("not-here").textContent).toBe(
      "Anna e Luca non ricevono l'invito al party. Per il party vedete nomi di esempio.",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Matrimonio" }));
    expect(screen.getByTestId("not-here").textContent).toBe("");
    expect(select().value).toBe("group:g");
  });

  it("a failed text save is said in its card, with Riprova (AC10)", async () => {
    actions.saveText.mockResolvedValue({ ok: false, code: "error", message: "Non sono riuscito a salvare. Riprova." });
    view();
    editMessage();
    fireEvent.change(screen.getByLabelText("Messaggio in chat"), { target: { value: "Ciao {nomi}" } });
    fireEvent.click(screen.getByRole("button", { name: "Salva il messaggio" }));
    const alert = await screen.findByRole("alert");
    expect(alert.closest("section")!.getAttribute("aria-labelledby")).toBe("inv-messages");
    fireEvent.click(within(alert).getByRole("button", { name: "Riprova" }));
    await waitFor(() => expect(actions.saveText).toHaveBeenCalledTimes(2));
  });

  it("Manda una prova opens the sheet with what is on screen, drafts included, and saves nothing (AC11)", async () => {
    view();
    focus(phraseField());
    fireEvent.change(phraseField(), { target: { value: "Vi aspettiamo {foo}" } });
    const open = screen.getByRole("button", { name: "Manda una prova" });
    fireEvent.click(open);
    await screen.findByRole("button", { name: "Chiudi la prova" });
    const props = sheet.props as TestInviteSheetProps;
    expect(props.start).toEqual({ event: "wedding", optionId: "group:g" });
    expect(props.service).toBeNull();
    expect(props.unsaved("wedding")).toBe(true);
    expect(props.unsaved("party")).toBe(false);
    expect(props.screenOf("wedding", "group:g")).toEqual({
      event: "wedding",
      style: "ceralacca",
      palette: 1,
      time: null,
      music: null,
      first: 1,
      texts: { phrase: "Vi aspettiamo {foo}", chat: null, subject: null, email: null },
      guestIds: ["1", "2"],
    });
    expect(props.screenOf("party", "sample").guestIds).toBeNull();
    // what left is kept with the tab's state, not with the sheet
    const sent = { of: "x", note: { tone: "ok", title: "Prova mandata" }, at: 1 } as const;
    act(() => props.onSent!(sent));
    expect((sheet.props as TestInviteSheetProps).last).toEqual(sent);
    fireEvent.click(screen.getByRole("button", { name: "Chiudi la prova" }));
    await waitFor(() => expect(document.activeElement).toBe(open));
    expect(actions.saveText).not.toHaveBeenCalled();
    expect(actions.saveSettings).not.toHaveBeenCalled();
  });

  it("without the names of the couple there is no test, with the way to Opzioni (AC16)", () => {
    view({ a: null, b: null });
    expect((screen.getByRole("button", { name: "Manda una prova" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(screen.getByTestId("test-blocked")).getByRole("link", { name: "Vai a Opzioni" })).toBeTruthy();
  });
});

describe("La pagina del matrimonio", () => {
  const props = { data: data(), partnerA: "Jolanda", partnerB: "Tito", recipients, guests, canWrite: true, counts: null };

  it("has its box with one way in, and none on a database without it (FEAT-2026-039)", () => {
    const { rerender } = render(<InvitesTab {...props} />);
    expect(screen.queryByTestId("page-entry")).toBeNull();
    rerender(<InvitesTab {...props} weddingPage />);
    const box = within(screen.getByTestId("page-entry"));
    expect(box.getByRole("link", { name: "Apri la pagina" }).getAttribute("href")).toBe("/invitati/pagina");
  });
});
