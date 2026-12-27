// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SentSaveTheDate } from "@/domain/invites/save-the-date";
import type { VideoRunner, VideoState } from "../files/runner";
import { SHARE_BACK_MS, SHARE_OPEN_MS } from "../files/share";
import type { SaveTheDateData } from "./data";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/font/google", () => {
  const font = () => ({ style: { fontFamily: "serif" }, variable: "font" });
  return { Cormorant_Garamond: font, Italiana: font };
});
const actions = vi.hoisted(() => ({ load: vi.fn(), mark: vi.fn(), unmark: vi.fn() }));
vi.mock("./actions", () => ({
  loadSaveTheDateAction: actions.load,
  markSaveTheDateAction: actions.mark,
  unmarkSaveTheDateAction: actions.unmark,
}));
const step = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock("@/features/timeline/actions", () => ({ setTaskStatusAction: step.set }));
// the invitations' own actions, pulled in by `StillPreview`
vi.mock("../send-actions", () => ({}));
vi.mock("@/features/rsvp/actions", () => ({}));
vi.mock("../couple/InvitePreview", () => ({
  InvitePreview: ({ content }: { content: { phrase: string; names: string[]; placeText: string } }) => (
    <div data-testid="live">{`${content.names.join()}|${content.phrase}|${content.placeText}`}</div>
  ),
}));
const video = vi.hoisted(() => ({
  state: { phase: "idle" } as VideoState,
  listeners: new Set<() => void>(),
  open: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("../files/runner", () => ({
  createVideoRunner: (): VideoRunner => ({
    state: () => video.state,
    working: () => false,
    subscribe: (l) => {
      video.listeners.add(l);
      return () => video.listeners.delete(l);
    },
    open: video.open,
    ahead: () => {},
    cancel: video.cancel,
    dispose: () => {},
  }),
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

import { SaveTheDateBlock, useSaveTheDateEntry, type SaveTheDateEntry } from "./SaveTheDateBlock";
import type { People } from "./SaveTheDateSheet";

const card = (extra: Partial<SentSaveTheDate> = {}): SentSaveTheDate => ({
  id: "00000000-0000-4000-8000-000000000001",
  channel: "video",
  event: "wedding",
  style: "fioritura",
  palette: 2,
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  town: "Fiesole",
  phrase: "Una data da segnare: ci sposiamo!",
  message: "Segnatevi il {data}! {sposi}",
  sentAt: "2027-03-03T10:00:00+00:00",
  sentBy: "u1",
  ...extra,
});
const data = (extra: Partial<SaveTheDateData> = {}): SaveTheDateData => ({
  scope: "u1:w1",
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  datePeriod: false,
  town: "Fiesole",
  looks: { wedding: { style: "ceralacca", palette: 1 }, party: { style: "nero-oro", palette: 1 } },
  cards: [],
  senders: { u1: "Jolanda" },
  step: { id: "t1", version: 3 },
  ...extra,
});
const person = (name: string, group: string | null = null) => ({ id: name, name, group });
const PEOPLE: People = { wedding: [person("Anna Prova", "Famiglia Prova"), person("Luca Prova")], party: [person("Marta")] };

const shared = vi.fn();
const onMusic = vi.fn();
/** The box with its data, as the Inviti tab holds them. */
function Block({ canWrite, ...entry }: SaveTheDateEntry & { canWrite: boolean }) {
  const state = useSaveTheDateEntry(entry)!;
  return (
    <SaveTheDateBlock
      state={state}
      canWrite={canWrite}
      music={{ value: null, onChange: onMusic, failed: null, clearFailed: () => {} }}
    />
  );
}
const view =(props: { data?: SaveTheDateData; canWrite?: boolean; people?: People } = {}) => {
  const given = props.data ?? data();
  actions.load.mockResolvedValue(given);
  return render(
    <Block data={given} people={props.people ?? PEOPLE} canWrite={props.canWrite ?? true} openOnMount />,
  );
};
const settle = () => act(async () => {});
// the sheet is loaded when it is opened: here before, or the first test would also time how long that takes
beforeAll(async () => void (await import("./SaveTheDateSheet")), 30_000);

const open = async (props: Parameters<typeof view>[0] = {}) => {
  const out = view(props);
  await screen.findByTestId("save-the-date");
  await settle();
  return out;
};
const ready = () =>
  act(async () => {
    video.state = { phase: "ready", file: new File(["x"], "invito.mp4", { type: "video/mp4" }) };
    for (const l of [...video.listeners]) l();
  });
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const prepare = async () => {
  await press("Prepara il video");
  await ready();
};
const phraseField = () => screen.getByRole("textbox", { name: "Frase sulla cartolina" }) as HTMLInputElement;
const messageField = () => screen.getByRole("textbox", { name: "Messaggio in chat" }) as HTMLTextAreaElement;
const sentText = () => screen.getByTestId("std-message").textContent!;
const DEFAULT_MESSAGE =
  "Ci sposiamo! La data da segnare: 12 giugno 2027, Fiesole. L'invito con tutti i dettagli arriva più avanti. Jolanda e Tito";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  video.state = { phase: "idle" };
  video.listeners.clear();
  actions.mark.mockResolvedValue({ ok: true, sentAt: "2027-03-05T10:00:00+00:00", sentBy: "u1" });
  actions.unmark.mockResolvedValue({ ok: true });
  step.set.mockResolvedValue({ ok: true, data: { id: "t1", version: 4 } });
  shared.mockResolvedValue(undefined);
  Object.assign(navigator, { share: shared, canShare: () => true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("what the sheet shows", () => {
  it("the thumbnails of the styles are this card, never the sample invitation", async () => {
    await open();
    const tiles = [...screen.getByRole("radiogroup", { name: "Stile" }).querySelectorAll("label")];
    expect(tiles).toHaveLength(3);
    for (const tile of tiles) {
      expect(tile.textContent).toContain("Save the date");
      expect(tile.textContent).toContain("Jolanda");
      expect(tile.textContent).not.toContain("vi invitiamo");
    }
  });

  it("the card with Save the date, the message ready, and who each version is for", async () => {
    await open();
    expect(screen.getByTestId("live").textContent).toBe("Save the date|Una data da segnare: ci sposiamo!|Fiesole");
    expect(sentText()).toBe(DEFAULT_MESSAGE);
    expect(screen.getByRole("radio", { name: "Party" })).toBeTruthy();
    expect(screen.getByText("Matrimonio: 2 persone")).toBeTruthy();
    expect(screen.getByText(/L'app non sa a chi è arrivata/)).toBeTruthy();
    await press("Vedi i nomi");
    expect(within(screen.getByTestId("std-audience")).getByText(/Anna Prova/).textContent).toBe("Anna Prova · Famiglia Prova");
    fireEvent.click(screen.getByRole("radio", { name: "Party" }));
    expect(screen.getByText("Party: 1 persona")).toBeTruthy();
    expect(screen.getByTestId("live").textContent).toContain("Una sera da segnare");
  });

  it("only one version without party people, and no choice to make", async () => {
    await open({ people: { wedding: [person("Anna")], party: [] } });
    expect(screen.queryByRole("radio", { name: "Party" })).toBeNull();
    expect(screen.getByText("Save the date per: Matrimonio")).toBeTruthy();
  });

  it("no fixed date or no couple: the reason with where to go, and nothing can leave", async () => {
    await open({ data: data({ date: null, couple: [] }) });
    expect(screen.getByRole("link", { name: "Vai a Opzioni" }).getAttribute("href")).toBe("/altro/profili");
    expect(screen.getByRole("link", { name: "Vai a Data e location" }).getAttribute("href")).toBe("/scelte/date");
    for (const name of ["Prepara il video", "Manda solo il messaggio", "Copia messaggio"]) {
      expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect(screen.queryByTestId("std-message")).toBeNull();
  });

  it("without a town the card and the message leave the place out, and the sheet says why", async () => {
    await open({ data: data({ town: null }) });
    expect(screen.getByText(/Il comune non è indicato/)).toBeTruthy();
    expect(sentText()).toContain("2027. L'invito");
  });

  it("a placeholder that cannot be used blocks and is named", async () => {
    await open();
    fireEvent.change(messageField(), { target: { value: "Ciao {nomi}" } });
    expect(screen.getByRole("alert").textContent).toContain("{nomi}");
    expect((screen.getByRole("button", { name: "Manda solo il messaggio" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Per mandare, correggi il testo segnato qui sopra.")).toBeTruthy();
  });

  it("read-only: the card and what was sent, nothing to make or change", async () => {
    await open({ canWrite: false, data: data({ cards: [card()], step: null }) });
    expect(screen.getByTestId("live")).toBeTruthy();
    expect(screen.getByTestId("std-sent-row").textContent).toContain("Matrimonio · 3 marzo · da Jolanda");
    expect(screen.queryByRole("textbox")).toBeNull();
    for (const name of [/Prepara il video/, /Manda/, /^Annulla/]) {
      expect(within(screen.getByTestId("save-the-date")).queryByRole("button", { name })).toBeNull();
    }
  });

  it("starts again from the style and the texts of the last card of the version", async () => {
    await open({ data: data({ cards: [card()] }) });
    expect((screen.getByRole("radio", { name: "Fioritura" }) as HTMLButtonElement).getAttribute("aria-checked")).toBe("true");
    expect(messageField().value).toBe("Segnatevi il {data}! {sposi}");
    fireEvent.click(within(screen.getByTestId("std-sent")).getByRole("button", { name: "Com'era: Matrimonio, 3 marzo" }));
    expect(screen.getByTestId("std-sent-copy").textContent).toContain("Segnatevi il 12 giugno 2027! Jolanda e Tito");
  });
});

describe("texts kept on the phone (P3)", () => {
  it("closing without sending keeps them, per version; the default text clears them", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const out = await open();
    fireEvent.change(phraseField(), { target: { value: "Segnatevi il giorno" } });
    out.unmount();
    expect(localStorage.getItem("r2y-draft:u1:w1:save-the-date-wedding")).toContain("Segnatevi il giorno");
    expect(localStorage.getItem("r2y-draft:u1:w1:save-the-date-party")).toBeNull();
    await open();
    expect(phraseField().value).toBe("Segnatevi il giorno");
    fireEvent.click(screen.getAllByRole("button", { name: "Torna al testo predefinito" })[0]!);
    expect(phraseField().value).toBe("Una data da segnare: ci sposiamo!");
    expect(localStorage.getItem("r2y-draft:u1:w1:save-the-date-wedding")).toBeNull();
  });

  it("a send clears them", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    fireEvent.change(phraseField(), { target: { value: "Segnatevi il giorno" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    await press("Manda solo il messaggio");
    await settle();
    expect(localStorage.getItem("r2y-draft:u1:w1:save-the-date-wedding")).toBeNull();
    expect(phraseField().value).toBe("Segnatevi il giorno");
  });
});

describe("video and send", () => {
  it("the video starts on request, is named save-the-date.mp4 and leaves in the tap with the message", async () => {
    await open();
    expect(video.open).not.toHaveBeenCalled();
    await prepare();
    expect(video.open).toHaveBeenCalledTimes(1);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Manda in chat" }));
      // synchronously: the share uses the tap
      expect(shared).toHaveBeenCalledTimes(1);
    });
    const sent = shared.mock.calls[0]![0] as { files: File[]; text: string };
    expect(sent.files[0]!.name).toBe("save-the-date.mp4");
    expect(sent.text).toBe(DEFAULT_MESSAGE);
    await settle();
    expect(actions.mark).toHaveBeenCalledTimes(1);
    expect(actions.mark.mock.calls[0]![0].card).toMatchObject({
      channel: "video",
      event: "wedding",
      style: "ceralacca",
      date: "2027-06-12",
      town: "Fiesole",
      couple: ["Jolanda", "Tito"],
    });
    expect(screen.getByTestId("std-sent-row")).toBeTruthy();
  });

  it("changing style drops the video; changing the message does not", async () => {
    await open();
    await prepare();
    fireEvent.change(messageField(), { target: { value: "A presto {data}" } });
    expect(screen.getByRole("button", { name: "Manda in chat" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Fedi" }));
    expect(screen.getByRole("button", { name: "Prepara il video" })).toBeTruthy();
    expect(video.cancel).toHaveBeenCalled();
  });

  it("a date changed by the other partner while open makes the video again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    await prepare();
    actions.load.mockResolvedValue(data({ date: "2027-06-19" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(video.open).toHaveBeenCalledTimes(2);
    expect(video.open.mock.calls[1]![0].dayText).toContain("19 giugno");
    expect(sentText()).toContain("19 giugno");
  });

  it("share cancelled: no row", async () => {
    shared.mockRejectedValue(new DOMException("no", "AbortError"));
    await open();
    await press("Manda solo il messaggio");
    expect(actions.mark).not.toHaveBeenCalled();
    expect(screen.queryByTestId("std-sent-row")).toBeNull();
  });

  it("share in doubt writes the row; a late 'cancelled' takes it back", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let refuse!: (e: unknown) => void;
    shared.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    await open();
    await press("Manda solo il messaggio");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHARE_OPEN_MS + SHARE_BACK_MS);
    });
    expect(actions.mark).toHaveBeenCalledTimes(1);
    await act(async () => refuse(new DOMException("no", "AbortError")));
    await settle();
    expect(actions.unmark).toHaveBeenCalledWith({ id: actions.mark.mock.calls[0]![0].id });
    expect(screen.queryByTestId("std-sent-row")).toBeNull();
  });

  it("a mark that fails is said, and Riprova writes it with the same id", async () => {
    actions.mark.mockResolvedValueOnce({ ok: false, message: "Non segnato." });
    await open();
    await press("Manda solo il messaggio");
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("Non segnato.");
    await press("Riprova a segnare l'invio");
    expect(actions.mark).toHaveBeenCalledTimes(2);
    expect(actions.mark.mock.calls[1]![0]).toEqual(actions.mark.mock.calls[0]![0]);
    expect(screen.getAllByTestId("std-sent-row")).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("where files cannot be shared: download, then L'ho mandato", async () => {
    Object.assign(navigator, { canShare: () => false });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    await open();
    await prepare();
    await press("Scarica il video");
    expect(click).toHaveBeenCalledTimes(1);
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe("save-the-date.mp4");
    expect(actions.mark).not.toHaveBeenCalled();
    await press("L'ho mandato");
    expect(actions.mark.mock.calls[0]![0].card.channel).toBe("video");
    expect(screen.queryByRole("button", { name: "L'ho mandato" })).toBeNull();
    click.mockRestore();
  });

  it("copying the text is not a send", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    await open();
    await press("Copia messaggio");
    expect(screen.getByText(/Copiare il testo non segna l'invio/)).toBeTruthy();
    expect(actions.mark).not.toHaveBeenCalled();
  });

  it("Annulla removes the last send of the row", async () => {
    await open({
      data: data({ cards: [card({ id: "00000000-0000-4000-8000-000000000002", sentAt: "2027-03-05T10:00:00+00:00" }), card()] }),
    });
    expect(screen.getByTestId("std-sent-row").textContent).toContain("dal 3 al 5 marzo");
    await press(/^Annulla l'invio/);
    expect(actions.unmark).toHaveBeenCalledWith({ id: "00000000-0000-4000-8000-000000000002" });
    expect(screen.getByTestId("std-sent-row").textContent).toContain("Matrimonio · 3 marzo");
  });
});

describe("taking a send back (REV-1, REV-2)", () => {
  const typed = async () => {
    fireEvent.change(phraseField(), { target: { value: "Segnatevi il giorno" } });
    fireEvent.change(messageField(), { target: { value: "A presto, {data}" } });
    await press("Manda solo il messaggio");
    await settle();
    expect(screen.getByText(/Segnato come mandato/)).toBeTruthy();
  };
  const back = () => {
    expect(screen.queryByText(/Segnato come mandato/)).toBeNull();
    expect(phraseField().value).toBe("Segnatevi il giorno");
    expect(messageField().value).toBe("A presto, {data}");
  };

  it("Annulla: the line goes, the texts stay, also after closing; only the default button resets them", async () => {
    const out = await open();
    await typed();
    await press(/^Annulla l'invio/);
    back();
    out.unmount();
    await open();
    expect(phraseField().value).toBe("Segnatevi il giorno");
    fireEvent.click(screen.getAllByRole("button", { name: "Torna al testo predefinito" })[0]!);
    expect(phraseField().value).toBe("Una data da segnare: ci sposiamo!");
  });

  it("a late 'cancelled' of a share in doubt: the same", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let refuse!: (e: unknown) => void;
    shared.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    await open();
    fireEvent.change(phraseField(), { target: { value: "Segnatevi il giorno" } });
    fireEvent.change(messageField(), { target: { value: "A presto, {data}" } });
    await press("Manda solo il messaggio");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHARE_OPEN_MS + SHARE_BACK_MS);
    });
    expect(screen.getByText(/Segnato come mandato/)).toBeTruthy();
    await act(async () => refuse(new DOMException("no", "AbortError")));
    await settle();
    back();
  });
});

describe("a send that could not be recorded (REV-3)", () => {
  it("stays said after leaving the tab and after a reload, and Riprova uses the same id", async () => {
    actions.mark.mockResolvedValueOnce({ ok: false, message: "Non segnato." });
    const out = await open();
    await press("Manda solo il messaggio");
    await settle();
    out.unmount(); // the tab goes away; the phone keeps the send
    render(<Block data={data()} people={PEOPLE} canWrite />);
    expect(screen.getByRole("alert").textContent).toContain("Non segnato.");
    await press("Prepara il save the date");
    await screen.findByTestId("save-the-date");
    await press("Riprova a segnare l'invio");
    expect(actions.mark.mock.calls[1]![0]).toEqual(actions.mark.mock.calls[0]![0]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(Object.keys(localStorage).filter((k) => k.includes("unsaved"))).toEqual([]);
  });

  it("a page gone while writing: said when it comes back, unless the row is there", async () => {
    actions.mark.mockReturnValue(new Promise(() => {}));
    const out = await open();
    await press("Manda solo il messaggio");
    const { id } = actions.mark.mock.calls[0]![0] as { id: string };
    const stored = localStorage.getItem("r2y-draft:u1:w1:save-the-date-unsaved")!;
    expect(stored).toContain(id);
    expect(stored).not.toContain("Anna");
    out.unmount();
    render(<Block data={data({ cards: [card({ id })] })} people={PEOPLE} canWrite />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("removals and stored sends (REV-7, REV-8)", () => {
  it("default texts are not pinned by Annulla: a town chosen afterwards is in the message", async () => {
    const out = await open({ data: data({ town: null }) });
    await press("Manda solo il messaggio");
    await settle();
    await press(/^Annulla l'invio/);
    expect(localStorage.getItem("r2y-draft:u1:w1:save-the-date-wedding")).toBeNull();
    out.unmount();
    await open();
    expect(sentText()).toBe(DEFAULT_MESSAGE);
  });

  it("an entry whose row is there leaves the phone, so Annulla does not bring it back", async () => {
    const row = card();
    localStorage.setItem("r2y-draft:u1:w1:save-the-date-unsaved", JSON.stringify([{ id: row.id, card: row, message: "Non segnato." }]));
    await open({ data: data({ cards: [row] }) });
    expect(localStorage.getItem("r2y-draft:u1:w1:save-the-date-unsaved")).toBeNull();
    await press(/^Annulla l'invio/);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a card refused for good can be let go; one that can still be written cannot", async () => {
    actions.mark.mockResolvedValueOnce({ ok: false, message: "Riprovabile." });
    await open();
    await press("Manda solo il messaggio");
    await settle();
    expect(screen.queryByRole("button", { name: "Lascia perdere" })).toBeNull();
    actions.mark.mockResolvedValueOnce({ ok: false, message: "Rifiutata.", final: true });
    await press("Riprova a segnare l'invio");
    await press("Lascia perdere");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(localStorage.getItem("r2y-draft:u1:w1:save-the-date-unsaved")).toBeNull();
  });
});

describe("a computer without sharing: WhatsApp (REV-4)", () => {
  beforeEach(() => {
    Object.assign(navigator, { share: undefined, canShare: undefined });
  });
  const link = () => screen.getByRole("link", { name: "Manda solo il messaggio" }) as HTMLAnchorElement;

  it("the link carries the message, one click records one message, and says that only WhatsApp was opened", async () => {
    let answer!: (value: unknown) => void;
    actions.mark.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await open();
    expect(new URL(link().href).searchParams.get("text")).toBe(DEFAULT_MESSAGE);
    const tapped = link();
    fireEvent.click(tapped);
    // still on the page while the browser follows it, with the write open
    expect(tapped.isConnected).toBe(true);
    await act(async () => answer({ ok: true, sentAt: "2027-03-05T10:00:00+00:00", sentBy: "u1" }));
    expect(actions.mark).toHaveBeenCalledTimes(1);
    expect(actions.mark.mock.calls[0]![0].card.channel).toBe("message");
    expect(screen.getByTestId("std-sent-row")).toBeTruthy();
    expect(screen.getByText(/Ho aperto WhatsApp.*Se non l'hai mandato, tocca Annulla/)).toBeTruthy();
  });

  it("is not a link when the text is wrong", async () => {
    await open();
    fireEvent.change(messageField(), { target: { value: "Ciao {nomi}" } });
    expect(screen.queryByRole("link", { name: "Manda solo il messaggio" })).toBeNull();
    expect((screen.getByRole("button", { name: "Manda solo il messaggio" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("what is not true any more (AC10)", () => {
  it("summary and sheet say what the last card said, the message starts with the warning until sent again", async () => {
    const old = card({ message: "Ci sposiamo! La data da segnare: {data}, {luogo}. L'invito con tutti i dettagli arriva più avanti. {sposi}" });
    await open({ data: data({ date: "2027-06-19", cards: [old] }) });
    const line = "Il save the date che avete mandato diceva 12 giugno 2027. Mandatene uno nuovo.";
    expect(screen.getByTestId("std-entry-changed").textContent).toBe(line);
    expect(screen.getByTestId("std-changed").textContent).toBe(line);
    expect(sentText().startsWith("Attenzione, è cambiato qualcosa: Ci sposiamo!")).toBe(true);
    await press("Manda solo il messaggio");
    await settle();
    expect(screen.queryByTestId("std-changed")).toBeNull();
    expect(screen.queryByTestId("std-entry-changed")).toBeNull();
    // the next chat gets the warning too
    expect(sentText().startsWith("Attenzione")).toBe(true);
  });
});

describe("Manda una prova (FEAT-2026-033)", () => {
  const sheet = () => screen.getByTestId("std-test");
  const tile = (name: RegExp) =>
    act(async () => {
      fireEvent.click(within(sheet()).getByRole("radio", { name }));
    });
  const tap = (name: string) =>
    act(async () => {
      fireEvent.click(within(sheet()).getByRole("button", { name }));
    });

  it("shares the card and the message on screen, and records nothing (AC2, AC3)", async () => {
    await open();
    fireEvent.change(messageField(), { target: { value: "Segnatevi {data}" } });
    await press("Manda una prova");
    expect(within(sheet()).getByRole("button", { name: "Condividi la prova" })).toHaveProperty("disabled", true);
    await ready();
    await tap("Condividi la prova");
    const [given] = shared.mock.calls[0] as [{ files: File[]; text: string }];
    expect(given.text).toBe("Segnatevi 12 giugno 2027");
    expect(given.files[0]!.name).toBe("save-the-date.mp4");
    expect(within(sheet()).getByRole("status").textContent).toContain("Non l'ho segnata tra i save the date mandati.");
    expect(actions.mark).not.toHaveBeenCalled();
    await tap("Chiudi");
    expect(screen.queryByTestId("std-sent-row")).toBeNull();
    // the text being written is still there
    expect(messageField().value).toBe("Segnatevi {data}");
  });

  it("the video of the test is the one sent afterwards: made once (AC4)", async () => {
    await open();
    await press("Manda una prova");
    await ready();
    await tap("Chiudi");
    expect(screen.queryByTestId("std-test")).toBeNull();
    expect(video.open).toHaveBeenCalledTimes(1);
    await press("Manda in chat");
    expect(actions.mark).toHaveBeenCalledTimes(1);
    expect(video.open).toHaveBeenCalledTimes(1);
  });

  it("where the video cannot be made, WhatsApp and Copia are left (AC4)", async () => {
    document.execCommand = vi.fn(() => true);
    await open();
    await press("Manda una prova");
    await act(async () => {
      video.state = { phase: "failed", reason: "unsupported" };
      for (const l of [...video.listeners]) l();
    });
    expect(within(sheet()).getByText(/non riesce a creare il video/)).toBeTruthy();
    await tile(/WhatsApp/);
    const link = within(sheet()).getByRole("link", { name: "Apri WhatsApp" });
    expect(new URL(link.getAttribute("href")!).searchParams.get("text")).toBe(DEFAULT_MESSAGE);
    fireEvent.click(link);
    expect(within(sheet()).getByRole("status").textContent).toContain("Ho aperto WhatsApp");
    await tile(/Copia/);
    expect(within(sheet()).getByRole("status").textContent).toBe("");
    await tap("Copia messaggio");
    expect(within(sheet()).getByRole("status").textContent).toContain("Copiato.");
    expect(actions.mark).not.toHaveBeenCalled();
    Reflect.deleteProperty(document, "execCommand");
  });

  it("a share that did not open says so; a cancelled one says nothing", async () => {
    await open();
    await press("Manda una prova");
    await ready();
    shared.mockRejectedValueOnce(new DOMException("x", "AbortError"));
    await tap("Condividi la prova");
    expect(within(sheet()).queryByRole("alert")).toBeNull();
    shared.mockRejectedValueOnce(new Error("x"));
    await tap("Condividi la prova");
    expect(within(sheet()).getByRole("alert").textContent).toContain("La prova non è partita");
    expect(actions.mark).not.toHaveBeenCalled();
  });

  it("a card that cannot be sent any more closes the test, says so, and it does not open again by itself", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      await open();
      await press("Manda una prova");
      expect(screen.getByTestId("std-test")).toBeTruthy();
      actions.load.mockResolvedValue(data({ date: null }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(screen.queryByTestId("std-test")).toBeNull();
      await act(() => new Promise((done) => setTimeout(done, 20)));
      expect(document.activeElement?.textContent).toMatch(/^Ho chiuso la prova/);
      actions.load.mockResolvedValue(data());
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(screen.getByRole("button", { name: "Manda una prova" })).toHaveProperty("disabled", false);
      expect(screen.queryByTestId("std-test")).toBeNull();
      expect(screen.queryByText(/^Ho chiuso la prova/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("not without a date, not with a text to fix, not for who can only read (AC1)", async () => {
    await open({ data: data({ date: null }) });
    expect(screen.getByRole("button", { name: "Manda una prova" })).toHaveProperty("disabled", true);
    cleanup();
    await open();
    fireEvent.change(messageField(), { target: { value: "Ciao {nomi}" } });
    expect(screen.getByRole("button", { name: "Manda una prova" })).toHaveProperty("disabled", true);
    cleanup();
    await open({ canWrite: false });
    expect(screen.queryByRole("button", { name: "Manda una prova" })).toBeNull();
  });
});

describe("the step (AC11)", () => {
  it("is proposed only with a send, marked with a tap, and can be taken back", async () => {
    await open({ data: data({ cards: [card()] }) });
    await press("Segna la tappa come fatta");
    expect(step.set).toHaveBeenCalledWith({ id: "t1", expectedVersion: 3, done: true });
    expect(screen.getByText("Tappa segnata come fatta.")).toBeTruthy();
    await press("Annulla");
    expect(step.set).toHaveBeenLastCalledWith({ id: "t1", expectedVersion: 4, done: false, undo: true });
  });

  it("not there with nothing sent, or with the step done or removed", async () => {
    await open();
    expect(screen.queryByRole("button", { name: "Segna la tappa come fatta" })).toBeNull();
    cleanup();
    await open({ data: data({ cards: [card()], step: null }) });
    expect(screen.queryByRole("button", { name: "Segna la tappa come fatta" })).toBeNull();
  });

  it("a failed save says so and the send stays; a changed step is read again", async () => {
    step.set.mockResolvedValueOnce({ ok: false, code: "unknown", message: "x" });
    await open({ data: data({ cards: [card()] }) });
    await press("Segna la tappa come fatta");
    expect(screen.getByRole("alert").textContent).toContain("L'invio resta segnato");
    expect(screen.getByTestId("std-sent-row")).toBeTruthy();
    step.set.mockResolvedValueOnce({ ok: false, code: "unknown", message: "x", conflict: {} });
    const reads = actions.load.mock.calls.length;
    await press("Segna la tappa come fatta");
    await waitFor(() => expect(actions.load.mock.calls.length).toBeGreaterThan(reads));
    expect(screen.getByText(/cambiata nel frattempo/)).toBeTruthy();
  });
});

describe("loading", () => {
  it("a failed first read: the error, and Riprova", async () => {
    actions.load.mockResolvedValue(null);
    render(<Block data="error" people={PEOPLE} canWrite openOnMount />);
    await screen.findByText(/Non sono riuscito a caricare il save the date/);
    actions.load.mockResolvedValue(data());
    await press("Riprova");
    expect(screen.getByTestId("live")).toBeTruthy();
  });

  it("closed: the quiet entry point, Facoltativo, and nothing else", async () => {
    render(<Block data={data()} people={PEOPLE} canWrite />);
    expect(screen.getByTestId("std-entry").textContent).toContain("Facoltativo");
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.queryByTestId("save-the-date")).toBeNull();
  });
});
