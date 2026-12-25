// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useContext } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
vi.mock("next/font/google", () => {
  const font = () => ({ style: { fontFamily: "serif" }, variable: "font" });
  return { Cormorant_Garamond: font, Italiana: font };
});
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const actions = vi.hoisted(() => ({
  prepareInviteAction: vi.fn(),
  markSentAction: vi.fn(),
  unmarkSentAction: vi.fn(),
  openInviteAction: vi.fn(),
  lastSentAction: vi.fn(),
}));
vi.mock("../send-actions", () => actions);
const rsvp = vi.hoisted(() => ({ markSharedAction: vi.fn(), unmarkSharedAction: vi.fn() }));
vi.mock("@/features/rsvp/actions", () => rsvp);
vi.mock("./InvitePreview", () => ({
  InvitePreview: ({ heading }: { heading: string }) => <h3 data-testid="live">{heading}</h3>,
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import { MARK_UNSURE, MARK_WAIT_MS } from "@/features/rsvp/invite-send";
import type { VideoRunner, VideoState } from "../files/runner";
import { SHARE_BACK_MS, SHARE_OPEN_MS } from "../files/share";
import { SendInviteSheet, type SendInviteSheetProps } from "./SendInviteSheet";
import type { DrawnPart, PreparedInvite } from "./send-invite";
import { VideoBusy } from "./video-busy";

const LINK = "00000000-0000-4000-8000-000000000001";
const SENT = "00000000-0000-4000-8000-0000000000a1";
const OLDER = "00000000-0000-4000-8000-0000000000a0";
const URL_ = "https://example.test/rsvp/finto";
const AT = "2027-06-14T10:00:00.123456+00:00";
const ok = <T,>(data: T) => ({ ok: true as const, data });
const no = (code: string) => ({ ok: false as const, code, message: "x" });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
const guest = (n: number, first_name: string) => ({
  id: `00000000-0000-4000-8000-00000000001${n}`,
  first_name,
});
const wedding: DrawnPart = {
  event: "wedding",
  style: "ceralacca",
  palette: 1,
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  time: "16:30",
  place: "Villa Aurora, Siena",
  phrase: null,
  people: [guest(1, "Anna"), guest(2, "Luca")],
  hash: "h1",
};
const party: DrawnPart = {
  ...wedding,
  event: "party",
  style: "nero-oro",
  people: [guest(3, "Nina")],
};
const prepared = (extra: Partial<PreparedInvite> = {}): PreparedInvite => ({
  drawn: { wedding, party: null },
  chat: { wedding: null, party: null },
  url: URL_,
  opens: false,
  oldLink: false,
  last: null,
  ...extra,
});
const TEXT = `Ciao Anna e Luca, questo è il nostro invito! Per aprirlo e rispondere:\n${URL_}`;
/** The default phrase goes back written out: it is what was drawn. */
const drawnBack = {
  wedding: { ...wedding, phrase: "Con gioia {vi} invitiamo al nostro matrimonio" },
  party: null,
};

const file = new File(["x"], "invito.mp4", { type: "video/mp4" });
let state: VideoState;
let listeners: Set<() => void>;
const runner = {
  state: () => state,
  working: () => false,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  open: vi.fn(),
  ahead: vi.fn(),
  cancel: vi.fn(),
  dispose: vi.fn(),
} satisfies VideoRunner;
const video = (next: VideoState) =>
  act(async () => {
    state = next;
    for (const l of [...listeners]) l();
  });

const order: string[] = [];
let share: ReturnType<typeof deferred<void>>;
function browser(can: { files?: boolean; share?: boolean }) {
  const nav_ = navigator as unknown as Record<string, unknown>;
  delete nav_["share"];
  delete nav_["canShare"];
  if (can.share === false) return;
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: vi.fn(() => {
      order.push("share");
      return share.promise;
    }),
  });
  Object.defineProperty(navigator, "canShare", {
    configurable: true,
    value: (data: ShareData) => (data.files ? can.files !== false : true),
  });
}

const makeRunner = () => runner;
const props = (extra: Partial<SendInviteSheetProps> = {}): SendInviteSheetProps => ({
  linkId: LINK,
  firstNames: ["Anna", "Luca"],
  canWrite: true,
  now: new Date("2027-06-01T10:00:00Z"),
  onOpenChange: vi.fn(),
  createRunner: makeRunner,
  ...extra,
});
const sheet = async (extra: Partial<SendInviteSheetProps> = {}) => {
  const view = render(<SendInviteSheet {...props(extra)} />);
  await screen.findByRole("button", { name: "Copia messaggio" });
  return view;
};
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const tap = (name: string) => userEvent.click(button(name));
const readySheet = async (extra: Partial<SendInviteSheetProps> = {}) => {
  const view = await sheet(extra);
  await video({ phase: "ready", file });
  return view;
};

beforeEach(() => {
  vi.resetAllMocks();
  // `readAgain` asks the app before reading again
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 200 })),
  );
  order.length = 0;
  state = { phase: "idle" };
  listeners = new Set();
  share = deferred<void>();
  runner.open.mockImplementation(() => {
    if (state.phase === "preparing" || state.phase === "ready") return;
    state = { phase: "preparing", percent: 0 };
    for (const l of [...listeners]) l();
  });
  runner.cancel.mockImplementation(() => {
    state = { phase: "idle" };
    for (const l of [...listeners]) l();
  });
  actions.prepareInviteAction.mockResolvedValue(ok(prepared()));
  actions.markSentAction.mockImplementation(async () => {
    order.push("mark");
    return ok({ sentId: SENT, sentAt: AT });
  });
  actions.unmarkSentAction.mockResolvedValue(ok({ restored: true, opens: false }));
  actions.lastSentAction.mockResolvedValue(ok({ last: null, opens: false }));
  actions.openInviteAction.mockImplementation(async () => {
    order.push("open");
    return ok({ mark: AT });
  });
  browser({});
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: vi.fn(() => {
      order.push("copy");
      return true;
    }),
  });
  URL.createObjectURL = vi.fn(() => {
    order.push("download");
    return "blob:finto";
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  // one share at a time in the whole page: none is left open for the next test
  share.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
});

describe("the video", () => {
  it("the archive under it knows when the video is being made: one drawing at a time (REV3-9)", async () => {
    const Archive = () => <p data-testid="busy">{String(useContext(VideoBusy))}</p>;
    await sheet({ archive: <Archive /> });
    await video({ phase: "preparing", percent: 40 });
    expect(screen.getByTestId("busy").textContent).toBe("true");
    await video({ phase: "ready", file });
    expect(screen.getByTestId("busy").textContent).toBe("false");
  });

  it("is made from what was read, with percent, Annulla and one still drawing; then the live one comes back", async () => {
    await sheet();
    await waitFor(() => expect(runner.open).toHaveBeenCalled());
    expect(runner.open.mock.calls[0]![0]).toMatchObject({
      namesText: "Anna e Luca",
      coupleText: "Jolanda e Tito",
      timeText: "ore 16.30",
    });
    await video({ phase: "preparing", percent: 40 });
    expect(screen.getByText("Preparo il video… 40%")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("40");
    expect(screen.getByText("Tieni aperta questa pagina.")).toBeTruthy();
    expect(screen.getByText("Preparo il video: 25%").getAttribute("role")).toBe("status");
    expect(button("Manda l'invito").disabled).toBe(true);
    expect(screen.getByTestId("invite-preview-still")).toBeTruthy();
    expect(screen.queryByTestId("live")).toBeNull();
    await video({ phase: "ready", file });
    expect(screen.getByText("Video pronto").getAttribute("role")).toBe("status");
    expect(button("Manda l'invito").disabled).toBe(false);
    expect((await screen.findByTestId("live")).textContent).toBe("Anteprima per Anna e Luca");
    expect(screen.queryByTestId("invite-preview-still")).toBeNull();
  });

  it("past 60 s offers the message alone and goes on", async () => {
    await sheet();
    runner.cancel.mockClear();
    await video({ phase: "preparing", percent: 50, slow: true });
    expect(
      screen.getByText("Ci sta mettendo troppo. Puoi mandare solo il messaggio."),
    ).toBeTruthy();
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(runner.cancel).not.toHaveBeenCalled();
    expect(button("Manda solo il messaggio").dataset["variant"]).not.toBe("outline");
    await video({ phase: "ready", file });
    expect(button("Manda l'invito").disabled).toBe(false);
  });

  it("Annulla stops it, and it can be made again", async () => {
    await sheet();
    await tap("Annulla");
    expect(runner.cancel).toHaveBeenCalled();
    expect(screen.getByText("Video annullato.")).toBeTruthy();
    expect(button("Manda l'invito").disabled).toBe(true);
    await tap("Prepara il video");
    expect(screen.getByRole("progressbar")).toBeTruthy();
  });

  it("a browser without video says so, with nothing to retry; a failure can be retried", async () => {
    await sheet();
    // a failure before the start would be covered by the start itself
    await waitFor(() => expect(runner.open).toHaveBeenCalled());
    await video({ phase: "failed", reason: "unsupported" });
    expect(screen.getByRole("alert").textContent).toBe(
      "Questo browser non riesce a creare il video. Il messaggio con il link apre comunque l'invito animato.",
    );
    expect(screen.queryByRole("button", { name: "Riprova" })).toBeNull();
    expect(button("Manda solo il messaggio").disabled).toBe(false);
    await video({ phase: "failed", reason: "error" });
    await tap("Riprova");
    expect(runner.open).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("progressbar")).toBeTruthy();
  });

  it("without a date there is none, with the reason and the way out", async () => {
    actions.prepareInviteAction.mockResolvedValue(
      ok(prepared({ drawn: { wedding: { ...wedding, date: null }, party: null } })),
    );
    await sheet();
    expect(
      screen.getByText(
        "Senza data non posso fare il video. Scegli la data, oppure manda solo il messaggio.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vai a Data e location" }).getAttribute("href")).toBe(
      "/scelte/date",
    );
    expect(runner.open).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Manda l'invito" })).toBeNull();
    expect(button("Manda solo il messaggio").disabled).toBe(false);
  });

  it("a phrase that needs a missing value: no video, the default is what is drawn and archived", async () => {
    actions.prepareInviteAction.mockResolvedValue(
      ok(
        prepared({
          drawn: {
            wedding: { ...wedding, place: null, phrase: "Ci sposiamo a {luogo}" },
            party: null,
          },
        }),
      ),
    );
    await sheet();
    expect(screen.getByText(/La frase dell'invito usa il luogo/)).toBeTruthy();
    expect(runner.open).not.toHaveBeenCalled();
    await tap("Manda solo il messaggio");
    expect(actions.markSentAction.mock.calls[0]![0].drawn.wedding.phrase).toBe(
      drawnBack.wedding.phrase,
    );
  });
});

describe("sending", () => {
  it("one tap: copy, mark, share in this order, with nothing awaited; then Condiviso with its Annulla", async () => {
    const mark = deferred<unknown>();
    actions.markSentAction.mockImplementation(() => {
      order.push("mark");
      return mark.promise;
    });
    await readySheet();
    expect(screen.getByText(/lo copio quando tocchi Manda l'invito/)).toBeTruthy();
    await tap("Manda l'invito");
    expect(order).toEqual(["copy", "mark", "share"]); // the mark has not answered yet
    expect(navigator.share).toHaveBeenCalledWith({ files: [file], text: TEXT });
    expect(actions.markSentAction).toHaveBeenCalledWith({
      linkId: LINK,
      channel: "video",
      drawn: drawnBack,
      message: "Ciao {nomi}, questo è il nostro invito! Per aprirlo e rispondere:\n{link}",
    });
    expect(screen.getByRole("button", { name: "Un attimo…" })).toBeTruthy();
    expect(screen.getByText(/incollalo: è già copiato/)).toBeTruthy();
    await act(async () => {
      share.resolve();
      mark.resolve(ok({ sentId: SENT, sentAt: AT }));
    });
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
    expect(actions.unmarkSentAction).not.toHaveBeenCalled();
    await tap("Annulla l'invio");
    expect(actions.unmarkSentAction).toHaveBeenCalledWith({ sentId: SENT });
    await waitFor(() => expect(screen.queryByText(/Condiviso il/)).toBeNull());
  });

  it("a double tap sends once", async () => {
    await readySheet();
    await userEvent.dblClick(button("Manda l'invito"));
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
    expect(navigator.share).toHaveBeenCalledTimes(1);
  });

  it("cancelled before the mark answers: waits, takes back that copy, says nothing", async () => {
    const mark = deferred<unknown>();
    actions.markSentAction.mockImplementation(() => mark.promise);
    await readySheet();
    await tap("Manda l'invito");
    await act(async () => share.reject(new DOMException("no", "AbortError")));
    expect(actions.unmarkSentAction).not.toHaveBeenCalled();
    await act(async () => mark.resolve(ok({ sentId: SENT, sentAt: AT })));
    expect(actions.unmarkSentAction).toHaveBeenCalledWith({ sentId: SENT });
    expect(screen.queryByText(/Condiviso il/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(button("Manda l'invito").disabled).toBe(false);
  });

  it("cancelled and not taken back: it says so, and the send shows with its Annulla", async () => {
    actions.unmarkSentAction.mockResolvedValue(no("unknown"));
    await readySheet();
    await tap("Manda l'invito");
    await act(async () => share.reject(new DOMException("no", "AbortError")));
    expect((await screen.findByRole("alert")).textContent).toMatch(/potrebbe già aprire l'invito/);
    expect(button("Annulla l'invio")).toBeTruthy();
  });

  it("a share that fails: the alert, Scarica il video, and the mark is taken back", async () => {
    await readySheet();
    await tap("Manda l'invito");
    await act(async () => share.reject(new DOMException("no", "NotAllowedError")));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Non è partito. Riprova o scarica il video.",
    );
    expect(actions.unmarkSentAction).toHaveBeenCalledWith({ sentId: SENT });
    await tap("Scarica il video");
    expect(actions.openInviteAction).toHaveBeenCalledWith({ linkId: LINK });
  });

  it("Manda solo il messaggio: the text by hand leaves and is archived with {link}, never the address", async () => {
    await sheet({ deadline: "2027-06-10" });
    const box = screen.getByLabelText("Messaggio");
    await userEvent.clear(box);
    await userEvent.type(box, "Ciao a voi");
    await tap("Manda solo il messaggio");
    expect(order).toEqual(["copy", "mark", "share"]);
    expect(navigator.share).toHaveBeenCalledWith({
      text: `Ciao a voi\n${URL_}\nRisposte entro il 10 giugno.`,
    });
    expect(actions.markSentAction).toHaveBeenCalledWith({
      linkId: LINK,
      channel: "message",
      drawn: drawnBack,
      messageText: "Ciao a voi\n{link}\nRisposte entro il 10 giugno.",
    });
  });

  it("a guest's address in the text: nothing can leave until it is taken away", async () => {
    await readySheet();
    await userEvent.type(screen.getByLabelText("Messaggio"), " https://x.test/rsvp/abcdefghij");
    expect(screen.getByRole("alert").textContent).toMatch(/C'è già un link|c'è già un link/);
    expect(button("Manda l'invito").disabled).toBe(true);
    expect(button("Manda solo il messaggio").disabled).toBe(true);
  });

  it("REV3-15: what the database would refuse is stopped before, in the text and in the phrase", async () => {
    await readySheet();
    await userEvent.type(screen.getByLabelText("Messaggio"), " x.test%2Frsvp%2Fabcdefghij");
    expect(screen.getByRole("alert").textContent).toMatch(/c'è già un link/);
    expect(button("Manda solo il messaggio").disabled).toBe(true);
    cleanup();
    actions.prepareInviteAction.mockResolvedValue(
      ok(
        prepared({
          drawn: { wedding: { ...wedding, phrase: "Vieni: x.test/rsvp/abcdefghij" }, party: null },
        }),
      ),
    );
    await readySheet();
    expect(screen.getByRole("alert").textContent).toMatch(/^Nella frase dell'invito c'è un link/);
    expect(button("Manda l'invito").disabled).toBe(true);
    expect(button("Manda solo il messaggio").disabled).toBe(true);
  });

  it("without any share the message goes to WhatsApp and counts at the tap", async () => {
    browser({ share: false });
    await sheet();
    const link = screen.getByRole("link", { name: "Manda solo il messaggio" }) as HTMLAnchorElement;
    expect(decodeURIComponent(link.href)).toContain(TEXT);
    await userEvent.click(link);
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
  });

  it("a mixed group: the wedding's video, both cards archived, the party's names as a placeholder", async () => {
    actions.prepareInviteAction.mockResolvedValue(ok(prepared({ drawn: { wedding, party } })));
    await readySheet();
    expect(runner.open.mock.calls[0]![0]).toMatchObject({ event: "wedding" });
    expect(screen.getByRole("group", { name: "Quale invito vedere" })).toBeTruthy();
    await tap("Manda l'invito");
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
    const sent = actions.markSentAction.mock.calls[0]![0];
    expect(sent.drawn.party.people).toEqual(party.people);
    expect(sent.message).toMatch(/C'è anche un invito al party per \{nomi_party\}\.\n\{link\}$/);
  });
});

describe("Copia messaggio (AC19: it carries the link)", () => {
  const clipboard = (value: unknown) =>
    Object.defineProperty(navigator, "clipboard", { configurable: true, value });

  it("with the video still in the making it is a message sent; again, it only copies; undone, it counts again", async () => {
    await sheet();
    expect(screen.getByText(/Anche Copia messaggio conta come invio/)).toBeTruthy();
    await tap("Copia messaggio");
    expect(order).toEqual(["copy", "mark"]);
    expect(actions.markSentAction).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "message", message: expect.stringMatching(/\{link\}$/) }),
    );
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
    expect(screen.getByText("Copiato.")).toBeTruthy();
    expect(screen.queryByText(/conta come invio/)).toBeNull();
    expect(screen.getByRole("progressbar")).toBeTruthy(); // the video goes on
    await tap("Copia messaggio");
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
    await tap("Annulla l'invio");
    await waitFor(() => expect(screen.queryByText(/Condiviso il/)).toBeNull());
    await tap("Copia messaggio");
    expect(actions.markSentAction).toHaveBeenCalledTimes(2);
  });

  it("QA5-2: right after Annulla it waits, so no message with the link leaves without its mark", async () => {
    const left = deferred<unknown>();
    actions.lastSentAction.mockReturnValue(left.promise);
    await sheet();
    await tap("Copia messaggio");
    await tap("Annulla l'invio");
    await waitFor(() => expect(screen.queryByText(/Condiviso il/)).toBeNull());
    expect(screen.queryByText("Copiato.")).toBeNull(); // about the send just taken back
    order.length = 0;
    expect(button("Copia messaggio").getAttribute("aria-disabled")).toBe("true");
    await tap("Copia messaggio");
    expect(order).toEqual([]);
    expect(screen.queryByText("Copiato.")).toBeNull();
    await act(async () => left.resolve(ok({ last: null, opens: false })));
    await tap("Copia messaggio");
    expect(order).toEqual(["copy", "mark"]);
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
  });

  it("without a video the button that waits says so (QA5-2)", async () => {
    actions.prepareInviteAction.mockResolvedValue(
      ok(prepared({ drawn: { wedding: { ...wedding, date: null }, party: null } })),
    );
    actions.markSentAction.mockReturnValue(new Promise(() => {}));
    await sheet();
    await tap("Copia messaggio");
    expect(button("Un attimo…").disabled).toBe(true);
  });

  it("while the share is open it waits, since it may still be cancelled; after it only the caption, nothing written", async () => {
    await readySheet();
    await tap("Manda l'invito");
    order.length = 0;
    await tap("Copia messaggio");
    expect(order).toEqual([]);
    await act(async () => share.resolve());
    await screen.findByText("Condiviso il 14 giugno");
    await tap("Copia messaggio");
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
  });

  it("after Scarica il video only copies: L'ho mandato will count it", async () => {
    browser({ files: false });
    await readySheet();
    await tap("Scarica il video");
    await tap("Copia messaggio");
    expect(actions.markSentAction).not.toHaveBeenCalled();
  });

  it("a send of another time does not make it a plain copy", async () => {
    actions.prepareInviteAction.mockResolvedValue(
      ok(prepared({ opens: true, last: { id: OLDER, sentAt: AT, mine: true, current: true } })),
    );
    await sheet();
    await tap("Copia messaggio");
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
  });

  it("refused: the mark that left in the tap is taken back, and the text is there to be selected", async () => {
    vi.mocked(document.execCommand).mockReturnValue(false);
    clipboard({ writeText: vi.fn().mockRejectedValue(new Error("no")) });
    await sheet();
    await tap("Copia messaggio");
    expect(
      ((await screen.findByLabelText("Messaggio da copiare")) as HTMLTextAreaElement).value,
    ).toBe(TEXT);
    await waitFor(() => expect(actions.unmarkSentAction).toHaveBeenCalledWith({ sentId: SENT }));
    expect(screen.queryByText(/Condiviso il/)).toBeNull();
  });

  it("without any clipboard nothing is even asked", async () => {
    vi.mocked(document.execCommand).mockReturnValue(false);
    clipboard(undefined);
    await sheet();
    await tap("Copia messaggio");
    expect(screen.getByLabelText("Messaggio da copiare")).toBeTruthy();
    expect(screen.getByText(/Copiato così non conta come invio/)).toBeTruthy(); // REV3-11
    expect(actions.markSentAction).not.toHaveBeenCalled();
  });
});

describe("a share that never answers", () => {
  const mineLast = { id: SENT, sentAt: AT, mine: true, current: true };
  let hidden = false;
  const view = (visible: boolean) => {
    hidden = !visible;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  const unsure = async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await readySheet();
    await user.click(button("Manda l'invito"));
    await act(async () => {
      view(false);
      view(true);
      await vi.advanceTimersByTimeAsync(SHARE_BACK_MS);
    });
    // in doubt the mark stays, and the sheet works again
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
    expect(button("Manda l'invito").disabled).toBe(false);
    expect(actions.unmarkSentAction).not.toHaveBeenCalled();
    actions.lastSentAction.mockResolvedValueOnce(ok({ last: mineLast, opens: true }));
    return user;
  };
  const cancel = () => act(async () => share.reject(new DOMException("no", "AbortError")));

  it("cancelled late, with nothing done since: taken back", async () => {
    await unsure();
    await cancel();
    expect(actions.unmarkSentAction).toHaveBeenCalledExactlyOnceWith({ sentId: SENT });
    await waitFor(() => expect(screen.queryByText(/Condiviso il/)).toBeNull());
  });

  it("with the page never hidden: let go after a while, the mark stays and every button works again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await readySheet();
    await user.click(button("Manda l'invito"));
    expect(button("Un attimo…").disabled).toBe(true);
    await act(async () => vi.advanceTimersByTimeAsync(SHARE_OPEN_MS));
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
    expect(button("Annulla l'invio").disabled).toBe(false);
    expect(button("Manda l'invito").disabled).toBe(false);
    expect(button("Copia messaggio").getAttribute("aria-disabled")).toBeNull();
    actions.lastSentAction.mockResolvedValueOnce(ok({ last: mineLast, opens: true }));
    await cancel();
    expect(actions.unmarkSentAction).toHaveBeenCalledExactlyOnceWith({ sentId: SENT });
  });

  it("completed late: nothing changes", async () => {
    await unsure();
    await act(async () => share.resolve());
    expect(actions.unmarkSentAction).not.toHaveBeenCalled();
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Condiviso il 14 giugno")).toBeTruthy();
  });

  it("cancelled late after the partner sent it too: stays", async () => {
    await unsure();
    actions.lastSentAction.mockReset();
    actions.lastSentAction.mockResolvedValue(
      ok({ last: { ...mineLast, id: OLDER, mine: false }, opens: true }),
    );
    await cancel();
    expect(actions.unmarkSentAction).not.toHaveBeenCalled();
  });

  it("cancelled late after the couple copied the caption or sent again: stays", async () => {
    const user = await unsure();
    await user.click(button("Copia messaggio"));
    await cancel();
    expect(actions.unmarkSentAction).not.toHaveBeenCalled();
    expect(screen.getByText("Condiviso il 14 giugno")).toBeTruthy();
  });
});

describe("a share still open from a sheet closed since", () => {
  it("the tap that cannot open another one says so", async () => {
    const { unmount } = await readySheet();
    await tap("Manda l'invito");
    unmount();
    await readySheet();
    await tap("Manda l'invito");
    expect(navigator.share).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toBe(
      "La condivisione di prima è ancora aperta: aspetta qualche secondo e riprova.",
    );
  });
});

describe("files that cannot be shared", () => {
  it("opens the link, saves the file, copies; Condiviso only with L'ho mandato, whose mark takes the first one", async () => {
    browser({ files: false });
    await readySheet();
    expect(screen.queryByRole("button", { name: "Manda l'invito" })).toBeNull();
    await tap("Scarica il video");
    expect(order).toEqual(["open", "copy", "download"]);
    expect(actions.markSentAction).not.toHaveBeenCalled();
    expect(screen.queryByText(/Condiviso il/)).toBeNull();
    await tap("L'ho mandato");
    expect(actions.markSentAction).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "video", opened: AT }),
    );
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "L'ho mandato" })).toBeNull();
  });

  it("downloading twice opens the link once", async () => {
    browser({ files: false });
    await readySheet();
    await tap("Scarica il video");
    await tap("Scarica il video");
    expect(actions.openInviteAction).toHaveBeenCalledTimes(1);
  });
});

describe("the mark that does not come", () => {
  const sendIt = async () => {
    await readySheet();
    await tap("Manda l'invito");
    await act(async () => share.resolve());
  };

  it("too_many_sent: nothing written, asked once, and it says what the link opens", async () => {
    actions.markSentAction.mockResolvedValue(no("too_many_sent"));
    await sendIt();
    const alert = (await screen.findByRole("alert")).textContent;
    expect(alert).toMatch(/5000 inviti/);
    expect(alert).toMatch(/Il link apre ancora la pagina di prima, non l'invito\./);
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Condiviso il/)).toBeNull();
  });

  it("too_many_sent on a link already open says that it opens the invitation all the same", async () => {
    actions.prepareInviteAction.mockResolvedValue(ok(prepared({ opens: true })));
    actions.markSentAction.mockResolvedValue(no("too_many_sent"));
    await sendIt();
    expect((await screen.findByRole("alert")).textContent).toMatch(/apre comunque l'invito/);
  });

  it("invite_changed: undoes nothing, tells the couple and draws the new one", async () => {
    actions.markSentAction.mockResolvedValue(no("invite_changed"));
    await readySheet();
    actions.prepareInviteAction.mockResolvedValue(
      ok(
        prepared({ drawn: { wedding: { ...wedding, people: [guest(4, "Marta")] }, party: null } }),
      ),
    );
    await tap("Manda l'invito");
    await act(async () => share.resolve());
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /Nel frattempo l'invito è cambiato/,
    );
    expect(actions.unmarkSentAction).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(runner.open.mock.lastCall![0]).toMatchObject({ namesText: "Marta" }),
    );
    expect((screen.getByLabelText("Messaggio") as HTMLTextAreaElement).value).toMatch(
      /^Ciao Marta/,
    );
  });

  it("a refusal without a reason is asked once more, then offers Riprova", async () => {
    actions.markSentAction.mockResolvedValue(no("unknown"));
    await sendIt();
    expect(await screen.findByText(/Non sono riuscito a segnare l'invito/)).toBeTruthy();
    expect(actions.markSentAction).toHaveBeenCalledTimes(2);
    actions.markSentAction.mockResolvedValue(ok({ sentId: SENT, sentAt: AT }));
    await tap("Riprova");
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a lost answer that was written is found, not written twice", async () => {
    actions.markSentAction.mockRejectedValue(new Error("offline"));
    actions.lastSentAction.mockResolvedValue(
      ok({ last: { id: SENT, sentAt: AT, mine: true, current: true }, opens: true }),
    );
    await sendIt();
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
  });

  it("lost, with only the older copy or the partner's there: asks again", async () => {
    actions.prepareInviteAction.mockResolvedValue(
      ok(prepared({ last: { id: OLDER, sentAt: AT, mine: true, current: false } })),
    );
    actions.markSentAction.mockRejectedValueOnce(new Error("offline"));
    actions.lastSentAction.mockResolvedValue(
      ok({ last: { id: OLDER, sentAt: AT, mine: true, current: false }, opens: true }),
    );
    await sendIt();
    expect(actions.markSentAction).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
  });

  it("everything lost: MARK_UNSURE with Riprova, never 'refused' and never undone", async () => {
    actions.markSentAction.mockRejectedValue(new Error("offline"));
    actions.lastSentAction.mockRejectedValue(new Error("offline"));
    await sendIt();
    expect(await screen.findByText(MARK_UNSURE)).toBeTruthy();
    expect(button("Riprova")).toBeTruthy();
    expect(actions.unmarkSentAction).not.toHaveBeenCalled();
  });

  it("everything lost: the page is read again only once the app answers (REV-1)", async () => {
    let answers: (v: Response) => void = () => {};
    const probe = vi.fn(() => new Promise<Response>((r) => (answers = r)));
    vi.stubGlobal("fetch", probe);
    actions.markSentAction.mockRejectedValue(new Error("offline"));
    actions.lastSentAction.mockRejectedValue(new Error("offline"));
    await sendIt();
    expect(await screen.findByText(MARK_UNSURE)).toBeTruthy();
    expect(probe).toHaveBeenCalled();
    expect(nav.refresh).not.toHaveBeenCalled();
    await act(async () => answers(new Response(null, { status: 200 })));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("the first answer comes after the second was written: the second counts, the late one is taken back", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const hang = deferred<unknown>();
    actions.markSentAction.mockImplementationOnce(() => hang.promise);
    await readySheet();
    await user.click(button("Manda l'invito"));
    await act(async () => {
      share.resolve();
      await vi.advanceTimersByTimeAsync(MARK_WAIT_MS + 1000);
    });
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
    await act(async () => hang.resolve(ok({ sentId: OLDER, sentAt: AT })));
    expect(actions.unmarkSentAction).toHaveBeenCalledExactlyOnceWith({ sentId: OLDER });
    expect(screen.getByText("Condiviso il 14 giugno")).toBeTruthy();
  });

  it("the sheet closed meanwhile: the reason is not lost", async () => {
    const mark = deferred<unknown>();
    actions.markSentAction.mockImplementation(() => mark.promise);
    const view = await readySheet();
    await tap("Manda l'invito");
    view.unmount();
    await act(async () => {
      share.resolve();
      mark.resolve(no("too_many_sent"));
    });
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/5000 inviti/));
  });
});

describe("the answer of the mark comes late, with the share still open (REV3-2)", () => {
  const lateSend = async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const mark = deferred<unknown>();
    actions.markSentAction.mockImplementation(() => mark.promise);
    await readySheet();
    await user.click(button("Manda l'invito"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MARK_WAIT_MS + 1000);
    });
    await act(async () => mark.resolve(ok({ sentId: SENT, sentAt: AT })));
  };

  it("then cancelled: that copy is taken back, and nothing is shown or said", async () => {
    await lateSend();
    await act(async () => share.reject(new DOMException("no", "AbortError")));
    expect(actions.unmarkSentAction).toHaveBeenCalledExactlyOnceWith({ sentId: SENT });
    await waitFor(() => expect(screen.queryByText(/Condiviso il/)).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("then completed: it counts, and no second one is written", async () => {
    await lateSend();
    await act(async () => share.resolve());
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
    expect(actions.unmarkSentAction).not.toHaveBeenCalled();
  });
});

describe("L'ho mandato archives what was downloaded (REV3-4)", () => {
  const archivedText = () => actions.markSentAction.mock.calls[0]![0].messageText as string;
  const edit = async (text: string) => {
    const box = screen.getByLabelText("Messaggio");
    await userEvent.clear(box);
    await userEvent.type(box, text);
  };
  beforeEach(() => browser({ files: false }));

  it("not the text changed after it, unless that one was copied too", async () => {
    await readySheet();
    await edit("Prima");
    await tap("Scarica il video");
    await edit("Dopo");
    await tap("L'ho mandato");
    expect(archivedText()).toBe("Prima\n{link}");
    cleanup();
    actions.markSentAction.mockClear();
    state = { phase: "idle" };
    await readySheet();
    await edit("Prima");
    await tap("Scarica il video");
    await edit("Dopo");
    await tap("Copia messaggio");
    await tap("L'ho mandato");
    expect(archivedText()).toBe("Dopo\n{link}");
  });

  it("not the card drawn again meanwhile", async () => {
    actions.openInviteAction.mockResolvedValue(no("no_couple")); // makes the sheet read it again
    await readySheet();
    actions.prepareInviteAction.mockResolvedValue(
      ok(prepared({ drawn: { wedding: { ...wedding, place: "Villa Nuova" }, party: null } })),
    );
    await tap("Scarica il video");
    await waitFor(() =>
      expect(runner.open.mock.lastCall![0]).toMatchObject({ placeText: "Villa Nuova" }),
    );
    await tap("L'ho mandato");
    expect(actions.markSentAction.mock.calls[0]![0].drawn.wedding.place).toBe(
      "Villa Aurora, Siena",
    );
  });

  it("the opening answered late is still absorbed by it (REV3-8)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const opening = deferred<unknown>();
    actions.openInviteAction.mockImplementation(() => opening.promise);
    await readySheet();
    await user.click(button("Scarica il video"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MARK_WAIT_MS + 1000);
    });
    expect(screen.getByText(MARK_UNSURE)).toBeTruthy();
    await act(async () => opening.resolve(ok({ mark: AT })));
    expect(screen.queryByText(MARK_UNSURE)).toBeNull();
    await user.click(button("L'ho mandato"));
    expect(actions.markSentAction).toHaveBeenCalledWith(expect.objectContaining({ opened: AT }));
  });
});

describe("Annulla on a link that was open before (SEC3-6)", () => {
  const STILL = "Il link apre ancora l'invito: per chiuderlo usa Nuovo link.";
  const sendAndUndo = async () => {
    await readySheet();
    await tap("Manda l'invito");
    await act(async () => share.resolve());
    await tap("Annulla l'invio");
  };

  it("says that it still opens the invitation, until the next send", async () => {
    actions.prepareInviteAction.mockResolvedValue(ok(prepared({ opens: true })));
    actions.unmarkSentAction.mockResolvedValue(ok({ restored: true, opens: true }));
    actions.lastSentAction.mockResolvedValue(ok({ last: null, opens: true }));
    await sendAndUndo();
    expect(await screen.findByText(STILL)).toBeTruthy();
    await tap("Copia messaggio");
    expect(screen.queryByText(STILL)).toBeNull();
  });

  it("not when the link is closed again, nor when an older send is in force", async () => {
    await sendAndUndo();
    await waitFor(() => expect(screen.queryByText(/Condiviso il/)).toBeNull());
    expect(screen.queryByText(STILL)).toBeNull();
    cleanup();
    share = deferred<void>();
    state = { phase: "idle" };
    actions.unmarkSentAction.mockResolvedValue(ok({ restored: true, opens: true }));
    actions.lastSentAction.mockResolvedValue(
      ok({ last: { id: OLDER, sentAt: AT, mine: true, current: true }, opens: true }),
    );
    await sendAndUndo();
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
    expect(screen.queryByText(STILL)).toBeNull();
  });
});

describe("the rest of the sheet", () => {
  it("after a reload the last send is there with its Annulla, then the one before", async () => {
    actions.prepareInviteAction.mockResolvedValue(
      ok(prepared({ opens: true, last: { id: SENT, sentAt: AT, mine: false, current: true } })),
    );
    actions.lastSentAction.mockResolvedValue(
      ok({
        last: { id: OLDER, sentAt: "2027-06-02T10:00:00Z", mine: true, current: true },
        opens: true,
      }),
    );
    await sheet();
    expect(screen.getByText("Condiviso il 14 giugno")).toBeTruthy();
    await tap("Annulla l'invio");
    expect(actions.unmarkSentAction).toHaveBeenLastCalledWith({ sentId: SENT });
    expect(await screen.findByText("Condiviso il 2 giugno")).toBeTruthy();
    await tap("Annulla l'invio");
    expect(actions.unmarkSentAction).toHaveBeenLastCalledWith({ sentId: OLDER });
  });

  it("no name of the couple: today's message, no invitation marked", async () => {
    actions.prepareInviteAction.mockResolvedValue(
      ok(prepared({ drawn: { wedding: null, party: null } })),
    );
    rsvp.markSharedAction.mockResolvedValue(
      ok({ previous: { shared_at: null, shared_by: null, people: [] }, invited: false }),
    );
    await sheet();
    expect(screen.getByText(/Senza il nome di almeno uno sposo/)).toBeTruthy();
    expect(runner.open).not.toHaveBeenCalled();
    await tap("Manda solo il messaggio");
    expect(navigator.share).toHaveBeenCalledWith({
      text: expect.stringMatching(/^Ciao Anna e Luca! Ci sposiamo/),
    });
    expect(rsvp.markSharedAction).not.toHaveBeenCalled(); // only once it has left
    await act(async () => share.resolve());
    expect(rsvp.markSharedAction).toHaveBeenCalledWith({ linkId: LINK });
    expect(actions.markSentAction).not.toHaveBeenCalled();
  });

  it("a chat text that needs a missing value: nothing can be sent", async () => {
    actions.prepareInviteAction.mockResolvedValue(
      ok(
        prepared({
          drawn: { wedding: { ...wedding, place: null }, party: null },
          chat: { wedding: "Ci vediamo a {luogo}", party: null },
        }),
      ),
    );
    render(<SendInviteSheet {...props()} />);
    expect(await screen.findByText(/Il messaggio usa \{luogo\}/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Manda/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Copia messaggio" })).toBeNull();
  });

  it("over 12 names: nothing leaves before a choice", async () => {
    const people = Array.from({ length: 13 }, (_, i) => ({
      id: `00000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`,
      first_name: "Sofia",
    }));
    actions.prepareInviteAction.mockResolvedValue(
      ok(prepared({ drawn: { wedding: { ...wedding, people }, party: null } })),
    );
    const onSplitGroup = vi.fn();
    await readySheet({ onSplitGroup });
    expect(screen.getByText("Qui ci sono 13 nomi: nell'invito saranno piccoli.")).toBeTruthy();
    expect(button("Manda l'invito").disabled).toBe(true);
    expect(button("Manda solo il messaggio").disabled).toBe(true);
    await tap("Dividi il gruppo");
    expect(onSplitGroup).toHaveBeenCalledTimes(1);
    await tap("Mandalo lo stesso");
    expect(button("Manda l'invito").disabled).toBe(false);
    expect(screen.queryByText(/saranno piccoli/)).toBeNull();
  });

  it("read-only: no sheet, nothing read", () => {
    const { container } = render(<SendInviteSheet {...props({ canWrite: false })} />);
    expect(container.innerHTML).toBe("");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(actions.prepareInviteAction).not.toHaveBeenCalled();
  });

  it("a read that fails can be tried again", async () => {
    actions.prepareInviteAction.mockRejectedValueOnce(new Error("offline"));
    render(<SendInviteSheet {...props()} />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/preparare l'invito/);
    await tap("Riprova");
    expect(await screen.findByRole("button", { name: "Copia messaggio" })).toBeTruthy();
  });

  it("starts at the title and leaves no work behind when it closes", async () => {
    const view = await sheet();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Manda l'invito" }));
    view.unmount();
    expect(runner.dispose).toHaveBeenCalled();
  });
});
