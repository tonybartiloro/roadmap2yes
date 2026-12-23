// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const rsvp = vi.hoisted(() => ({
  getLinkUrlAction: vi.fn(),
  markSharedAction: vi.fn(),
  unmarkSharedAction: vi.fn(),
  revokeLinkAction: vi.fn(),
}));
vi.mock("./actions", () => rsvp);
const actions = vi.hoisted(() => ({
  prepareInviteAction: vi.fn(),
  markSentAction: vi.fn(),
  unmarkSentAction: vi.fn(),
  openInviteAction: vi.fn(),
  lastSentAction: vi.fn(),
}));
vi.mock("@/features/invites/send-actions", () => actions);
vi.mock("@/features/invites/couple/InvitePreview", () => ({
  InvitePreview: ({ heading }: { heading: string }) => <h3>{heading}</h3>,
}));
vi.mock("@/features/invites/couple/SendInviteSheet", () => ({
  SendInviteSheet: ({ onOpenChange }: { onOpenChange: (open: boolean) => void }) => (
    <button type="button" onClick={() => onOpenChange(false)}>
      Chiudi l&apos;invito
    </button>
  ),
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import type { DrawnPart, PreparedInvite } from "@/features/invites/couple/send-invite";
import { DEFAULT_SETTINGS, NO_TEXTS } from "@/features/invites/data";
import { SHARE_OPEN_MS } from "@/features/invites/files/share";
import { MARK_UNSURE, type InviteSendSource } from "./invite-send";
import { LinkSheet } from "./LinkSheet";

/** REV3-1: the three buttons of the sheet of a link send the invitation as "Manda l'invito" does, copy included. */

const LINK = "00000000-0000-4000-8000-000000000002";
const SENT = "00000000-0000-4000-8000-0000000000a1";
const AT = "2027-06-14T10:00:00.123456+00:00";
const URL_ = "https://example.test/rsvp/finto";
const ok = <T,>(data: T) => ({ ok: true as const, data });
const wedding: DrawnPart = {
  event: "wedding",
  style: "ceralacca",
  palette: 1,
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  time: null,
  place: "Villa Aurora, Siena",
  phrase: null,
  people: [{ id: "00000000-0000-4000-8000-000000000011", first_name: "Anna" }],
};
const drawn = {
  wedding: { ...wedding, phrase: "Con gioia {vi} invitiamo al nostro matrimonio" },
  party: null,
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
const invite: InviteSendSource = {
  data: {
    settings: DEFAULT_SETTINGS,
    texts: NO_TEXTS,
    date: "2027-06-12",
    datePeriod: false,
    place: "Villa Aurora, Siena",
    openLinkIds: [],
  },
  partnerA: "Jolanda",
  partnerB: "Tito",
  guests: [{ id: "a", firstName: "Anna", category: "adult" }],
};
const sheet = (extra: Partial<React.ComponentProps<typeof LinkSheet>> = {}) =>
  render(
    <LinkSheet
      recipient={{ kind: "guest", id: "a", name: "Anna Prova", memberIds: ["a"] }}
      link={{
        id: LINK,
        groupId: null,
        guestId: "a",
        working: true,
        revokedAt: null,
        sharedAt: null,
        inviteAt: null,
        createdAt: "2027-01-01T00:00:00Z",
      }}
      state={{ kind: "to_share" }}
      expiresOn="2027-10-03"
      dateChosen
      firstNames={["Anna"]}
      couple={["Jolanda", "Tito"]}
      canWrite
      invite={invite}
      now={new Date("2027-06-01T10:00:00Z")}
      onOpenChange={vi.fn()}
      {...extra}
    />,
  );
const tap = async (name: string) =>
  userEvent.click(await screen.findByRole("button", { name }));
const setShare = (impl: () => Promise<void>) =>
  Object.defineProperty(navigator, "share", { value: vi.fn(impl), configurable: true });

beforeEach(() => {
  vi.resetAllMocks();
  rsvp.getLinkUrlAction.mockResolvedValue(ok({ url: URL_ }));
  rsvp.markSharedAction.mockResolvedValue(
    ok({ previous: { shared_at: null, shared_by: null, people: [] }, invited: true }),
  );
  actions.prepareInviteAction.mockResolvedValue(ok(prepared()));
  actions.markSentAction.mockResolvedValue(ok({ sentId: SENT, sentAt: AT }));
  actions.unmarkSentAction.mockResolvedValue(ok({ restored: true, opens: false }));
  actions.lastSentAction.mockResolvedValue(ok({ last: null, opens: false }));
  delete (navigator as unknown as Record<string, unknown>)["share"];
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
});
afterEach(cleanup);

describe("the sheet of a link, with the archive", () => {
  it("Copia link: one copy, whose text is the link alone; Annulla takes back that copy", async () => {
    sheet();
    await tap("Copia link");
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(URL_);
    expect(actions.markSentAction).toHaveBeenCalledExactlyOnceWith({
      linkId: LINK,
      channel: "message",
      drawn,
      message: "{link}",
    });
    expect(rsvp.markSharedAction).not.toHaveBeenCalled();
    expect(await screen.findByText("Link copiato · Condiviso il 14 giugno")).toBeTruthy();
    await tap("Annulla");
    expect(actions.unmarkSentAction).toHaveBeenCalledWith({ sentId: SENT });
    await waitFor(() => expect(screen.queryByText(/Condiviso il/)).toBeNull());
  });

  it("Condividi: the text by hand leaves and is archived, the address as {link}", async () => {
    setShare(() => Promise.resolve());
    sheet();
    const box = await screen.findByLabelText("Messaggio");
    await userEvent.clear(box);
    await userEvent.type(box, "Ciao a te");
    await tap("Condividi");
    expect(navigator.share).toHaveBeenCalledWith({ text: `Ciao a te\n${URL_}` });
    expect(actions.markSentAction).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "message", messageText: "Ciao a te\n{link}" }),
    );
    expect(await screen.findByText("Link condiviso · Condiviso il 14 giugno")).toBeTruthy();
  });

  it("REV3-14: a cancelled Condividi leaves the words of the send before it", async () => {
    setShare(() => Promise.reject(new DOMException("no", "AbortError")));
    sheet();
    await tap("Copia link");
    await screen.findByText("Link copiato · Condiviso il 14 giugno");
    await tap("Condividi");
    await waitFor(() => expect(actions.unmarkSentAction).toHaveBeenCalled());
    expect(screen.queryByText(/Link condiviso/)).toBeNull();
    expect(screen.getByText("Link copiato · Condiviso il 14 giugno")).toBeTruthy();
  });

  it("REV3-14: WhatsApp does not open while another send waits for its answer", async () => {
    let answer!: (value: unknown) => void;
    actions.markSentAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    sheet();
    await tap("Copia link");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    act(() => void screen.getByRole("link", { name: "WhatsApp" }).dispatchEvent(click));
    expect(click.defaultPrevented).toBe(true);
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
    await act(async () => answer(ok({ sentId: SENT, sentAt: AT })));
  });

  it("QA5-1: right after Annulla the three wait, in sight, until the server has answered; then they send", async () => {
    let answer!: (value: unknown) => void;
    actions.lastSentAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    setShare(() => Promise.resolve());
    sheet();
    await tap("Copia link");
    await screen.findByText(/Link copiato/);
    await tap("Annulla");
    await waitFor(() => expect(screen.queryByText(/Condiviso il/)).toBeNull());
    const three = [
      screen.getByRole("button", { name: "Copia link" }),
      screen.getByRole("button", { name: "Condividi" }),
      screen.getByRole("link", { name: "WhatsApp" }),
    ];
    for (const one of three) {
      expect(one.getAttribute("aria-disabled")).toBe("true");
      const why = document.getElementById(one.getAttribute("aria-describedby")!);
      expect(why?.textContent).toBe("Un attimo…");
    }
    await userEvent.click(three[0]!);
    await userEvent.click(three[1]!);
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
    expect(navigator.share).not.toHaveBeenCalled();
    await act(async () => answer(ok({ last: null, opens: false })));
    expect(screen.queryByText("Un attimo…")).toBeNull();
    for (const one of three) expect(one.getAttribute("aria-disabled")).toBeNull();
    await userEvent.click(three[0]!);
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("Link copiato · Condiviso il 14 giugno")).toBeTruthy();
  });

  it("Condividi that never answers, with the page never hidden: let go after a while, with its Annulla", async () => {
    let end!: () => void;
    setShare(() => new Promise((resolve) => (end = resolve)));
    sheet();
    const share = await screen.findByRole("button", { name: "Condividi" });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      act(() => share.click());
      expect(share.getAttribute("aria-disabled")).toBe("true");
      await act(async () => vi.advanceTimersByTimeAsync(SHARE_OPEN_MS));
      expect(await screen.findByText("Link condiviso · Condiviso il 14 giugno")).toBeTruthy();
      expect(share.getAttribute("aria-disabled")).toBeNull();
      expect(actions.unmarkSentAction).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      await act(async () => end());
    }
  });

  it("Riprova after a link that could not be read shows that it is reading", async () => {
    actions.prepareInviteAction.mockRejectedValueOnce(new Error("offline"));
    sheet();
    await screen.findByRole("button", { name: "Riprova" });
    actions.prepareInviteAction.mockReturnValue(new Promise(() => {}));
    await tap("Riprova");
    expect(screen.getByRole("status", { name: "Carico il link" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Riprova" })).toBeNull();
  });

  it("Revoca shows that it waits", async () => {
    rsvp.revokeLinkAction.mockReturnValue(new Promise(() => {}));
    sheet();
    await tap("Revoca link");
    await tap("Revoca");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Un attimo…" }).disabled).toBe(true);
  });

  it("WhatsApp: the message as a template, without names", async () => {
    sheet();
    await userEvent.click(await screen.findByRole("link", { name: "WhatsApp" }));
    expect(actions.markSentAction).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Ciao {nomi}, questo è il nostro invito! Per aprirlo e rispondere:\n{link}",
      }),
    );
  });

  it("a cancelled share leaves no copy", async () => {
    setShare(() => Promise.reject(new DOMException("no", "AbortError")));
    sheet();
    await tap("Condividi");
    await waitFor(() =>
      expect(actions.unmarkSentAction).toHaveBeenCalledWith({ sentId: SENT }),
    );
    expect(screen.queryByText(/Condiviso il/)).toBeNull();
  });

  it("a lost answer: looked for, then said, with Riprova", async () => {
    actions.markSentAction.mockRejectedValue(new Error("offline"));
    actions.lastSentAction.mockRejectedValue(new Error("offline"));
    sheet();
    await tap("Copia link");
    expect(await screen.findByText(MARK_UNSURE)).toBeTruthy();
    actions.lastSentAction.mockResolvedValue(
      ok({ last: { id: SENT, sentAt: AT, mine: true, current: true }, opens: true }),
    );
    await tap("Riprova");
    expect(await screen.findByText(/Condiviso il 14 giugno/)).toBeTruthy();
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
  });

  it("the last send of another time is there, with its Annulla", async () => {
    actions.prepareInviteAction.mockResolvedValue(
      ok(prepared({ opens: true, last: { id: SENT, sentAt: AT, mine: false, current: true } })),
    );
    sheet();
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
    await tap("Annulla");
    expect(actions.unmarkSentAction).toHaveBeenCalledWith({ sentId: SENT });
  });

  it("closed at once, its Annulla goes on in a toast; not for a link just revoked", async () => {
    const view = sheet();
    await tap("Copia link");
    await screen.findByText(/Link copiato/);
    view.unmount();
    const [text, options] = toast.mock.calls.at(-1) as unknown as [
      string,
      { action: { onClick: () => void } },
    ];
    expect(text).toBe("Link copiato · Condiviso il 14 giugno");
    await act(async () => options.action.onClick());
    expect(actions.unmarkSentAction).toHaveBeenCalledWith({ sentId: SENT });

    toast.mockClear();
    rsvp.revokeLinkAction.mockResolvedValue(ok({ linkId: LINK }));
    sheet();
    await tap("Copia link");
    await screen.findByText(/Link copiato/);
    await tap("Revoca link");
    await tap("Revoca");
    await waitFor(() => expect(screen.queryByText(/Link copiato/)).toBeNull());
    expect(toast.mock.calls.map(([said]) => said)).toEqual(["Link revocato."]);
  });

  it("a guest's address in the text: no way to send until it is taken away", async () => {
    sheet();
    await userEvent.type(await screen.findByLabelText("Messaggio"), " x.test/rsvp/abcdefghij");
    expect(screen.getByRole("alert").textContent).toMatch(/c'è già un link/);
    expect(screen.queryByRole("button", { name: "Copia link" })).toBeNull();
  });

  it("without the couple's names: today's plain Condiviso, only once it has left", async () => {
    actions.prepareInviteAction.mockResolvedValue(
      ok(prepared({ drawn: { wedding: null, party: null } })),
    );
    rsvp.markSharedAction.mockResolvedValue(
      ok({ previous: { shared_at: null, shared_by: null, people: [] }, invited: false }),
    );
    sheet({ invite: { ...invite, partnerA: null, partnerB: null } });
    await tap("Copia link");
    await waitFor(() => expect(rsvp.markSharedAction).toHaveBeenCalledWith({ linkId: LINK }));
    expect(actions.markSentAction).not.toHaveBeenCalled();
  });

  it("back from 'Manda l'invito' it reads again what was sent there", async () => {
    sheet();
    await tap("Manda l'invito");
    actions.prepareInviteAction.mockResolvedValue(
      ok(prepared({ opens: true, last: { id: SENT, sentAt: AT, mine: true, current: true } })),
    );
    await tap("Chiudi l'invito");
    expect(await screen.findByText("Condiviso il 14 giugno")).toBeTruthy();
  });

  it("the link was open before this send: Annulla says that it still is (SEC3-6)", async () => {
    actions.prepareInviteAction.mockResolvedValue(ok(prepared({ opens: true })));
    actions.unmarkSentAction.mockResolvedValue(ok({ restored: true, opens: true }));
    actions.lastSentAction.mockResolvedValue(ok({ last: null, opens: true }));
    sheet();
    await tap("Copia link");
    await screen.findByText(/Link copiato/);
    await tap("Annulla");
    expect(
      await screen.findByText("Il link apre ancora l'invito: per chiuderlo usa Nuovo link."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Nuovo link" })).toBeTruthy();
    expect(rsvp.unmarkSharedAction).not.toHaveBeenCalled(); // nothing is closed silently
  });
});
