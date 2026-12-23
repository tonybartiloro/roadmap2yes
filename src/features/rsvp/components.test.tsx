// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/invitati" }));

vi.mock("sonner", async () => {
  const actual = await vi.importActual<typeof import("sonner")>("sonner");
  const toast = Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() });
  return { ...actual, toast };
});

const actions = vi.hoisted(() => ({
  createLinksAction: vi.fn(),
  getLinkUrlAction: vi.fn(),
  rotateLinkAction: vi.fn(),
  revokeLinkAction: vi.fn(),
  markSharedAction: vi.fn(),
  unmarkSharedAction: vi.fn(),
  setGroupModeAction: vi.fn(),
  setSplitAction: vi.fn(),
  setNameOrderAction: vi.fn(),
}));
vi.mock("./actions", () => actions);

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import { toast } from "sonner";
import { changeImpactText, GroupModeDialog } from "./GroupModeDialog";
import { LinkSheet } from "./LinkSheet";
import { SHARE_BACK_MS, SHARE_OPEN_MS } from "@/features/invites/files/share";
import { QueueSheet } from "./QueueSheet";
import type { LinkState, Recipient, RsvpLink, RsvpSnapshot } from "./view";

const UNKNOWN =
  "Non so se è partito: il telefono non me l'ha detto. Se non lo vedi nella chat, mandalo pure di nuovo.";
/** A phone that never answers by itself: each share is ended by hand. */
function silentPhone() {
  const shares: { resolve: () => void; reject: (reason: unknown) => void }[] = [];
  const share = vi.fn(
    () => new Promise<void>((resolve, reject) => shares.push({ resolve, reject })),
  );
  Object.defineProperty(navigator, "share", { value: share, configurable: true });
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const end = (n: number) => act(async () => shares[n]!.resolve());
  const cancel = (n: number) =>
    act(async () => shares[n]!.reject(new DOMException("cancelled", "AbortError")));
  return { wait, end, cancel };
}
const ok = <T,>(data: T) => ({ ok: true as const, data });
const URL_ = "https://example.test/rsvp/abc";
const GROUP_ID = "00000000-0000-4000-8000-000000000001";
const LINK_ID = "00000000-0000-4000-8000-000000000002";
const recipient: Recipient = {
  kind: "group",
  id: GROUP_ID,
  name: "Famiglia Rossi",
  memberIds: ["a", "b"],
};
const link: RsvpLink = {
  id: LINK_ID,
  groupId: GROUP_ID,
  guestId: null,
  working: true,
  revokedAt: null,
  sharedAt: null,
  createdAt: "2027-01-01T00:00:00Z",
};
const PREVIOUS = { shared_at: null, shared_by: null, people: [] };

function sheetProps(extra: Partial<React.ComponentProps<typeof LinkSheet>> = {}) {
  const props: React.ComponentProps<typeof LinkSheet> = {
    recipient,
    link,
    state: { kind: "to_share" } satisfies LinkState,
    expiresOn: "2027-10-03",
    dateChosen: true,
    firstNames: ["Mario", "Luca"],
    couple: ["Anna", "Marco"],
    canWrite: true,
    onOpenChange: vi.fn(),
    ...extra,
  };
  return props;
}
function sheet(extra: Partial<React.ComponentProps<typeof LinkSheet>> = {}) {
  return render(<LinkSheet {...sheetProps(extra)} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  actions.getLinkUrlAction.mockResolvedValue(ok({ url: URL_ }));
  actions.markSharedAction.mockResolvedValue(ok({ previous: PREVIOUS }));
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
  Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
  delete (navigator as unknown as Record<string, unknown>)["share"];
});
afterEach(cleanup);

describe("LinkSheet", () => {
  it("shows state and expiry, and loads the URL on open (AC1)", async () => {
    sheet();
    expect(screen.getByText(/Link di Famiglia Rossi/)).toBeTruthy();
    expect(screen.getByText(/Da condividere\. Scade il 3 ottobre 2027/)).toBeTruthy();
    const box = (await screen.findByLabelText("Messaggio")) as HTMLTextAreaElement;
    expect(box.value).toContain("Ciao Mario e Luca!");
    expect(box.value).toContain(URL_);
  });

  it("says the link does not expire while the date is not chosen, and warns (BR8)", async () => {
    sheet({ expiresOn: null, dateChosen: false });
    expect(screen.getByText(/Non scade finché non scegli la data/)).toBeTruthy();
    expect(screen.getByText(/Data da confermare/)).toBeTruthy();
    await screen.findByLabelText("Messaggio");
  });

  it("with no link offers only Crea link, and creates it", async () => {
    actions.createLinksAction.mockResolvedValue(ok({ created: 1 }));
    sheet({ link: null, state: { kind: "none" } });
    expect(screen.queryByText("Copia link")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Crea link" }));
    expect(actions.createLinksAction).toHaveBeenCalledWith({ targets: [{ groupId: GROUP_ID }] });
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
  });

  it("after the expiry there is no Crea link and no Nuovo link, and one wording only (AC12)", () => {
    sheet({ link: null, state: { kind: "expired", on: "2027-10-03" } });
    expect(
      screen.getByText(
        "Scaduto il 3 ottobre 2027. Se sposti la data, i link tornano a funzionare da soli.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Scade il/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Crea/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nuovo link" })).toBeNull();
    expect(actions.getLinkUrlAction).not.toHaveBeenCalled();
  });

  it("copy marks as shared with an Annulla INSIDE the sheet, not a toast (DES-45)", async () => {
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Copia link" }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(URL_);
    await waitFor(() => expect(actions.markSharedAction).toHaveBeenCalledWith({ linkId: LINK_ID }));
    const status = await screen.findByText(/Link copiato · Condiviso il \d+ \w+/);
    expect(vi.mocked(toast)).not.toHaveBeenCalled();
    actions.unmarkSharedAction.mockResolvedValue(ok({ linkId: LINK_ID }));
    nav.refresh.mockClear();
    const undo = within(status.parentElement!).getByRole("button", { name: "Annulla" });
    expect(undo.className).toContain("min-h-11");
    await userEvent.click(undo);
    expect(actions.unmarkSharedAction).toHaveBeenCalledWith({
      linkId: LINK_ID,
      previous: PREVIOUS,
    });
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(screen.queryByText(/Link copiato · Condiviso/)).toBeNull();
  });

  it("closing the sheet inside the window hands Annulla to a toast for the time left", async () => {
    const view = sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Copia link" }));
    await screen.findByText(/Link copiato · Condiviso il/);
    view.unmount();
    const [message, options] = vi.mocked(toast).mock.calls.at(-1) as unknown as [
      string,
      { duration: number; action: { label: string; onClick: () => void } },
    ];
    expect(message).toMatch(/Link copiato · Condiviso il/);
    expect(options.action.label).toBe("Annulla");
    expect(options.duration).toBeGreaterThan(8000);
  });

  it("a failed 'Condiviso' write says so in the sheet (no toast under the overlay)", async () => {
    actions.markSharedAction.mockResolvedValue({ ok: false, code: "x", message: "no" });
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Copia link" }));
    expect(await screen.findByText(/segnare il link come condiviso/)).toBeTruthy();
    expect(screen.queryByText(/Condiviso il/)).toBeNull();
  });

  it("the edited message is what WhatsApp and Condividi carry", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    sheet();
    const box = await screen.findByLabelText("Messaggio");
    await userEvent.clear(box);
    await userEvent.type(box, "Ciao! {Enter}Eccoci");
    const a = screen.getByRole("link", { name: "WhatsApp" }) as HTMLAnchorElement;
    expect(decodeURIComponent(a.href)).toContain("Eccoci");
    await userEvent.click(screen.getByRole("button", { name: "Condividi" }));
    expect(share).toHaveBeenCalledWith({ text: expect.stringContaining("Eccoci") });
  });

  it("an answer for a link that is no longer the current one is ignored (race)", async () => {
    let resolveOld: (v: unknown) => void = () => {};
    actions.getLinkUrlAction.mockImplementation(({ linkId }: { linkId: string }) =>
      linkId === LINK_ID
        ? new Promise((resolve) => (resolveOld = resolve))
        : Promise.resolve(ok({ url: "https://example.test/rsvp/new" })),
    );
    const view = sheet();
    view.rerender(<LinkSheet {...sheetProps({ link: { ...link, id: "other-link" } })} />);
    expect(((await screen.findByLabelText("Messaggio")) as HTMLTextAreaElement).value).toContain(
      "rsvp/new",
    );
    resolveOld(ok({ url: URL_ }));
    await Promise.resolve();
    expect(
      ((await screen.findByLabelText("Messaggio")) as HTMLTextAreaElement).value,
    ).not.toContain(URL_);
  });

  it("the dialog has an accessible name, from its own title (DES-59)", async () => {
    sheet();
    const dialog = await screen.findByRole("dialog", { name: "Link di Famiglia Rossi" });
    const labelledBy = dialog.getAttribute("aria-labelledby");
    expect(labelledBy && document.getElementById(labelledBy)?.textContent).toBe(
      "Link di Famiglia Rossi",
    );
  });

  it.each([
    ["Revoca link", "Revoca", "revokeLinkAction"],
    ["Nuovo link", "Crea nuovo link", "rotateLinkAction"],
  ] as const)(
    "%s drops the pending Annulla so it cannot act on a dead link (DES-60)",
    async (open, confirmName, action) => {
      actions[action].mockResolvedValue(ok({ linkId: LINK_ID }));
      sheet();
      await userEvent.click(await screen.findByRole("button", { name: "Copia link" }));
      await screen.findByText(/Link copiato · Condiviso il/);
      await userEvent.click(screen.getByRole("button", { name: open }));
      await userEvent.click(screen.getByRole("button", { name: confirmName }));
      await waitFor(() => expect(actions[action]).toHaveBeenCalled());
      await waitFor(() => expect(screen.queryByText(/Link copiato · Condiviso/)).toBeNull());
      expect(screen.queryByRole("button", { name: "Annulla" })).toBeNull();
      expect(actions.unmarkSharedAction).not.toHaveBeenCalled();
    },
  );

  it("starts with the focus on the title, not on 'Nuovo link' (DES-46)", async () => {
    sheet();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: /Link di/ })),
    );
  });

  it("a refused clipboard shows the URL and never marks as shared", async () => {
    vi.mocked(navigator.clipboard.writeText).mockRejectedValue(new Error("denied"));
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Copia link" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect((screen.getByLabelText("Indirizzo del link") as HTMLInputElement).value).toBe(URL_);
    expect(actions.markSharedAction).not.toHaveBeenCalled();
  });

  it("Condividi only exists with navigator.share; AbortError does not mark", async () => {
    sheet();
    await screen.findByRole("button", { name: "Copia link" });
    expect(screen.queryByRole("button", { name: "Condividi" })).toBeNull();
    cleanup();
    const share = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("cancelled", "AbortError"))
      .mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    sheet();
    const button = await screen.findByRole("button", { name: "Condividi" });
    await userEvent.click(button);
    expect(actions.markSharedAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(button);
    await waitFor(() => expect(actions.markSharedAction).toHaveBeenCalledTimes(1));
  });

  describe("a plain Condividi that never answers (REV4-16)", () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });
    const shareButton = () => screen.findByRole("button", { name: "Condividi" });
    const tapShare = async () => {
      const share = await shareButton();
      act(() => share.click());
    };
    const marks = () => actions.markSharedAction.mock.calls.length;

    it("the page never hidden: the buttons come back, nothing is written, and it is said", async () => {
      const phone = silentPhone();
      sheet();
      await tapShare();
      await phone.wait(SHARE_OPEN_MS - 100);
      expect((await shareButton()).getAttribute("aria-disabled")).toBe("true");
      await phone.wait(100);
      expect((await shareButton()).getAttribute("aria-disabled")).toBeNull();
      expect(screen.getByText(UNKNOWN)).toBeTruthy();
      expect(screen.queryByText(/Condiviso il/)).toBeNull();
      expect(marks()).toBe(0);
      await phone.cancel(0);
      expect(marks()).toBe(0);
      expect(screen.queryByText(/Condiviso il/)).toBeNull();
    });

    it("away and back for 4 seconds: the same; completed late, the mark is written as always", async () => {
      const phone = silentPhone();
      let hidden = false;
      vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
      sheet();
      await tapShare();
      for (hidden of [true, false]) document.dispatchEvent(new Event("visibilitychange"));
      await phone.wait(SHARE_BACK_MS);
      expect(screen.getByText(UNKNOWN)).toBeTruthy();
      expect(marks()).toBe(0);
      await phone.end(0);
      expect(marks()).toBe(1);
      expect(await screen.findByText(/^Link condiviso · Condiviso il/)).toBeTruthy();
      expect(screen.queryByText(UNKNOWN)).toBeNull();
    });

    it("the first completes while a second is open: the second decides, and one mark at most is written", async () => {
      const phone = silentPhone();
      sheet();
      await tapShare();
      await phone.wait(SHARE_OPEN_MS);
      await tapShare();
      expect(screen.queryByText(UNKNOWN)).toBeNull();
      await phone.end(0);
      expect(marks()).toBe(0);
      expect((await shareButton()).getAttribute("aria-disabled")).toBe("true"); // still the second's
      await phone.end(1);
      expect(marks()).toBe(1);
      expect(await screen.findByText(/^Link condiviso · Condiviso il/)).toBeTruthy();
    });

    it("the second is cancelled: the first, which did leave, is marked", async () => {
      const phone = silentPhone();
      sheet();
      await tapShare();
      await phone.wait(SHARE_OPEN_MS);
      await tapShare();
      await phone.end(0);
      await phone.cancel(1);
      expect(marks()).toBe(1);
    });

    it("sent again by Copia link meanwhile: the late answer writes nothing more", async () => {
      const phone = silentPhone();
      sheet();
      await tapShare();
      await phone.wait(SHARE_OPEN_MS);
      act(() => screen.getByRole("button", { name: "Copia link" }).click());
      expect(await screen.findByText(/^Link copiato · Condiviso il/)).toBeTruthy();
      await phone.end(0);
      expect(marks()).toBe(1);
      expect(screen.getByText(/^Link copiato · Condiviso il/)).toBeTruthy();
    });
  });

  it("WhatsApp is a plain wa.me anchor and marks as shared", async () => {
    sheet();
    const a = (await screen.findByRole("link", { name: "WhatsApp" })) as HTMLAnchorElement;
    expect(a.href.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(a.href)).toContain(URL_);
    a.addEventListener("click", (e) => e.preventDefault());
    await userEvent.click(a);
    await waitFor(() => expect(actions.markSharedAction).toHaveBeenCalled());
  });

  it("a hash mismatch says it must be regenerated, keeps Nuovo link and has no Riprova (REV-24)", async () => {
    actions.getLinkUrlAction.mockResolvedValue({ ok: false, code: "stale", message: "x" });
    sheet();
    expect(await screen.findByText(/Questo link va rigenerato\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Nuovo link" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Riprova" })).toBeNull();
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it.each(["link_not_found", "link_not_working"])(
    "%s means the screen is out of date: its own message, a refresh, no Riprova",
    async (code) => {
      actions.getLinkUrlAction.mockResolvedValue({
        ok: false,
        code,
        message: "Nel frattempo qualcosa è cambiato.",
      });
      sheet();
      expect(await screen.findByText("Nel frattempo qualcosa è cambiato.")).toBeTruthy();
      expect(screen.queryByText(/va rigenerato/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Riprova" })).toBeNull();
      expect(nav.refresh).toHaveBeenCalled();
    },
  );

  it("an offline read of the URL is a readable error with Riprova", async () => {
    actions.getLinkUrlAction.mockRejectedValueOnce(new Error("network"));
    sheet();
    expect(await screen.findByText(/Non sono riuscito a creare il link/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Riprova" })).toBeTruthy();
  });

  it("'Da rimandare' uses one cause-neutral line and 'Crea un nuovo link' also on reopen (D8)", () => {
    sheet({
      link: null,
      hadLink: true,
      state: { kind: "resend", guestIds: ["a"] },
      resendNames: ["Mario Rossi"],
    });
    expect(
      screen.getByText(
        "Il link che avevi mandato non funziona più: mandane uno nuovo. Riguarda Mario Rossi.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/cambiato di gruppo/)).toBeNull();
    expect(screen.getByRole("button", { name: "Crea un nuovo link" })).toBeTruthy();
  });

  it("a failure to read the URL offers Riprova", async () => {
    actions.getLinkUrlAction.mockResolvedValueOnce({
      ok: false,
      code: "secret",
      message: "Non sono riuscito a creare il link. Riprova.",
    });
    sheet();
    expect(await screen.findByText(/Non sono riuscito a creare il link/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(await screen.findByLabelText("Messaggio")).toBeTruthy();
  });

  it("Nuovo link asks first, with the consequence", async () => {
    actions.rotateLinkAction.mockResolvedValue(ok({ linkId: "n" }));
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Nuovo link" }));
    expect(screen.getByText(/Quello vecchio smette di funzionare: dovrai rimandarlo/)).toBeTruthy();
    expect(actions.rotateLinkAction).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Crea nuovo link" }));
    expect(actions.rotateLinkAction).toHaveBeenCalledWith({ linkId: LINK_ID });
  });

  it("after Nuovo link the dead URL is not offered until the new link arrives (REV-123)", async () => {
    actions.rotateLinkAction.mockResolvedValue(ok({ linkId: "n" }));
    const view = sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Nuovo link" }));
    await userEvent.click(screen.getByRole("button", { name: "Crea nuovo link" }));
    await waitFor(() => expect(actions.rotateLinkAction).toHaveBeenCalled());
    // The refresh has not returned: the old link prop is still there.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Copia link" })).toBeNull());
    expect(screen.queryByRole("link", { name: "WhatsApp" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Crea/ })).toBeNull();
    expect(screen.getByRole("status", { name: "Carico il link" })).toBeTruthy();
    actions.getLinkUrlAction.mockResolvedValue(ok({ url: "https://example.test/rsvp/new" }));
    view.rerender(<LinkSheet {...sheetProps({ link: { ...link, id: "new-link" } })} />);
    expect(await screen.findByRole("button", { name: "Copia link" })).toBeTruthy();
    expect(((await screen.findByLabelText("Messaggio")) as HTMLTextAreaElement).value).toContain(
      "rsvp/new",
    );
  });

  it("gives the focus back to the opener when the confirmation closes (DES-51)", async () => {
    sheet();
    const opener = await screen.findByRole("button", { name: "Nuovo link" });
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("Revoca asks first, then Crea un nuovo link takes its place (AC7)", async () => {
    actions.revokeLinkAction.mockResolvedValue(ok({ linkId: LINK_ID }));
    sheet();
    await userEvent.click(await screen.findByRole("button", { name: "Revoca link" }));
    expect(screen.getByText(/Le risposte già date restano/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Revoca" }));
    expect(actions.revokeLinkAction).toHaveBeenCalledWith({ linkId: LINK_ID });
    expect(await screen.findByRole("button", { name: "Crea un nuovo link" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copia link" })).toBeNull();
  });

  it("with a deadline: the line and the sentence in the message; none without (AC9)", async () => {
    const NOW = new Date("2027-06-01T10:00:00Z");
    const view = sheet({ deadline: "2027-06-12", now: NOW });
    expect(screen.getByText("Le risposte si chiudono il 12 giugno.")).toBeTruthy();
    const box = (await screen.findByLabelText("Messaggio")) as HTMLTextAreaElement;
    expect(box.value).toContain("Rispondi da qui entro il 12 giugno, ci vuole un minuto");
    view.unmount();
    sheet({ now: NOW });
    expect(screen.queryByText(/Le risposte si chiudono/)).toBeNull();
    expect(
      ((await screen.findByLabelText("Messaggio")) as HTMLTextAreaElement).value,
    ).not.toContain(" entro ");
  });

  it("deadline today says 'stasera alle 23:59'; past: no line, no sentence", async () => {
    const NOW = new Date("2027-06-01T10:00:00Z");
    const view = sheet({ deadline: "2027-06-01", now: NOW });
    expect(screen.getByText("Le risposte si chiudono stasera alle 23:59.")).toBeTruthy();
    await screen.findByLabelText("Messaggio");
    view.unmount();
    sheet({ deadline: "2027-05-30", now: NOW });
    expect(screen.queryByText(/Le risposte si chiudono/)).toBeNull();
    expect(
      ((await screen.findByLabelText("Messaggio")) as HTMLTextAreaElement).value,
    ).not.toContain(" entro ");
  });

  it("closed: the D9 note instead of the line, and the passed `now` rules, not the clock", async () => {
    // Browser clock is far after the deadline; the passed `now` is before it.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-01-01T10:00:00Z") });
    try {
      sheet({ deadline: "2027-06-12", now: new Date("2027-06-01T10:00:00Z") });
      expect(screen.getByText("Le risposte si chiudono il 12 giugno.")).toBeTruthy();
      cleanup();
      sheet({ deadline: "2027-06-12", closed: true });
      expect(screen.getByRole("note").textContent).toBe(
        "Le risposte sono chiuse: chi apre il link vede solo le risposte.",
      );
      expect(screen.queryByText(/Le risposte si chiudono/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("without write permission the actions are hidden with a text", () => {
    sheet({ canWrite: false });
    expect(screen.getByText("Serve il permesso di modifica.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Nuovo link" })).toBeNull();
    expect(actions.getLinkUrlAction).not.toHaveBeenCalled();
  });
});

describe("GroupModeDialog (AC17)", () => {
  function dialog(
    mode: "together" | "separate" | "custom" = "together",
    impact: { stop: number; needed: number } = { stop: 0, needed: 0 },
  ) {
    const onOpenChange = vi.fn();
    const onChooseSplit = vi.fn();
    const impactOf = vi.fn(() => impact);
    render(
      <GroupModeDialog
        groupId={GROUP_ID}
        groupName="Famiglia Rossi"
        version={3}
        mode={mode}
        impactOf={impactOf}
        onChooseSplit={onChooseSplit}
        onOpenChange={onOpenChange}
      />,
    );
    return { onOpenChange, onChooseSplit, impactOf };
  }
  const radio = (name: string) => screen.getByRole("radio", { name });

  it("offers the three choices, the current one checked and focused, nothing to save yet", async () => {
    dialog("separate");
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("aria-checked"))).toEqual([
      "false",
      "true",
      "false",
    ]);
    expect(radio("Insieme")).toBeTruthy();
    expect(radio("Scegli tu")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(radio("Ognuno per sé")));
    expect((screen.getByRole("button", { name: "Salva" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("saves a change with no link sent at once, with the version the person saw", async () => {
    actions.setSplitAction.mockResolvedValue(ok({ version: 4, splits: [] }));
    const { onOpenChange } = dialog();
    await userEvent.click(radio("Ognuno per sé"));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(actions.setSplitAction).toHaveBeenCalledWith({
      groupId: GROUP_ID,
      version: 3,
      mode: "separate",
    });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("asks first when links already sent stop, with both numbers, and saves on Cambia", async () => {
    actions.setSplitAction.mockResolvedValue(ok({ version: 4, splits: [] }));
    dialog("together", { stop: 2, needed: 4 });
    await userEvent.click(radio("Ognuno per sé"));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(actions.setSplitAction).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Cambiando, 2 link già mandati smettono di funzionare e ne servono 4 nuovi. Le risposte date restano alle persone.",
      ),
    ).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText("Non ora")));
    await userEvent.click(screen.getByRole("button", { name: "Cambia" }));
    expect(actions.setSplitAction).toHaveBeenCalledTimes(1);
  });

  it("Non ora goes back to the choices and saves nothing", async () => {
    dialog("together", { stop: 1, needed: 1 });
    await userEvent.click(radio("Ognuno per sé"));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await userEvent.click(screen.getByRole("button", { name: "Non ora" }));
    expect(radio("Ognuno per sé").getAttribute("aria-checked")).toBe("true");
    expect(actions.setSplitAction).not.toHaveBeenCalled();
  });

  it("words the two numbers in the singular and with nothing to create", () => {
    expect(changeImpactText({ stop: 1, needed: 1 })).toBe(
      "Cambiando, 1 link già mandato smette di funzionare e ne serve 1 nuovo. Le risposte date restano alle persone.",
    );
    expect(changeImpactText({ stop: 3, needed: 0 })).toContain("e non ne servono di nuovi");
  });

  it("Scegli tu hands over to the division and saves nothing here", async () => {
    const { onChooseSplit } = dialog();
    await userEvent.click(radio("Scegli tu"));
    await userEvent.click(screen.getByRole("button", { name: "Dividi il gruppo" }));
    expect(onChooseSplit).toHaveBeenCalledTimes(1);
    expect(actions.setSplitAction).not.toHaveBeenCalled();
  });

  it("a group already divided can open the division again", async () => {
    const { onChooseSplit } = dialog("custom");
    await userEvent.click(screen.getByRole("button", { name: "Dividi il gruppo" }));
    expect(onChooseSplit).toHaveBeenCalledTimes(1);
  });

  it("a network failure is said in words and nothing changes", async () => {
    actions.setSplitAction.mockRejectedValue(new Error("offline"));
    const { onOpenChange } = dialog();
    await userEvent.click(radio("Ognuno per sé"));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByText(/Controlla la connessione/)).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("a partner who wrote first: the message stays, the page reloads, the choice is kept", async () => {
    actions.setSplitAction.mockResolvedValue({
      ok: false,
      code: "group_changed",
      message: "Il tuo partner ha appena cambiato questo gruppo. Ho ricaricato la pagina.",
    });
    const { onOpenChange } = dialog();
    await userEvent.click(radio("Ognuno per sé"));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Il tuo partner ha appena cambiato",
    );
    expect(nav.refresh).toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(radio("Ognuno per sé").getAttribute("aria-checked")).toBe("true");
  });
});

describe("QueueSheet (AC13)", () => {
  const NOW = new Date("2027-06-01T10:00:00Z");
  const group = (id: string, name: string): Recipient => ({
    kind: "group",
    id,
    name,
    memberIds: [`${id}-1`],
  });
  const linkFor = (r: Recipient, extra: Partial<RsvpLink> = {}): RsvpLink => ({
    id: `link-${r.id}`,
    groupId: r.id,
    guestId: null,
    working: true,
    revokedAt: null,
    sharedAt: null,
    createdAt: "2027-01-01T00:00:00Z",
    ...extra,
  });
  const snap = (links: RsvpLink[], extra: Partial<RsvpSnapshot> = {}): RsvpSnapshot => ({
    expiresOn: "2027-10-03",
    links,
    resendGuestIds: [],
    responses: [],
    ...extra,
  });
  const rossi = group("g-rossi", "Famiglia Rossi");
  const bianchi = group("g-bianchi", "Famiglia Bianchi");
  const verdi = group("g-verdi", "Famiglia Verdi");
  const ready = [rossi, bianchi, verdi];
  const readySnap = () => snap(ready.map((r) => linkFor(r)));

  function props(extra: Partial<React.ComponentProps<typeof QueueSheet>> = {}) {
    const p: React.ComponentProps<typeof QueueSheet> = {
      recipients: ready,
      snapshot: readySnap(),
      dateChosen: true,
      couple: ["Anna", "Marco"],
      firstNamesOf: () => ["Mario", "Luca", "Sara", "Eva", "Gigi"],
      now: NOW,
      onOpenChange: vi.fn(),
      ...extra,
    };
    return p;
  }
  const open = (extra: Partial<React.ComponentProps<typeof QueueSheet>> = {}) =>
    render(<QueueSheet {...props(extra)} />);
  const title = (name: string) => screen.getByRole("heading", { name });
  const counter = () => screen.getAllByRole("status")[1]!;
  const whatsapp = () => screen.findByRole("link", { name: "WhatsApp" });

  beforeEach(() => {
    actions.getLinkUrlAction.mockImplementation(async ({ linkId }: { linkId: string }) =>
      ok({ url: `${URL_}/${linkId}` }),
    );
    actions.unmarkSharedAction.mockResolvedValue(ok({ linkId: "x" }));
  });

  it("starts at the first recipient: title in focus, names, M, two separate status regions", async () => {
    open();
    await whatsapp();
    expect(document.activeElement).toBe(title("Famiglia Rossi"));
    expect(screen.getByText("Mario, Luca e altre 3 persone")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(2);
    expect(counter().textContent).toBe("Ne restano 3 su 3");
    // the next URL is loaded ahead, the one after is not
    expect(actions.getLinkUrlAction).toHaveBeenCalledWith({ linkId: "link-g-rossi" });
    expect(actions.getLinkUrlAction).toHaveBeenCalledWith({ linkId: "link-g-bianchi" });
    expect(actions.getLinkUrlAction).not.toHaveBeenCalledWith({ linkId: "link-g-verdi" });
  });

  it("WhatsApp is first in the tab order, then Copia link, then Salta", async () => {
    open();
    await whatsapp();
    const names = screen
      .getAllByRole("button")
      .concat(screen.getAllByRole("link"))
      .filter((el) => ["WhatsApp", "Copia link", "Salta"].includes(el.textContent ?? ""))
      .sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1))
      .map((el) => el.textContent);
    expect(names).toEqual(["WhatsApp", "Copia link", "Salta"]);
  });

  describe("deadline (AC9, AC10, D9)", () => {
    const sent = async () =>
      decodeURIComponent(((await whatsapp()) as HTMLAnchorElement).href.split("?text=")[1]!);
    const withDeadline = (on: string, extra: Partial<RsvpSnapshot> = {}) =>
      snap(
        ready.map((r) => linkFor(r)),
        { responsesUntil: on, ...extra },
      );

    it("without a deadline: no line, no note, no sentence in the message", async () => {
      open();
      expect(await sent()).not.toContain(" entro ");
      expect(screen.queryByText(/Le risposte si chiudono/)).toBeNull();
      expect(screen.queryByRole("note")).toBeNull();
    });

    it("with a deadline: the line and 'entro il' in the message", async () => {
      open({ snapshot: withDeadline("2027-06-12") });
      expect(await sent()).toContain(
        "sapere se ci sarete. Rispondi da qui entro il 12 giugno, ci vuole un minuto",
      );
      expect(screen.getByText("Le risposte si chiudono il 12 giugno.")).toBeTruthy();
    });

    it("today: 'stasera alle 23:59'", async () => {
      open({ snapshot: withDeadline("2027-06-01") });
      await whatsapp();
      expect(screen.getByText("Le risposte si chiudono stasera alle 23:59.")).toBeTruthy();
      expect(await sent()).toContain("Rispondi da qui entro il 1 giugno, ci vuole");
    });

    it("closed: the D9 note, the queue still works, no promise in the message", async () => {
      open({ snapshot: withDeadline("2027-05-30", { deadlineClosed: true }) });
      const message = await sent();
      expect(message).not.toContain(" entro ");
      const note = screen.getByRole("note");
      expect(note.textContent).toBe(
        "Le risposte sono chiuse: chi apre il link vede solo le risposte.",
      );
      expect(screen.queryByText(/Le risposte si chiudono/)).toBeNull();
      await userEvent.click(await whatsapp());
      expect(await screen.findByText("Appena segnato: Famiglia Rossi")).toBeTruthy();
    });
  });

  it("a mark advances, keeps M, shows 'Appena segnato' and moves the focus (D12)", async () => {
    open();
    await userEvent.click(await whatsapp());
    expect(await screen.findByText("Appena segnato: Famiglia Rossi")).toBeTruthy();
    expect(actions.markSharedAction).toHaveBeenCalledWith({ linkId: "link-g-rossi" });
    expect(nav.refresh).toHaveBeenCalled();
    expect(counter().textContent).toBe("Ne restano 2 su 3");
    expect(document.activeElement).toBe(title("Famiglia Bianchi"));
    await waitFor(() =>
      expect(actions.getLinkUrlAction).toHaveBeenCalledWith({ linkId: "link-g-verdi" }),
    );
  });

  it("the strip survives the refresh (the recipient is now 'Condiviso') and has no timer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const view = open();
      await userEvent.click(await whatsapp());
      await screen.findByText("Appena segnato: Famiglia Rossi");
      const refreshed = snap([
        linkFor(rossi, { sharedAt: "2027-06-01T10:00:00Z" }),
        linkFor(bianchi),
        linkFor(verdi),
      ]);
      view.rerender(<QueueSheet {...props({ snapshot: refreshed })} />);
      vi.advanceTimersByTime(60_000);
      expect(screen.getByText("Appena segnato: Famiglia Rossi")).toBeTruthy();
      expect(counter().textContent).toBe("Ne restano 2 su 3"); // M and N come from the list
      expect(title("Famiglia Bianchi")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("Annulla takes the mark back and returns to that recipient, focus on the title", async () => {
    const view = open();
    await userEvent.click(await whatsapp());
    await userEvent.click(await screen.findByRole("button", { name: "Annulla" }));
    expect(actions.unmarkSharedAction).toHaveBeenCalledWith({
      linkId: "link-g-rossi",
      previous: PREVIOUS,
    });
    await waitFor(() => expect(document.activeElement).toBe(title("Famiglia Rossi")));
    expect(counter().textContent).toBe("Ne restano 3 su 3");
    expect(screen.queryByText(/Appena segnato/)).toBeNull();
    // the stale snapshot still says "Condiviso": the recipient is not skipped for that
    view.rerender(
      <QueueSheet
        {...props({
          snapshot: snap([
            linkFor(rossi, { sharedAt: "2027-06-01T10:00:00Z" }),
            linkFor(bianchi),
            linkFor(verdi),
          ]),
        })}
      />,
    );
    expect(title("Famiglia Rossi")).toBeTruthy();
    expect(screen.queryByText(/l'ho saltato/)).toBeNull();
  });

  it("while the mark is on its way the three wait, in sight; Salta still works (QA5-1)", async () => {
    let answer!: (value: unknown) => void;
    actions.markSharedAction.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    open();
    await userEvent.click(await whatsapp());
    expect((await whatsapp()).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Un attimo…")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Copia link" }));
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Salta" }));
    expect(title("Famiglia Bianchi")).toBeTruthy();
    expect((await whatsapp()).getAttribute("aria-disabled")).toBeNull();
    await act(async () => answer(ok({ previous: PREVIOUS })));
  });

  describe("a plain Condividi that never answers (REV4-16)", () => {
    afterEach(() => vi.useRealTimers());
    const tapShare = async () => {
      const share = await screen.findByRole("button", { name: "Condividi" });
      act(() => share.click());
    };

    it("nothing is marked and the queue stays; completed late, it is marked and goes on", async () => {
      const phone = silentPhone();
      open();
      await tapShare();
      await phone.wait(SHARE_OPEN_MS);
      expect(screen.getByText(UNKNOWN)).toBeTruthy();
      expect(title("Famiglia Rossi")).toBeTruthy();
      expect((await whatsapp()).getAttribute("aria-disabled")).toBeNull();
      expect(actions.markSharedAction).not.toHaveBeenCalled();
      await phone.end(0);
      expect(actions.markSharedAction).toHaveBeenCalledExactlyOnceWith({ linkId: "link-g-rossi" });
      expect(await screen.findByText("Appena segnato: Famiglia Rossi")).toBeTruthy();
    });

    it("skipped, with the share of the next one open: each answer marks its own link", async () => {
      const phone = silentPhone();
      open();
      await tapShare();
      await phone.wait(SHARE_OPEN_MS);
      act(() => screen.getByRole("button", { name: "Salta" }).click());
      expect(title("Famiglia Bianchi")).toBeTruthy();
      expect(screen.queryByText(UNKNOWN)).toBeNull(); // it was about the one before
      await tapShare();
      await phone.end(0);
      expect(actions.markSharedAction).toHaveBeenCalledExactlyOnceWith({ linkId: "link-g-rossi" });
      expect(title("Famiglia Bianchi")).toBeTruthy();
      expect((await whatsapp()).getAttribute("aria-disabled")).toBe("true"); // still open
      await phone.end(1);
      expect(actions.markSharedAction).toHaveBeenLastCalledWith({ linkId: "link-g-bianchi" });
      expect(title("Famiglia Verdi")).toBeTruthy();
    });

    it("the same person twice: one mark, whichever answers first", async () => {
      const phone = silentPhone();
      open();
      await tapShare();
      await phone.wait(SHARE_OPEN_MS);
      await tapShare();
      await phone.end(0);
      expect(actions.markSharedAction).not.toHaveBeenCalled();
      await phone.end(1);
      expect(actions.markSharedAction).toHaveBeenCalledTimes(1);
      expect(title("Famiglia Bianchi")).toBeTruthy();
    });
  });

  it("Annulla shows that it waits, and asks once", async () => {
    let answer!: (value: unknown) => void;
    actions.unmarkSharedAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    open();
    await userEvent.click(await whatsapp());
    await userEvent.click(await screen.findByRole("button", { name: "Annulla" }));
    const waiting = screen.getByRole<HTMLButtonElement>("button", { name: "Un attimo…" });
    expect(waiting.disabled).toBe(true);
    await act(async () => answer(ok({ linkId: "x" })));
    expect(title("Famiglia Rossi")).toBeTruthy();
  });

  it("Salta keeps the state and announces the same count; the skipped ones come back after the end", async () => {
    open();
    await whatsapp();
    await userEvent.click(screen.getByRole("button", { name: "Salta" }));
    expect(counter().textContent).toBe("Ne restano 3 su 3");
    expect(document.activeElement).toBe(title("Famiglia Bianchi"));
    expect(actions.markSharedAction).not.toHaveBeenCalled();
    await userEvent.click(await whatsapp()); // Bianchi marked
    await userEvent.click(await screen.findByRole("button", { name: "Salta" })); // Verdi skipped
    const end = await screen.findByRole("heading", { name: "Ne restano 2 che hai saltato" });
    expect(document.activeElement).toBe(end);
    expect(screen.getAllByRole("button", { name: "Chiudi" }).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: "Ricomincia dai saltati" }));
    expect(document.activeElement).toBe(title("Famiglia Rossi"));
    expect(counter().textContent).toBe("Ne restano 2 su 3");
    await userEvent.click(await whatsapp());
    await userEvent.click(await whatsapp());
    expect(await screen.findByRole("heading", { name: "Hai mandato tutti i link" })).toBeTruthy();
  });

  describe("end of the list with dropped recipients (REV-23)", () => {
    const gone = { ok: false, code: "link_not_working", message: "" };

    it("one dropped: 'Fatto' and the singular line", async () => {
      actions.markSharedAction.mockResolvedValue(gone);
      open({ recipients: [rossi], snapshot: snap([linkFor(rossi)]) });
      await userEvent.click(await whatsapp());
      expect(await screen.findByRole("heading", { name: "Fatto" })).toBeTruthy();
      expect(
        screen.getByText(
          "1 non si è potuto mandare: il suo link non funziona più o era già condiviso.",
        ),
      ).toBeTruthy();
      expect(screen.queryByRole("heading", { name: "Hai mandato tutti i link" })).toBeNull();
    });

    it("several dropped: the plural line", async () => {
      actions.markSharedAction.mockResolvedValue(gone);
      open({
        recipients: [rossi, bianchi],
        snapshot: snap([linkFor(rossi), linkFor(bianchi)]),
      });
      await userEvent.click(await whatsapp());
      await userEvent.click(await whatsapp());
      expect(await screen.findByRole("heading", { name: "Fatto" })).toBeTruthy();
      expect(
        screen.getByText(
          "2 non si sono potuti mandare: il loro link non funziona più o era già condiviso.",
        ),
      ).toBeTruthy();
    });

    it("the line also follows 'Ne resta 1 che hai saltato'", async () => {
      actions.markSharedAction
        .mockResolvedValueOnce(gone)
        .mockResolvedValue(ok({ previous: PREVIOUS }));
      open({
        recipients: [rossi, bianchi],
        snapshot: snap([linkFor(rossi), linkFor(bianchi)]),
      });
      await whatsapp();
      await userEvent.click(screen.getByRole("button", { name: "Salta" })); // Rossi skipped
      await userEvent.click(await whatsapp()); // Bianchi: dropped
      expect(
        await screen.findByRole("heading", { name: "Ne resta 1 che hai saltato" }),
      ).toBeTruthy();
      expect(screen.getByText(/^1 non si è potuto mandare:/)).toBeTruthy();
    });
  });

  it("a failed mark does not advance and says so", async () => {
    actions.markSharedAction.mockResolvedValue({ ok: false, code: "x", message: "no" });
    open();
    await userEvent.click(await whatsapp());
    expect(
      await screen.findByText("Non sono riuscito a segnare il link come condiviso. Riprova."),
    ).toBeTruthy();
    expect(title("Famiglia Rossi")).toBeTruthy();
    expect(counter().textContent).toBe("Ne restano 3 su 3");
  });

  it("a link that stopped working is skipped with a status message (BR10)", async () => {
    actions.markSharedAction.mockResolvedValue({
      ok: false,
      code: "link_not_working",
      message: "",
    });
    open();
    await userEvent.click(await whatsapp());
    expect(
      await screen.findByText("Il link di Famiglia Rossi non funziona più: l'ho saltato."),
    ).toBeTruthy();
    expect(counter().textContent).toContain("Ne restano 2 su 3");
    expect(nav.refresh).toHaveBeenCalled();
    expect(title("Famiglia Bianchi")).toBeTruthy();
  });

  it("the server state of the current recipient wins: not 'Da condividere' any more = skipped", async () => {
    const view = open();
    await whatsapp();
    view.rerender(
      <QueueSheet
        {...props({
          snapshot: snap([linkFor(rossi, { working: false }), linkFor(bianchi), linkFor(verdi)]),
        })}
      />,
    );
    expect(await screen.findByText(/Il link di Famiglia Rossi non funziona più/)).toBeTruthy();
    expect(title("Famiglia Bianchi")).toBeTruthy();
  });

  it("a URL that cannot be prepared has Riprova and Salta, as an alert", async () => {
    actions.getLinkUrlAction.mockResolvedValueOnce({ ok: false, code: "network", message: "x" });
    open();
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Non riesco a preparare il link di Famiglia Rossi.",
    );
    expect(screen.getByRole("button", { name: "Salta" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(await whatsapp()).toBeTruthy();
  });

  it("the edited message is for ONE recipient and resets on the next", async () => {
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Modifica il messaggio" }));
    const box = (await screen.findByLabelText("Messaggio")) as HTMLTextAreaElement;
    await userEvent.clear(box);
    await userEvent.type(box, "Ciao a voi");
    const href = ((await whatsapp()) as HTMLAnchorElement).href;
    expect(decodeURIComponent(href)).toContain("Ciao a voi");
    await userEvent.click(screen.getByRole("button", { name: "Salta" }));
    expect(screen.queryByLabelText("Messaggio")).toBeNull();
    expect(screen.getByRole("button", { name: "Modifica il messaggio" })).toHaveProperty(
      "ariaExpanded",
      "false",
    );
    expect(decodeURIComponent(((await whatsapp()) as HTMLAnchorElement).href)).toContain(
      "Ciao a tutti!",
    );
  });

  it("Copia link copies the URL and marks", async () => {
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Copia link" }));
    await waitFor(() => expect(actions.markSharedAction).toHaveBeenCalledTimes(1));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(`${URL_}/link-g-rossi`);
  });

  describe("step 1 (D11)", () => {
    const withMissing = () => {
      const missing = group("g-neri", "Famiglia Neri");
      const old = group("g-gialli", "Famiglia Gialli");
      return {
        missing,
        old,
        recipients: [rossi, missing, old, bianchi],
        snapshot: snap([linkFor(rossi), linkFor(bianchi)], { resendGuestIds: ["g-gialli-1"] }),
      };
    };

    it("counts who has no working link, 'Da rimandare' included, and offers both exits", async () => {
      const { recipients, snapshot } = withMissing();
      open({ recipients, snapshot, dateChosen: false });
      expect(screen.getByText(/2 destinatari non hanno un link che funziona\./)).toBeTruthy();
      expect(screen.getByText(/1 ne aveva uno che non funziona più\./)).toBeTruthy();
      expect(screen.getByText(/Data da confermare/)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Crea i link mancanti (2)" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Continua con quelli pronti (2)" })).toBeTruthy();
      expect(screen.queryByRole("link", { name: "WhatsApp" })).toBeNull();
    });

    it("Crea i link mancanti creates them, then fixes the list from the refreshed snapshot", async () => {
      const { recipients, snapshot, missing, old } = withMissing();
      actions.createLinksAction.mockResolvedValue(ok({ created: 2 }));
      const view = open({ recipients, snapshot });
      await userEvent.click(screen.getByRole("button", { name: "Crea i link mancanti (2)" }));
      expect(actions.createLinksAction).toHaveBeenCalledWith({
        targets: [{ groupId: missing.id }, { groupId: old.id }],
      });
      expect(nav.refresh).toHaveBeenCalled();
      expect(screen.queryByRole("link", { name: "WhatsApp" })).toBeNull(); // not before the refresh
      view.rerender(
        <QueueSheet
          {...props({
            recipients,
            snapshot: snap(recipients.map((r) => linkFor(r))),
          })}
        />,
      );
      await waitFor(() => expect(document.activeElement).toBe(title("Famiglia Rossi")));
      expect(counter().textContent).toBe("Ne restano 4 su 4");
      await userEvent.click(await screen.findByRole("button", { name: "Salta" }));
      await userEvent.click(await screen.findByRole("button", { name: "Salta" }));
      expect(screen.getByText("Link nuovo: il vecchio non funziona più.")).toBeTruthy();
    });

    it("an error stays in the step with Riprova", async () => {
      const { recipients, snapshot } = withMissing();
      actions.createLinksAction.mockResolvedValueOnce({ ok: false, code: "x", message: "" });
      open({ recipients, snapshot });
      await userEvent.click(screen.getByRole("button", { name: "Crea i link mancanti (2)" }));
      expect((await screen.findByRole("alert")).textContent).toContain(
        "Non sono riuscito a crearli tutti.",
      );
      expect(screen.getByRole("button", { name: "Riprova" })).toBeTruthy();
    });

    it("Continua con quelli pronti starts the queue with the ones that are ready", async () => {
      const { recipients, snapshot } = withMissing();
      open({ recipients, snapshot });
      await userEvent.click(screen.getByRole("button", { name: "Continua con quelli pronti (2)" }));
      expect(actions.createLinksAction).not.toHaveBeenCalled();
      expect(counter().textContent).toBe("Ne restano 2 su 2");
      await waitFor(() => expect(document.activeElement).toBe(title("Famiglia Rossi")));
    });

    it("with nobody ready it is 'Non ora', which closes", async () => {
      const onOpenChange = vi.fn();
      open({ recipients: [rossi], snapshot: snap([]), onOpenChange });
      expect(screen.queryByRole("button", { name: /Continua/ })).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Non ora" }));
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it("with nothing to send says so", () => {
    open({ snapshot: snap(ready.map((r) => linkFor(r, { sharedAt: "2027-05-01T00:00:00Z" }))) });
    expect(screen.getByRole("heading", { name: "Non c'è nulla da mandare" })).toBeTruthy();
    expect(screen.getByText("Tutti hanno già ricevuto il loro link.")).toBeTruthy();
  });

  it("after the expiry everything is off, with the reason", () => {
    open({
      snapshot: snap(
        ready.map((r) => linkFor(r)),
        { expiresOn: "2027-05-01" },
      ),
    });
    expect(screen.getByText("I link sono scaduti: sposta la data per riattivarli.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Salta" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Crea/ })).toBeNull();
  });

  it("gives the focus back to the opener when it closes (PR #7)", async () => {
    function Host() {
      const [on, setOn] = useState(false);
      return (
        <>
          <button onClick={() => setOn(true)}>Invia i link</button>
          {on ? <QueueSheet {...props({ onOpenChange: () => setOn(false) })} /> : null}
        </>
      );
    }
    render(<Host />);
    const opener = screen.getByRole("button", { name: "Invia i link" });
    await userEvent.click(opener);
    await whatsapp();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});
