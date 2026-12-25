// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/invitati" }));
vi.mock("sonner", async () => {
  const actual = await vi.importActual<typeof import("sonner")>("sonner");
  return { ...actual, toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }) };
});
const actions = vi.hoisted(() => ({
  createLinksAction: vi.fn(),
  getLinkUrlAction: vi.fn(),
  rotateLinkAction: vi.fn(),
  revokeLinkAction: vi.fn(),
  markSharedAction: vi.fn(),
  unmarkSharedAction: vi.fn(),
}));
vi.mock("./actions", () => actions);
// the animation is the invitations folder's; here only that THIS invitation is what gets shown
vi.mock("@/features/invites/couple/InvitePreview", () => ({
  InvitePreview: ({
    content,
    heading,
  }: {
    content: { namesText: string; dateText: string };
    heading: string;
  }) => (
    <section aria-label="Anteprima dell'invito">
      <h3>{heading}</h3>
      <p data-testid="preview-card">{`${content.namesText} · ${content.dateText}`}</p>
    </section>
  ),
}));
// tested in its own folder; here only when it opens, and for whom
vi.mock("@/features/invites/couple/SendInviteSheet", () => ({
  SendInviteSheet: ({
    linkId,
    onOpenChange,
  }: {
    linkId: string;
    onOpenChange: (open: boolean) => void;
  }) => (
    <div role="dialog" aria-label="Manda l'invito" data-link={linkId}>
      <button type="button" onClick={() => onOpenChange(false)}>
        Chiudi l&apos;invito
      </button>
    </div>
  ),
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import { DEFAULT_SETTINGS, NO_TEXTS, type InvitesData } from "@/features/invites/data";
import type { InviteSendSource } from "./invite-send";
import { LinkSheet } from "./LinkSheet";
import type { LinkState, Recipient, RsvpLink } from "./view";

const ok = <T,>(data: T) => ({ ok: true as const, data });
const URL_ = "https://example.test/rsvp/abc";
const LINK_ID = "00000000-0000-4000-8000-000000000002";
const PREVIOUS = {
  shared_at: null,
  shared_by: null,
  people: [],
  invite_at: null,
  invite_mark: "2027-06-01T10:00:00.123456+00:00",
};
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
const abort = () => new DOMException("cancelled", "AbortError");

const data = (extra: Partial<InvitesData> = {}): InvitesData => ({
  settings: DEFAULT_SETTINGS,
  texts: NO_TEXTS,
  date: "2027-06-12",
  datePeriod: false,
  place: "Villa dei Cipressi, Fiesole",
  openLinkIds: [],
  ...extra,
});
const people = [
  { id: "a", firstName: "Anna", category: "adult" as const },
  { id: "b", firstName: "Luca", category: "adult" as const },
];
const invite = (extra: Partial<InviteSendSource> = {}): InviteSendSource => ({
  data: data(),
  partnerA: "Jolanda",
  partnerB: "Tito",
  guests: people,
  // the send of release 2, on a database without the archive (REV3-5); with it: `link-send.test.tsx`
  archive: false,
  ...extra,
});

const recipient: Recipient = {
  kind: "group",
  id: "g1",
  name: "Famiglia Rossi",
  memberIds: ["a", "b"],
};
const link: RsvpLink = {
  id: LINK_ID,
  groupId: "g1",
  guestId: null,
  working: true,
  revokedAt: null,
  sharedAt: null,
  inviteAt: null,
  createdAt: "2027-01-01T00:00:00Z",
};
function sheet(extra: Partial<React.ComponentProps<typeof LinkSheet>> = {}) {
  return render(
    <LinkSheet
      recipient={recipient}
      link={link}
      state={{ kind: "to_share" } satisfies LinkState}
      expiresOn="2027-10-03"
      dateChosen
      firstNames={["Anna", "Luca"]}
      couple={["Jolanda", "Tito"]}
      canWrite
      invite={invite()}
      now={new Date("2027-06-01T10:00:00Z")}
      onOpenChange={vi.fn()}
      {...extra}
    />,
  );
}

const order: string[] = [];
let execCommand: ReturnType<typeof vi.fn>;
function setShare(impl: () => Promise<void>) {
  Object.defineProperty(navigator, "share", {
    value: vi.fn(() => {
      order.push("share");
      return impl();
    }),
    configurable: true,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  // `readAgain` asks the app before reading again
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 200 })),
  );
  order.length = 0;
  actions.getLinkUrlAction.mockResolvedValue(ok({ url: URL_ }));
  actions.markSharedAction.mockImplementation(async () => {
    order.push("mark");
    return ok({ previous: PREVIOUS, invited: true });
  });
  actions.unmarkSharedAction.mockResolvedValue(ok({ linkId: LINK_ID }));
  Object.defineProperty(navigator, "clipboard", {
    value: {
      writeText: vi.fn(async () => {
        order.push("clipboard");
      }),
    },
    configurable: true,
  });
  delete (navigator as unknown as Record<string, unknown>)["share"];
  execCommand = vi.fn(() => {
    order.push("copy");
    return true;
  });
  Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true });
});
afterEach(() => {
  cleanup();
  delete (document as unknown as Record<string, unknown>)["execCommand"];
});

describe("LinkSheet: the invitation (AC19)", () => {
  it("shows the exact preview for THESE people and the couple's message with the link added by the app", async () => {
    sheet();
    expect(await screen.findByRole("heading", { name: "Anteprima per Anna e Luca" })).toBeTruthy();
    expect(screen.getByTestId("preview-card").textContent).toBe("Anna e Luca · 12 giugno 2027");
    const box = (await screen.findByLabelText("Messaggio")) as HTMLTextAreaElement;
    // starts from the text of Messaggi; the group's name is nowhere; the link is the app's line, not in the box
    expect(box.value).toBe(
      "Ciao Anna e Luca, questo è il nostro invito! Per aprirlo e rispondere:",
    );
    expect(screen.getByTestId("invite-link-line").textContent).toContain(URL_);
    expect(screen.getByText(/Anche Copia link conta come invio/)).toBeTruthy();
  });

  it("the text can be edited for this send; the link still goes, added by the app", async () => {
    setShare(() => Promise.resolve());
    sheet();
    const box = await screen.findByLabelText("Messaggio");
    await userEvent.clear(box);
    await userEvent.type(box, "Ciao a voi");
    await userEvent.click(screen.getByRole("button", { name: "Condividi" }));
    expect(navigator.share).toHaveBeenCalledWith({ text: `Ciao a voi\n${URL_}` });
  });

  it("a mixed invitation adds the line about the party and previews both cards", async () => {
    sheet({
      recipient: { ...recipient, memberIds: ["a", "b", "p"] },
      invite: invite({
        guests: [...people, { id: "p", firstName: "Nina", category: "infant", partyOnly: true }],
      }),
    });
    const box = (await screen.findByLabelText("Messaggio")) as HTMLTextAreaElement;
    expect(box.value).toBe(
      "Ciao Anna e Luca, questo è il nostro invito! Per aprirlo e rispondere:\nC'è anche un invito al party per Nina.",
    );
    expect((await screen.findByTestId("preview-card")).textContent).toContain("Anna e Luca");
    await userEvent.click(screen.getByRole("button", { name: "Party" }));
    expect((await screen.findByTestId("preview-card")).textContent).toContain("Nina");
    await userEvent.click(screen.getByRole("button", { name: "Matrimonio" }));
    expect((await screen.findByTestId("preview-card")).textContent).toContain("Anna e Luca");
  });

  it("adds 'Risposte entro il …' while the deadline holds", async () => {
    sheet({ deadline: "2027-06-20" });
    const href = ((await screen.findByRole("link", { name: "WhatsApp" })) as HTMLAnchorElement)
      .href;
    expect(decodeURIComponent(href)).toMatch(/Risposte entro il 20 giugno\.$/);
  });

  it("Copia link: the mark starts in the tap, with the invitation, BEFORE the copy finishes; it stays", async () => {
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Copia link" }));
    expect(actions.markSharedAction).toHaveBeenCalledWith({ linkId: LINK_ID, invite: true });
    expect(order.slice(0, 2)).toEqual(["mark", "clipboard"]);
    expect(await screen.findByText(/Link copiato · Condiviso il \d+ \w+/)).toBeTruthy();
    expect(actions.unmarkSharedAction).not.toHaveBeenCalled();
  });

  it("Condividi: the text copied, the mark, then the share, in the same tap; the mark is not awaited", async () => {
    const mark = deferred<unknown>();
    actions.markSharedAction.mockImplementation(() => {
      order.push("mark");
      return mark.promise;
    });
    const share = deferred<void>();
    setShare(() => share.promise);
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Condividi" }));
    // the answer of the mark has not come, the share is already open
    expect(order).toEqual(["copy", "mark", "share"]);
    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(navigator.share).toHaveBeenCalledWith({
      text: expect.stringContaining(URL_),
    });
    await act(async () => {
      mark.resolve(ok({ previous: PREVIOUS, invited: true }));
      share.resolve();
    });
    expect(await screen.findByText(/Link condiviso · Condiviso il/)).toBeTruthy();
    expect(actions.unmarkSharedAction).not.toHaveBeenCalled();
  });

  it("a cancelled share takes the mark back with `previous` whole, and shows no 'Condiviso'", async () => {
    setShare(() => Promise.reject(abort()));
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Condividi" }));
    await waitFor(() =>
      expect(actions.unmarkSharedAction).toHaveBeenCalledWith({
        linkId: LINK_ID,
        previous: PREVIOUS,
      }),
    );
    expect(screen.queryByText(/Condiviso il/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("cancelled BEFORE the mark answered: waits for it, then takes it back", async () => {
    const mark = deferred<unknown>();
    actions.markSharedAction.mockImplementation(() => mark.promise);
    setShare(() => Promise.reject(abort()));
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Condividi" }));
    expect(actions.unmarkSharedAction).not.toHaveBeenCalled();
    await act(async () => mark.resolve(ok({ previous: PREVIOUS, invited: true })));
    await waitFor(() =>
      expect(actions.unmarkSharedAction).toHaveBeenCalledWith({
        linkId: LINK_ID,
        previous: PREVIOUS,
      }),
    );
  });

  it("a cancelled share whose mark failed has nothing to take back", async () => {
    actions.markSharedAction.mockResolvedValue({ ok: false, code: "x", message: "no" });
    setShare(() => Promise.reject(abort()));
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Condividi" }));
    await waitFor(() => expect(actions.markSharedAction).toHaveBeenCalledTimes(1));
    expect(actions.unmarkSharedAction).not.toHaveBeenCalled();
  });

  it("a refused clipboard shows the URL and takes the mark back", async () => {
    vi.mocked(navigator.clipboard.writeText).mockRejectedValue(new Error("denied"));
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Copia link" }));
    expect(await screen.findByLabelText("Indirizzo del link")).toBeTruthy();
    await waitFor(() =>
      expect(actions.unmarkSharedAction).toHaveBeenCalledWith({
        linkId: LINK_ID,
        previous: PREVIOUS,
      }),
    );
  });

  it("a failed share (not a cancel) says so and takes the mark back", async () => {
    setShare(() => Promise.reject(new DOMException("no", "NotAllowedError")));
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Condividi" }));
    expect(await screen.findByText(/Non sono riuscito ad aprire la condivisione/)).toBeTruthy();
    await waitFor(() => expect(actions.unmarkSharedAction).toHaveBeenCalledTimes(1));
  });

  it("'Annulla' after a completed send puts everything back, whole", async () => {
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Copia link" }));
    await screen.findByText(/Link copiato · Condiviso il/);
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(actions.unmarkSharedAction).toHaveBeenCalledWith({
      linkId: LINK_ID,
      previous: PREVIOUS,
    });
  });

  it("a double tap writes one mark", async () => {
    const mark = deferred<unknown>();
    actions.markSharedAction.mockImplementation(() => mark.promise);
    sheet();
    const copy = await screen.findByRole("button", { name: "Copia link" });
    await userEvent.dblClick(copy);
    expect(actions.markSharedAction).toHaveBeenCalledTimes(1);
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
    await act(async () => mark.resolve(ok({ previous: PREVIOUS, invited: true })));
    await screen.findByText(/Link copiato · Condiviso il/);
  });

  it("a mark that fails is tried once more when the share is closed, then the sheet says it", async () => {
    actions.markSharedAction.mockResolvedValue({ ok: false, code: "x", message: "no" });
    setShare(() => Promise.resolve());
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Condividi" }));
    expect(await screen.findByText(/Il link apre ancora la pagina di prima/)).toBeTruthy();
    expect(actions.markSharedAction).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Condiviso il/)).toBeNull();
  });

  it("WhatsApp: the mark starts at the tap, with the invitation", async () => {
    sheet();
    await userEvent.click(await screen.findByRole("link", { name: "WhatsApp" }));
    expect(actions.markSharedAction).toHaveBeenCalledWith({ linkId: LINK_ID, invite: true });
  });

  it("no name of a partner: today's sheet (textarea, no preview), said on screen, marks without the invitation", async () => {
    sheet({ invite: invite({ partnerA: null, partnerB: null }) });
    expect(await screen.findByLabelText("Messaggio")).toBeTruthy();
    expect(screen.getByText(/Senza il nome di almeno uno sposo l'invito non c'è/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vai a Opzioni" }).getAttribute("href")).toBe(
      "/altro/profili",
    );
    expect(screen.queryByTestId("preview-card")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Copia link" }));
    await waitFor(() => expect(actions.markSharedAction).toHaveBeenCalledWith({ linkId: LINK_ID }));
  });

  it("one partner only: the invitation goes, with one name", async () => {
    sheet({ invite: invite({ partnerB: null }) });
    await screen.findByTestId("preview-card");
    await userEvent.click(await screen.findByRole("button", { name: "Copia link" }));
    expect(actions.markSharedAction).toHaveBeenCalledWith({ linkId: LINK_ID, invite: true });
  });

  it("date and place missing: the sheet warns, the preview says 'da confermare', the message still goes", async () => {
    sheet({ invite: invite({ data: data({ date: null, place: null }) }), dateChosen: false });
    expect((await screen.findByTestId("preview-card")).textContent).toContain("Data da confermare");
    expect(screen.getByText(/Data da confermare/, { selector: "p[role=note]" })).toBeTruthy();
    expect(screen.getByText(/Luogo da confermare/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vai a Data e location" }).getAttribute("href")).toBe(
      "/scelte/location",
    );
    expect(await screen.findByRole("button", { name: "Copia link" })).toBeTruthy();
  });

  it("a text that needs a missing value: nothing can be sent, and it says which", async () => {
    const texts = {
      ...NO_TEXTS,
      wedding: { ...NO_TEXTS.wedding, chat: { value: "Il {data}: {nomi}", version: 1 } },
    };
    sheet({ invite: invite({ data: data({ texts, date: null }) }) });
    expect(await screen.findByText(/Il messaggio usa \{data\}, che ora manca/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copia link" })).toBeNull();
    expect(screen.queryByRole("link", { name: "WhatsApp" })).toBeNull();
  });

  it("a link shared before the invitation: the row sign, and a line that sending it again opens the invitation", async () => {
    sheet({
      state: { kind: "shared", sharedAt: "2027-03-12T10:00:00Z", withoutInvite: true },
      link: { ...link, sharedAt: "2027-03-12T10:00:00Z" },
    });
    expect(screen.getByText(/Condiviso il 12 marzo, senza invito\./)).toBeTruthy();
    expect(
      await screen.findByText(/Ha il link di prima: mandandogli l'invito vedrà l'invito animato/),
    ).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "Copia link" }));
    expect(actions.markSharedAction).toHaveBeenCalledWith({ linkId: LINK_ID, invite: true });
  });

  it("'Manda l'invito' opens over it for this link, with one live preview at a time", async () => {
    sheet({ invite: invite({ archive: true }) });
    await screen.findByTestId("preview-card");
    await userEvent.click(screen.getByRole("button", { name: "Manda l'invito" }));
    const over = await screen.findByRole("dialog", { name: "Manda l'invito", hidden: true });
    expect(over.dataset["link"]).toBe(LINK_ID);
    expect(screen.queryByTestId("preview-card")).toBeNull();
    // the stub is no modal of its own: the sheet below keeps the pointer
    act(() => screen.getByText("Chiudi l'invito").click());
    expect(await screen.findByTestId("preview-card")).toBeTruthy();
    expect(actions.markSharedAction).not.toHaveBeenCalled();
  });

  it("no 'Manda l'invito' on a database without the archive: it could not be prepared (REV3-5)", async () => {
    sheet();
    await screen.findByLabelText("Messaggio");
    expect(screen.queryByRole("button", { name: "Manda l'invito" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copia link" })).toBeTruthy();
  });

  it("no 'Manda l'invito' without the couple's names", async () => {
    sheet({ invite: invite({ partnerA: null, partnerB: null }) });
    await screen.findByLabelText("Messaggio");
    expect(screen.queryByRole("button", { name: "Manda l'invito" })).toBeNull();
  });

  it("read-only: no preview, no actions", () => {
    sheet({ canWrite: false });
    expect(screen.queryByRole("button", { name: "Manda l'invito" })).toBeNull();
    expect(screen.queryByTestId("preview-card")).toBeNull();
    expect(screen.queryByRole("button", { name: "Copia link" })).toBeNull();
  });
});

describe("a lost answer of the mark (SEC2-4)", () => {
  const UNSURE = "Non riusciamo a dire se l'invito è aperto. Controlla la connessione e riprova.";
  afterEach(() => vi.useRealTimers());

  it("a network error after the share says it, offers Riprova, and the retry confirms", async () => {
    actions.markSharedAction.mockRejectedValue(new Error("offline"));
    setShare(() => Promise.resolve());
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Condividi" }));
    expect(await screen.findByText(UNSURE)).toBeTruthy();
    expect(actions.markSharedAction).toHaveBeenCalledTimes(2); // the tap, and the retry after the share
    expect(screen.queryByText(/Condiviso il/)).toBeNull();
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled()); // the row shows the real state
    actions.markSharedAction.mockResolvedValue(ok({ previous: PREVIOUS, invited: true }));
    await userEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(await screen.findByText(/Link condiviso · Condiviso il/)).toBeTruthy();
    expect(screen.queryByText(UNSURE)).toBeNull();
  });

  it("a hanging answer counts as lost after the wait; a late success then catches up", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const hang = deferred<unknown>();
    actions.markSharedAction.mockImplementation(() => hang.promise);
    setShare(() => Promise.resolve());
    sheet();
    await user.click(await screen.findByRole("button", { name: "Condividi" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000); // both the first wait and the retry
    });
    expect(await screen.findByText(UNSURE)).toBeTruthy();
    await act(async () => hang.resolve(ok({ previous: PREVIOUS, invited: true })));
    expect(await screen.findByText(/Link condiviso · Condiviso il/)).toBeTruthy();
    expect(screen.queryByText(UNSURE)).toBeNull();
  });

  it("cancelled with a lost answer: it says it could not put things back, and a late success is undone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const hang = deferred<unknown>();
    actions.markSharedAction.mockImplementation(() => hang.promise);
    setShare(() => Promise.reject(abort()));
    sheet();
    await user.click(await screen.findByRole("button", { name: "Condividi" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_000);
    });
    expect(await screen.findByText(/potrebbe già aprire l'invito/)).toBeTruthy();
    await act(async () => hang.resolve(ok({ previous: PREVIOUS, invited: true })));
    await waitFor(() =>
      expect(actions.unmarkSharedAction).toHaveBeenCalledWith({
        linkId: LINK_ID,
        previous: PREVIOUS,
      }),
    );
  });
});
