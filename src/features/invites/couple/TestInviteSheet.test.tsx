// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
vi.mock("next/font/google", () => {
  const font = () => ({ style: { fontFamily: "serif" }, variable: "font" });
  return { Cormorant_Garamond: font, Italiana: font };
});
const actions = vi.hoisted(() => ({ prepareTestAction: vi.fn() }));
vi.mock("../test/actions", () => actions);
// nothing of a real send may be touched from here
const marks = vi.hoisted(() => ({
  markSentAction: vi.fn(),
  openInviteAction: vi.fn(),
  markSharedAction: vi.fn(),
}));
vi.mock("../send-actions", () => marks);
vi.mock("@/features/rsvp/actions", () => marks);
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import { sampleContent, type InviteEvent } from "@/domain/invites";
import type { VideoRunner, VideoState } from "../files/runner";
import type { PreparedTest, TestScreen } from "../test/contract";
import { DRAFT_NOTE, LIMIT_NOTE, PREPARE_FAILURES } from "../test/copy";
import type { PreviewOption } from "./summary";
import { TestInviteSheet, type TestInviteSheetProps } from "./TestInviteSheet";

const URL_ = "https://example.test/rsvp/prova/finto";
const family = { id: "group:1", label: "Marta e Luca", people: [], guestIds: ["g1", "g2"] } as PreviewOption;
const nina = { id: "guest:3", label: "Nina", people: [], guestIds: ["g3"] } as PreviewOption;

const screenOf = (event: InviteEvent, optionId: string): TestScreen => ({
  event,
  style: event === "wedding" ? "ceralacca" : "nero-oro",
  palette: 1,
  time: null,
  music: null,
  first: 1,
  texts: { phrase: null, chat: null, subject: null, email: null },
  guestIds: optionId === "sample" ? null : [...(optionId === family.id ? family : nina).guestIds],
});

const prepared = (over: Partial<PreparedTest> = {}): PreparedTest => ({
  content: sampleContent("wedding", { style: "ceralacca", palette: 1 }),
  url: URL_,
  expiresAt: "2027-01-01T00:00:00Z",
  ownEmail: "jolanda@example.test",
  pageHint: null,
  chat: { ok: true, text: `Ciao Marta, per rispondere:\n${URL_}`, words: "Ciao Marta, per rispondere:" },
  email: { ok: true, ticket: "biglietto", from: "Jolanda e Tito", subject: "[Prova] Ci sposiamo", html: "<p></p>" },
  ...over,
});

const runner = (type: string) => () => {
  let state: VideoState = { phase: "idle" };
  const listeners = new Set<() => void>();
  const made: VideoRunner = {
    state: () => state,
    subscribe: (l) => (listeners.add(l), () => listeners.delete(l)),
    working: () => false,
    open: () => {
      state = { phase: "ready", file: new File(["x"], `invito.${type}`, { type: `image/${type}` }) };
      listeners.forEach((l) => l());
    },
    ahead: () => {},
    cancel: () => {
      state = { phase: "idle" };
    },
    dispose: () => listeners.clear(),
  };
  return made;
};

const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) => ({ status, json: async () => body });
const onOpenChange = vi.fn();

function open(over: Partial<TestInviteSheetProps> = {}) {
  return render(
    <TestInviteSheet
      start={{ event: "wedding", optionId: family.id }}
      optionsOf={(event) => (event === "wedding" ? [family, nina] : [])}
      screenOf={screenOf}
      unsaved={() => false}
      service="on"
      onOpenChange={onOpenChange}
      createRunner={runner("mp4")}
      createGif={runner("gif")}
      {...over}
    />,
  );
}

const radio = (name: RegExp) => screen.getByRole("radio", { name });
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const ready = () => screen.findByText("[Prova] Ci sposiamo");

beforeEach(() => {
  vi.clearAllMocks();
  actions.prepareTestAction.mockResolvedValue({ ok: true, test: prepared() });
  fetchMock.mockResolvedValue(reply({ kind: "sent" }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Manda una prova", () => {
  it("opens on what is on screen: title focused, own address, subject of the email, nothing sent", async () => {
    open();
    await ready();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Manda una prova" }));
    expect(actions.prepareTestAction).toHaveBeenCalledWith(screenOf("wedding", family.id));
    expect((screen.getByLabelText("A quale indirizzo") as HTMLInputElement).value).toBe("jolanda@example.test");
    expect(screen.getByText("Ceralacca, Salvia e rosso")).toBeTruthy();
    expect(screen.getByText(/nessun invitato riceve nulla/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("sends the GIF to the address written, trimmed, and says it left; no mark is written", async () => {
    open();
    await ready();
    const field = screen.getByLabelText("A quale indirizzo");
    await userEvent.clear(field);
    await userEvent.type(field, " tito@example.test ");
    await press("Manda la prova");
    expect(await screen.findByText("Prova mandata a tito@example.test")).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/inviti/prova");
    const form = init.body as FormData;
    expect([...form.keys()].sort()).toEqual(["gif", "ticket", "to"]);
    expect(form.get("to")).toBe("tito@example.test");
    expect(screen.getByRole("button", { name: "Manda un'altra prova" })).toBeTruthy();
    expect(screen.queryByText(/nessun invitato riceve nulla/)).toBeNull();
    for (const mark of Object.values(marks)) expect(mark).not.toHaveBeenCalled();
  });

  it.each([
    ["unavailable", "Il servizio di posta non risponde. Non è cambiato niente."],
    ["rejected", "Il servizio di posta non ha accettato l'indirizzo o il messaggio. Non è cambiato niente."],
    ["off", /non sono più accese/],
  ])("says why it did not leave (%s), with Riprova", async (why, text) => {
    fetchMock.mockResolvedValue(reply({ kind: "refused", why }, 502));
    open();
    await ready();
    await press("Manda la prova");
    expect(within(await screen.findByRole("alert")).getByText(text)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Riprova" })).toBeTruthy();
  });

  it("never tries again by itself when nobody knows if it left", async () => {
    fetchMock.mockRejectedValue(new TypeError("network"));
    open();
    await ready();
    await press("Manda la prova");
    expect(await screen.findByText("Non so se è partita: guarda la casella.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Riprova" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  describe("the outcome of an email is never lost (REV-7)", () => {
    const leaving = () => {
      let arrive!: (value: unknown) => void;
      fetchMock.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
      return { arrive: () => act(async () => arrive(reply({ kind: "sent" }))) };
    };

    it("while it is leaving the sheet does not close; then it says it left", async () => {
      const request = leaving();
      open();
      await ready();
      await press("Manda la prova");
      await userEvent.keyboard("{Escape}");
      expect(onOpenChange).not.toHaveBeenCalled();
      await request.arrive();
      expect(await screen.findByText("Prova mandata a jolanda@example.test")).toBeTruthy();
      await userEvent.keyboard("{Escape}");
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("says it also when the page is read again while it leaves", async () => {
      const request = leaving();
      const view = open();
      await ready();
      await press("Manda la prova");
      view.rerender(
        <TestInviteSheet
          start={{ event: "wedding", optionId: family.id }}
          optionsOf={() => [family]}
          screenOf={(event, id) => ({ ...screenOf(event, id), time: "17:00" })}
          unsaved={() => false}
          service="on"
          onOpenChange={onOpenChange}
          createRunner={runner("mp4")}
          createGif={runner("gif")}
        />,
      );
      await request.arrive();
      expect(await screen.findByText("Prova mandata a jolanda@example.test")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Manda la prova" })).toBeNull();
    });

    /** Sends one, closes, and opens again with what the tab kept of it. */
    async function reopened(over: Partial<TestInviteSheetProps> = {}) {
      let kept: TestInviteSheetProps["last"] = null;
      open({ onSent: (sent) => (kept = sent) });
      await ready();
      await press("Manda la prova");
      await screen.findByText("Prova mandata a jolanda@example.test");
      cleanup();
      open({ last: kept, ...over });
    }
    const outcome = () => screen.queryByText("Prova mandata a jolanda@example.test");
    const first = () => screen.getByRole("button", { name: "Manda la prova" });

    it("opened again on the same test, it says it left and offers another, with what was there to read", async () => {
      await reopened({ unsaved: () => true });
      await ready();
      expect(outcome()).toBeTruthy();
      expect(screen.getByRole("button", { name: "Manda un'altra prova" })).toBeTruthy();
      expect(screen.getByText(/nessun invitato riceve nulla/)).toBeTruthy();
      expect(screen.getByText(DRAFT_NOTE.title)).toBeTruthy();
    });

    it.each<[string, Partial<TestInviteSheetProps>]>([
      ["event", { start: { event: "party", optionId: "sample" } }],
      ["names", { start: { event: "wedding", optionId: nina.id } }],
      ["style", { screenOf: (e, id) => ({ ...screenOf(e, id), style: "nero-oro" }) }],
      ["palette", { screenOf: (e, id) => ({ ...screenOf(e, id), palette: 2 }) }],
      ["texts", { screenOf: (e, id) => ({ ...screenOf(e, id), texts: { ...screenOf(e, id).texts, phrase: "Altra" } }) }],
    ])("opens fresh, ready to send, on another test (%s)", async (_, over) => {
      await reopened(over);
      await ready();
      expect(outcome()).toBeNull();
      expect(first()).toBeTruthy();
    });

    it("opens fresh when what the invitation says changed meanwhile (date, place)", async () => {
      actions.prepareTestAction
        .mockResolvedValueOnce({ ok: true, test: prepared() })
        .mockResolvedValue({ ok: true, test: prepared({ content: sampleContent("party", { style: "nero-oro", palette: 1 }) }) });
      await reopened();
      await ready();
      expect(outcome()).toBeNull();
      expect(first()).toBeTruthy();
    });

    it("never stands over a preparation that failed", async () => {
      actions.prepareTestAction
        .mockResolvedValueOnce({ ok: true, test: prepared() })
        .mockResolvedValue({ ok: false, why: "too_many_names" });
      await reopened();
      expect(await screen.findByText(PREPARE_FAILURES.too_many_names.note.title)).toBeTruthy();
      expect(outcome()).toBeNull();
    });
  });

  it("says out loud that the video is ready (REV-9)", async () => {
    open();
    await ready();
    await userEvent.click(radio(/Video/));
    const said = await screen.findByText("Video pronto");
    expect(said.closest('[role="status"]')).toBeTruthy();
  });

  it("explains both limits and turns the email button off; the chat still works", async () => {
    fetchMock.mockResolvedValue(reply({ kind: "refused", why: "limit" }, 429));
    open();
    await ready();
    await press("Manda la prova");
    expect(await screen.findByText(LIMIT_NOTE.title)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Manda la prova" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(radio(/^Copia/));
    expect((screen.getByRole("button", { name: "Copia messaggio e link" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(LIMIT_NOTE.title)).toBeNull();
  });

  it("prepares again when the ticket is expired, and does not send by itself", async () => {
    fetchMock.mockResolvedValue(reply({ kind: "refused", why: "expired" }, 410));
    open();
    await ready();
    await press("Manda la prova");
    await waitFor(() => expect(actions.prepareTestAction).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: "Riprova" })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("prepares again for another event or other names, and finds the names again coming back", async () => {
    open();
    await ready();
    await userEvent.click(radio(/^Party$/));
    await waitFor(() => expect(actions.prepareTestAction).toHaveBeenLastCalledWith(screenOf("party", "sample")));
    await userEvent.click(radio(/^Matrimonio$/));
    await userEvent.selectOptions(screen.getByLabelText("Con i nomi di"), nina.id);
    await waitFor(() => expect(actions.prepareTestAction).toHaveBeenLastCalledWith(screenOf("wedding", nina.id)));
    await userEvent.click(radio(/^Party$/));
    await userEvent.click(radio(/^Matrimonio$/));
    expect((screen.getByLabelText("Con i nomi di") as HTMLSelectElement).value).toBe(nina.id);
  });

  it.each(["off", "unknown", null] as const)("starts from the video when the emails are %s", async (service) => {
    open({ service });
    await screen.findByRole("button", { name: "Scarica il video" });
    expect((radio(/^Email/) as HTMLButtonElement).disabled).toBe(true);
    expect(radio(/^Video in chat/).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("note").textContent).toMatch(service === "off" ? /non sono accese/ : /Non riesco a leggere/);
  });

  it("keeps only text and link without the date", async () => {
    actions.prepareTestAction.mockResolvedValue({
      ok: true,
      test: prepared({
        content: { ...sampleContent("wedding", { style: "ceralacca", palette: 1 }), dateKnown: false },
        email: { ok: false, blocked: { why: "no_date" } },
      }),
    });
    open();
    expect(await screen.findByRole("link", { name: "Vai a Data e location" })).toBeTruthy();
    for (const name of [/^Email/, /^Video in chat/]) expect((radio(name) as HTMLButtonElement).disabled).toBe(true);
    expect(radio(/^Copia/).getAttribute("aria-checked")).toBe("true");
  });

  it("turns off the channels of a text that cannot be sent, with its reason", async () => {
    actions.prepareTestAction.mockResolvedValue({
      ok: true,
      test: prepared({ email: { ok: false, blocked: { why: "text", field: "phrase", message: "La frase non va." } } }),
    });
    open();
    expect(await screen.findByText("La frase non va.")).toBeTruthy();
    for (const name of [/^Email/, /^Video in chat/]) expect((radio(name) as HTMLButtonElement).disabled).toBe(true);
    expect((radio(/^WhatsApp/) as HTMLButtonElement).disabled).toBe(false);
  });

  it("turns off every channel of a phrase that is not valid, with the reason said once", async () => {
    const blocked = { why: "text", field: "phrase", message: "La frase non va." } as const;
    actions.prepareTestAction.mockResolvedValue({
      ok: true,
      test: prepared({ chat: { ok: false, blocked }, email: { ok: false, blocked } }),
    });
    open();
    expect(await screen.findByText("La frase non va.")).toBeTruthy();
    for (const name of [/^Email/, /^Video in chat/, /^Copia/, /^WhatsApp/, /^Telegram/]) {
      expect((radio(name) as HTMLButtonElement).disabled).toBe(true);
    }
    expect((screen.getByRole("button", { name: "Manda la prova" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("opens WhatsApp and Telegram with the text and the link", async () => {
    open();
    await ready();
    await userEvent.click(radio(/^WhatsApp/));
    const whatsapp = screen.getByRole("link", { name: "Apri WhatsApp" });
    expect(decodeURIComponent(whatsapp.getAttribute("href")!)).toBe(
      `https://wa.me/?text=Ciao Marta, per rispondere:\n${URL_}`,
    );
    await userEvent.click(radio(/^Telegram/));
    const telegram = screen.getByRole("link", { name: "Apri Telegram" });
    expect(telegram.getAttribute("href")).toContain(`url=${encodeURIComponent(URL_)}&text=`);
    telegram.addEventListener("click", (e) => e.preventDefault());
    await userEvent.click(telegram);
    expect(await screen.findByText("Ho aperto Telegram: la chat la scegliete voi.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("copies the message, and shows it to be selected when the phone refuses", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("no"));
    open();
    await ready();
    await userEvent.click(radio(/^Copia/));
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    await act(async () => screen.getByRole("button", { name: "Copia messaggio e link" }).click());
    expect((screen.getByLabelText("Messaggio da copiare") as HTMLTextAreaElement).value).toContain(URL_);
    writeText.mockResolvedValue(undefined);
    await press("Copia messaggio e link");
    expect(await screen.findByText("Copiato.")).toBeTruthy();
    for (const mark of Object.values(marks)) expect(mark).not.toHaveBeenCalled();
  });

  it("warns about texts not saved", async () => {
    open({ unsaved: () => true });
    await ready();
    expect(screen.getByRole("status").textContent).toContain("Gli invitati ricevono quelli salvati.");
  });

  it("says why there is no test without the names of the couple", async () => {
    actions.prepareTestAction.mockResolvedValue({ ok: false, why: "no_couple" });
    open();
    expect(await screen.findByText("Mancano i vostri nomi.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vai a Opzioni" }).getAttribute("href")).toBe("/altro/profili");
    expect((screen.getByRole("button", { name: "Manda la prova" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("reads the page again when the guests changed", async () => {
    actions.prepareTestAction.mockResolvedValue({ ok: false, why: "changed" });
    open();
    expect(await screen.findByRole("button", { name: "Riprova" })).toBeTruthy();
    expect(nav.refresh).toHaveBeenCalled();
  });
});
