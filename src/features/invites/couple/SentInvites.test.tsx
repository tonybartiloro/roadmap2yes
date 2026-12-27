// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SentInvite, SentPerson } from "@/domain/invites/sent";
import { SentInvites, SentInvitesSheet } from "./SentInvites";

const read = vi.hoisted(() => vi.fn());
vi.mock("../archive-actions", () => ({ sentInvitesAction: read }));
vi.mock("../fonts", () => ({ inviteFonts: { garamond: "serif", italiana: "serif" }, inviteFontClassName: "" }));
const player = vi.hoisted(() => ({ created: 0, disposed: 0, motion: "yes" as "yes" | "reduced" }));
vi.mock("../public/player", () => ({
  motionChoice: () => player.motion,
  createInvitePlayer: () => {
    player.created += 1;
    return { show() {}, idle() {}, play() {}, dispose: () => void (player.disposed += 1), freeze() {}, stats: () => null };
  },
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const sent = (firstName: string | null): SentPerson => ({
  part: "wedding",
  guestId: firstName && `id-${firstName}`,
  firstName,
  address: null,
});
const COPY: SentInvite = {
  id: "c1",
  linkId: "l1",
  channel: "video",
  event: "wedding",
  sentAt: "2027-06-14T16:40:00Z",
  sentBy: "u1",
  style: "fioritura",
  palette: 2,
  couple: ["Jolanda", "Tito"],
  date: "2027-09-12",
  time: "16:30",
  place: "Villa Aurora, Siena",
  people: [sent("Anna"), sent("Luca"), sent("Sofia")],
  phrase: "Con gioia {vi} invitiamo al nostro matrimonio",
  message: "Ciao {nomi}!\n{link}",
  messageText: null,
};
const copy = (patch: Partial<SentInvite> = {}): SentInvite => ({ ...COPY, ...patch });
const page = (items: SentInvite[], next: string | null = null) => ({ ok: true, data: { items, next } });
const props = { guestIds: ["g1", "g2"], sentAt: null, open: false, senders: { u1: "Jolanda" }, version: "c1" };

beforeEach(() => {
  read.mockReset();
  Object.assign(player, { created: 0, disposed: 0, motion: "yes" });
});
afterEach(cleanup);

const row = (name: RegExp | string) => screen.findByRole("button", { name });

describe("the list", () => {
  it("a disclosure reads nothing until it is opened, then one row per send with date, channel, for whom and by whom", async () => {
    read.mockResolvedValue(page([COPY, copy({ id: "c2", sentBy: "u9" })]));
    render(<SentInvites {...props} disclosure />);
    const toggle = screen.getByRole("button", { name: "Inviti mandati" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(read).not.toHaveBeenCalled();
    await userEvent.click(toggle);
    expect(read).toHaveBeenCalledWith({ guestIds: ["g1", "g2"], before: null });
    await row("14 giugno, 18.40 · Chat · per Anna, Luca e Sofia · da Jolanda");
    await row("14 giugno, 18.40 · Chat · per Anna, Luca e Sofia · da un'altra persona");
    expect(screen.getByRole("button", { name: "Inviti mandati (2)" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("the pages follow the opaque next, untouched; the focus goes to the first new row", async () => {
    const next = "2027-06-14T16:40:00.123456+00:00";
    read.mockResolvedValueOnce(page([COPY], next)).mockResolvedValueOnce(page([copy({ id: "c2", people: [sent("Leo")] })]));
    render(<SentInvites {...props} disclosure />);
    await userEvent.click(screen.getByRole("button", { name: "Inviti mandati" }));
    await row("Inviti mandati (1+)");
    await userEvent.click(screen.getByRole("button", { name: "Mostra altri" }));
    expect(read).toHaveBeenLastCalledWith({ guestIds: ["g1", "g2"], before: next });
    const second = await row(/per Leo/);
    await waitFor(() => expect(document.activeElement).toBe(second));
    expect(screen.queryByRole("button", { name: "Mostra altri" })).toBeNull();
  });

  it("an error says so and Riprova asks for the same page; what was read stays", async () => {
    read
      .mockResolvedValueOnce(page([COPY], "2027-06-14T16:40:00.1+00:00"))
      .mockResolvedValueOnce({ ok: false, code: "error", message: "Non sono riuscito a leggere gli inviti mandati. Riprova." })
      .mockRejectedValueOnce(new Error("rete"))
      .mockResolvedValueOnce(page([copy({ id: "c2", people: [sent("Leo")] })]));
    render(<SentInvites {...props} />);
    await userEvent.click(await row("Mostra altri"));
    expect((await screen.findByRole("alert")).textContent).toBe("Non sono riuscito a leggere gli inviti mandati. Riprova.");
    expect(screen.getByRole("button", { name: /per Anna, Luca e Sofia/ })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Riprova" }));
    await userEvent.click(await row("Riprova"));
    await row(/per Leo/);
    expect(read.mock.calls.slice(1).map((c) => c[0].before)).toEqual(Array(3).fill("2027-06-14T16:40:00.1+00:00"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("empty: nothing sent, or sent before the copies existed", async () => {
    read.mockResolvedValue(page([]));
    const { rerender } = render(<SentInvites {...props} />);
    expect(await screen.findByText("Non hai ancora mandato nessun invito a questa persona.")).toBeTruthy();
    rerender(<SentInvites {...props} open sentAt="2027-06-01T10:00:00Z" />);
    expect(screen.getByText("Mandato il 1 giugno. Di questo invio non c'è una copia da rivedere.")).toBeTruthy();
  });

  it("an empty list has no (0) next to a send that has no copy", async () => {
    read.mockResolvedValue(page([]));
    render(<SentInvites {...props} open sentAt="2027-06-01T10:00:00Z" disclosure />);
    await userEvent.click(screen.getByRole("button", { name: "Inviti mandati" }));
    await screen.findByText(/^Mandato il 1 giugno/);
    expect(screen.getByRole("button", { name: "Inviti mandati" })).toBeTruthy();
  });

  it("only opened by a download, never sent: it says so and never Mandato (REV3-7)", async () => {
    read.mockResolvedValue(page([]));
    render(<SentInvites {...props} open />);
    expect(
      await screen.findByText(
        "Non hai ancora mandato nessun invito a questa persona, ma il link apre già l'invito: per chiuderlo usa Nuovo link.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/^Mandato il/)).toBeNull();
  });

  it("a send or an undo reads it again", async () => {
    read.mockResolvedValue(page([COPY]));
    const { rerender } = render(<SentInvites {...props} />);
    await row(/per Anna/);
    read.mockResolvedValue(page([]));
    rerender(<SentInvites {...props} version="" />);
    expect(await screen.findByText(/Non hai ancora mandato/)).toBeTruthy();
  });
});

describe("Com'era", () => {
  const open = async (item: SentInvite, disclosure = false) => {
    read.mockResolvedValue(page([item]));
    render(<SentInvites {...props} disclosure={disclosure} />);
    if (disclosure) await userEvent.click(screen.getByRole("button", { name: "Inviti mandati" }));
    await userEvent.click(await row(/^14 giugno/));
    return within(screen.getByTestId("sent-invite"));
  };

  it("the banner, the invitation of then, its text without the link; back to the row it came from", async () => {
    const view = await open(COPY);
    expect(document.activeElement?.textContent).toBe("Com'era");
    expect(view.getByText("Così è partito il 14 giugno. Non contiene il link.")).toBeTruthy();
    expect(view.getByTestId("invite-preview").textContent).toContain("12 settembre 2027");
    expect(view.getByText(/Ciao Anna, Luca e Sofia!/).textContent).toBe("Ciao Anna, Luca e Sofia!\n[link]");
    expect(view.getByRole("button", { name: "Rivedi" })).toBeTruthy();
    expect(player.created).toBe(1);
    await userEvent.click(view.getByRole("button", { name: "Torna all'elenco" }));
    expect(player.disposed).toBe(1);
    const back = await row(/^14 giugno/);
    await waitFor(() => expect(document.activeElement).toBe(back));
  });

  it("in the sending sheet, and with reduced motion, the card is still until Rivedi", async () => {
    const view = await open(COPY, true);
    expect(player.created).toBe(0);
    await userEvent.click(view.getByRole("button", { name: "Rivedi" }));
    expect(player.created).toBe(1);
    cleanup();
    Object.assign(player, { created: 0, motion: "reduced" });
    await open(COPY);
    expect(player.created).toBe(0);
  });

  it("only the message: it says so, with the text and no drawing", async () => {
    const view = await open(copy({ channel: "message" }));
    expect(view.getByText("Hai mandato solo il messaggio")).toBeTruthy();
    expect(view.queryByTestId("invite-preview")).toBeNull();
    expect(view.getByText(/Ciao Anna/)).toBeTruthy();
  });

  it("only the link (Copia link): it says that, with no empty message and no placeholder", async () => {
    const view = await open(copy({ channel: "message", message: "{link}" }));
    expect(view.getByText("Così è partito il 14 giugno. Qui il link non si vede.")).toBeTruthy();
    expect(view.getByText("Hai mandato solo il link, senza messaggio.")).toBeTruthy();
    expect(view.queryByText("Hai mandato solo il messaggio")).toBeNull();
    expect(view.queryByText("Messaggio")).toBeNull();
    expect(view.queryByText(/\[link\]/)).toBeNull();
  });

  describe("an email (AC18)", () => {
    const mail = (email: Partial<SentInvite["email"]> = {}, people = [{ ...sent("Anna"), address: "anna@example.test" }, sent("Luca")]) =>
      copy({
        channel: "email",
        email: { service: "gmail", status: "sent", reason: null, subject: "Aggiornato: {sposi}: l'invito per {nomi}", ...email },
        message: "Ciao {nomi}, tocca il pulsante.",
        people: [...people, { ...sent("Leo"), part: "party" }],
      });

    it("the row says email, where it went, and names only who is on that card", async () => {
      read.mockResolvedValue(page([mail(), copy({ id: "c2" })]));
      render(<SentInvites {...props} />);
      await row("14 giugno, 18.40 · Email a anna@example.test · per Anna e Luca · da Jolanda");
      await row("14 giugno, 18.40 · Chat · per Anna, Luca e Sofia · da Jolanda");
    });

    it("Com'era: address, subject and text as they left, with the animation", async () => {
      const view = await open(mail());
      expect(view.getByText("Così è partito il 14 giugno. Non contiene il link.")).toBeTruthy();
      expect(view.getByText("anna@example.test")).toBeTruthy();
      expect(view.getByText("Aggiornato: Jolanda e Tito: l'invito per Anna e Luca")).toBeTruthy();
      expect(view.getByText("Ciao Anna e Luca, tocca il pulsante.")).toBeTruthy();
      expect(view.getByTestId("invite-preview").textContent).toContain("Anna e Luca");
    });

    it.each([
      [{ status: "uncertain", reason: "interrupted" } as const, "Non sappiamo se è partita"],
      [{ status: "failed", reason: "address" } as const, "Non partita: L'indirizzo non esiste o non riceve email"],
    ])("one that perhaps never left says so, in the list and inside", async (email, words) => {
      const view = await open(mail(email));
      expect(view.getByText(`Era così il 14 giugno. ${words}. Non contiene il link.`)).toBeTruthy();
      expect(view.queryByText(/Così è partito/)).toBeNull();
      await userEvent.click(view.getByRole("button", { name: "Torna all'elenco" }));
      expect((await row(/^14 giugno/)).textContent).toContain(words);
    });

    it("the person was deleted for good: no address is left to show", async () => {
      read.mockResolvedValue(page([mail({}, [sent(null), sent("Luca")])]));
      render(<SentInvites {...props} />);
      await row("14 giugno, 18.40 · Email · per 1 persona eliminata e Luca · da Jolanda");
    });
  });

  it("a person deleted for good, and the text that went away with them", async () => {
    const view = await open(copy({ people: [sent("Anna"), sent(null)], message: null }));
    expect(view.getByText("Il testo non c'è più: conteneva il nome di una persona eliminata.")).toBeTruthy();
    expect(view.getByTestId("invite-preview").textContent).toContain("1 persona eliminata");
  });
});

describe("SentInvitesSheet", () => {
  it("title, names, the list already open; closing gives the focus back", async () => {
    read.mockResolvedValue(page([COPY]));
    const onOpenChange = vi.fn();
    render(<SentInvitesSheet {...props} firstNames={["Anna", "Luca"]} returnLabels={[]} onOpenChange={onOpenChange} />);
    const dialog = within(screen.getByRole("dialog", { name: "Inviti mandati" }));
    expect(dialog.getByText("Anna e Luca")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Inviti mandati");
    await dialog.findByRole("button", { name: /per Anna, Luca e Sofia/ });
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
