// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LatestSent } from "@/domain/invites/sent";
import type { EmailReply } from "../email/answer";
import type { VideoState } from "../files/runner";
import { EmailAllDialog } from "./EmailAllDialog";
import { EmailOffer } from "./EmailOffer";
import { EmailSheet } from "./EmailStatus";
import {
  alone,
  context,
  drawnPart,
  emailCopy,
  FACTS,
  ledger,
  linkTo,
  person,
} from "./email-fixtures";
import { seenMark } from "../email/seen";
import { recipientEmails, type EmailContext } from "./email-plan";

const server = vi.hoisted(() => ({
  board: vi.fn(),
  prepare: vi.fn(),
  preview: vi.fn(),
  createLinks: vi.fn(),
  send: vi.fn(),
  resend: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("./email-actions", () => ({ emailBoardAction: server.board }));
vi.mock("../send-actions", () => ({ prepareInviteAction: server.prepare }));
vi.mock("../email/preview-action", () => ({ previewInviteEmailAction: server.preview }));
vi.mock("@/features/rsvp/actions", () => ({ createLinksAction: server.createLinks }));
vi.mock("../email/client", () => ({
  sendInviteEmail: server.send,
  resendInviteEmail: server.resend,
}));
vi.mock("../fonts", () => ({ inviteFonts: {}, inviteFontClassName: "" }));
const router = vi.hoisted(() => ({ refresh: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const NAMES = ["Anna", "Luca", "Marta"] as const;
const guests = NAMES.map((n) => person(n.toLowerCase(), n, `${n.toLowerCase()}@example.test`));
const recipients = guests.map((g) => alone(g.id, `${g.firstName} Prova`));
const annaMail = { id: "anna", firstName: "Anna", address: "anna@example.test" };
const nameOf = (id: string) => NAMES.find((n) => n.toLowerCase() === id)!;

/** Every animation is ready at once. */
const createRunner = (() => {
  let state: VideoState = { phase: "idle" };
  const listeners = new Set<() => void>();
  return {
    state: () => state,
    working: () => false,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    open: () => {
      state = { phase: "ready", file: new File(["GIF89a"], "invito.gif") };
      for (const l of [...listeners]) l();
    },
    ahead() {},
    cancel: () => void (state = { phase: "idle" }),
    dispose() {},
  };
}) as never;

const board = (latest: LatestSent = ledger(), more: object = {}) => ({
  ok: true,
  data: {
    latest,
    links: guests.map((g) => ({ id: `link-${g.id}`, groupId: null, guestId: g.id, splitId: null })),
    facts: FACTS,
    service: "on",
    used: 0,
    cap: 300,
    resumeAt: null,
    ...more,
  },
});
const OK: EmailReply = { kind: "sent", sendId: "s1", used: 1, cap: 300 };

beforeEach(() => {
  for (const mock of Object.values(server)) mock.mockReset();
  router.refresh = server.refresh;
  server.board.mockResolvedValue(board());
  server.prepare.mockImplementation(async ({ linkId }: { linkId: string }) => {
    const id = linkId.replace("link-", "");
    return {
      ok: true,
      data: {
        drawn: { wedding: drawnPart(id, nameOf(id)), party: null },
        chat: { wedding: null, party: null },
      },
    };
  });
  server.preview.mockImplementation(async ({ guestId }: { guestId: string }) => ({
    ok: true,
    data: {
      to: `${guestId}@example.test`,
      seen: `seen-${guestId}`,
      fromName: "Jolanda e Tito",
      subject: `L'invito per ${nameOf(guestId)}`,
      html: '<html><head></head><body><img src="cid:invito"></body></html>',
    },
  }));
  server.createLinks.mockResolvedValue({ ok: true, data: { created: 1 } });
  server.send.mockResolvedValue(OK);
  server.resend.mockResolvedValue(OK);
});
afterEach(cleanup);

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const enabled = async (name: string) => {
  await waitFor(() => expect(button(name).disabled).toBe(false));
  return button(name);
};

describe("Manda per email, one person (AC13, AC16)", () => {
  const sheet = (
    ctx: EmailContext = context(guests),
    more: { openGuest?: (id: string) => void } = {},
  ) =>
    render(
      <EmailSheet
        firstNames={["Anna"]}
        {...recipientEmails(recipients[0]!, ctx)}
        latest={ctx.latest}
        placeKnown
        onOpenGuest={more.openGuest ?? (() => {})}
        onOpenChange={() => {}}
        returnLabels={[]}
        createRunner={createRunner}
      />,
    );

  it("the exact email, the address in clear, one tap", async () => {
    sheet();
    expect(screen.getByTestId("email-to").textContent).toBe("Anna · anna@example.test");
    expect(button("Manda per email").disabled).toBe(true); // not before it can be seen (AC19)
    await userEvent.click(await enabled("Manda per email"));
    const frame = screen.getByTitle<HTMLIFrameElement>("Anteprima dell'email per Anna");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.srcdoc).toContain('src="data:image/gif;base64,');
    expect(screen.getByText("L'invito per Anna")).toBeTruthy();
    expect(await screen.findByText(/^Inviata il/)).toBeTruthy();
    expect(server.send).toHaveBeenCalledExactlyOnceWith(
      {
        linkId: "link-anna",
        event: "wedding",
        guestId: "anna",
        hash: "hash-anna",
        seen: "seen-anna",
        gif: expect.any(File),
      },
      null,
    );
    expect(server.resend).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(server.refresh).toHaveBeenCalled();
  });

  it("no link yet: the app creates it, once", async () => {
    sheet(context(guests, { links: [] }));
    await enabled("Manda per email");
    expect(server.createLinks).toHaveBeenCalledExactlyOnceWith({ targets: [{ guestId: "anna" }] });
    expect(server.prepare).toHaveBeenCalledWith({ linkId: "link-anna" });
  });

  it.each([
    [
      "uncertain",
      emailCopy(annaMail, { status: "uncertain", reason: "network" }),
      "Non sappiamo se è partita",
    ],
    ["sent", emailCopy(annaMail), "Inviata il 20 dicembre"],
  ])(
    "%s: Manda di nuovo asks first; No sends nothing, yes repeats that very one",
    async (_, copy, status) => {
      sheet(context(guests, { latest: ledger([copy]) }));
      expect(screen.getByTestId("email-status").textContent).toBe(status);
      await userEvent.click(await enabled("Manda di nuovo"));
      const dialog = within(await screen.findByRole("alertdialog"));
      expect(dialog.getByText("Potrebbe riceverla due volte. Mandare di nuovo?")).toBeTruthy();
      await userEvent.click(dialog.getByRole("button", { name: "No" }));
      expect(server.resend).not.toHaveBeenCalled();
      await userEvent.click(button("Manda di nuovo"));
      await userEvent.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", {
          name: "Manda di nuovo",
        }),
      );
      await waitFor(() =>
        expect(server.resend).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ guestId: "anna" }),
          copy.id,
        ),
      );
      expect(server.send).not.toHaveBeenCalled();
    },
  );

  it("it did not leave: why, and Riprova goes straight; the address changed after the send goes without a question", async () => {
    sheet(
      context(guests, {
        latest: ledger([emailCopy(annaMail, { status: "failed", reason: "later" })]),
      }),
    );
    expect(screen.getByTestId("email-status").textContent).toBe(
      "Non partita: Il servizio di posta era occupato",
    );
    await userEvent.click(await enabled("Riprova"));
    expect(server.send).toHaveBeenCalledWith(expect.anything(), "mail-anna");
    cleanup();
    const old = emailCopy({ ...annaMail, address: "ana@example.test" });
    sheet(context(guests, { latest: ledger([old]) }));
    expect(screen.getByTestId("email-status").textContent).toBe(
      "Da rimandare: L'indirizzo è cambiato",
    );
    await userEvent.click(await enabled("Manda per email"));
    expect(server.send).toHaveBeenLastCalledWith(expect.anything(), old.id);
    expect(server.resend).not.toHaveBeenCalled();
  });

  it("the partner has just sent it: it says when, and only then Manda di nuovo asks", async () => {
    server.send.mockResolvedValue({
      kind: "skip",
      why: "already",
      sendId: "theirs",
      status: "sent",
      sentAt: "2026-12-23T09:00:00Z",
    });
    sheet();
    await userEvent.click(await enabled("Manda per email"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Questa email è già partita il 23 dicembre.",
    );
    await userEvent.click(await enabled("Manda di nuovo"));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Manda di nuovo",
      }),
    );
    await waitFor(() => expect(server.resend).toHaveBeenCalledWith(expect.anything(), "theirs"));
  });

  it("changed: prepared again to be looked at, and not sent by itself", async () => {
    server.send.mockResolvedValueOnce({ kind: "skip", why: "changed" });
    sheet();
    await userEvent.click(await enabled("Manda per email"));
    expect((await screen.findByRole("alert")).textContent).toContain("Guardala e mandala");
    await enabled("Manda per email");
    expect(server.prepare).toHaveBeenCalledTimes(2);
    expect(server.send).toHaveBeenCalledTimes(1);
  });

  it("the address changed after the preview: it says what, and shows it again (REV4-6)", async () => {
    server.send.mockResolvedValueOnce({ kind: "skip", why: "changed", what: "address" });
    sheet();
    await userEvent.click(await enabled("Manda per email"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Nel frattempo è cambiato l'indirizzo: ho preparato di nuovo l'email. Guardala e mandala.",
    );
    await enabled("Manda per email");
    expect(server.preview).toHaveBeenCalledTimes(2);
    expect(server.send).toHaveBeenCalledTimes(1);
  });

  describe("a group of two, on Luca (REV4-11)", () => {
    const link = [linkTo("x", { id: "link-luca", groupId: "g", guestId: null })];
    const group = {
      kind: "group",
      id: "g",
      name: "Famiglia Prova",
      memberIds: ["anna", "luca"],
    } as const;
    beforeEach(() => {
      const people = [
        { id: "anna", first_name: "Anna" },
        { id: "luca", first_name: "Luca" },
      ];
      const drawn = { wedding: drawnPart("luca", "Luca", { people }), party: null };
      server.prepare.mockResolvedValue({
        ok: true,
        data: { drawn, chat: { wedding: null, party: null } },
      });
    });
    const pair = (luca: string | null) =>
      context([guests[0]!, person("luca", "Luca", luca)], { links: link });
    const shown = (ctx: EmailContext) => (
      <EmailSheet
        firstNames={["Anna", "Luca"]}
        {...recipientEmails({ ...group, memberIds: [...group.memberIds] }, ctx)}
        guestId="luca"
        latest={ctx.latest}
        placeKnown
        onOpenGuest={() => {}}
        onOpenChange={() => {}}
        returnLabels={[]}
        createRunner={createRunner}
      />
    );

    it("the address of now arrives: still Luca, and what changed is still said", async () => {
      server.send.mockResolvedValueOnce({ kind: "skip", why: "changed", what: "address" });
      const { rerender } = render(shown(pair("luca@example.test")));
      await userEvent.click(await enabled("Manda per email"));
      await screen.findByRole("alert");
      rerender(shown(pair("luca.nuovo@example.test")));
      expect(screen.getByTestId("email-to").textContent).toBe("Luca · luca.nuovo@example.test");
      expect(screen.getByRole("alert").textContent).toContain("è cambiato l'indirizzo");
      await userEvent.click(await enabled("Manda per email"));
      expect(server.send.mock.calls.map((c) => c[0].guestId)).toEqual(["luca", "luca"]);
    });

    it("sent, and the page had an old address: Inviata stays, on Luca", async () => {
      const { rerender } = render(shown(pair("luca@example.test")));
      await userEvent.click(await enabled("Manda per email"));
      await screen.findByText(/^Inviata il/);
      rerender(shown(pair("luca.nuovo@example.test")));
      expect(screen.getByText(/^Inviata il/)).toBeTruthy();
      expect(screen.getByTestId("email-to").textContent).toContain("Luca");
    });

    it("Luca has no address any more: nobody takes his place until the couple chooses", async () => {
      const { rerender } = render(shown(pair("luca@example.test")));
      await enabled("Manda per email");
      rerender(shown(pair(null)));
      expect(screen.queryByRole("button", { name: "Manda per email" })).toBeNull();
      expect(
        screen.getByText(
          "Questa email non si può più mandare: è cambiato l'indirizzo o il gruppo. Scegli a chi mandare.",
        ),
      ).toBeTruthy();
      await userEvent.selectOptions(screen.getByLabelText("A chi"), "Anna, anna@example.test");
      await userEvent.click(await enabled("Manda per email"));
      expect(server.send.mock.calls.map((c) => c[0].guestId)).toEqual(["anna"]);
    });
  });

  it("lost: the ledger answers, nothing is sent again", async () => {
    server.send.mockResolvedValue({ kind: "lost" });
    server.board.mockResolvedValue(board(ledger([emailCopy(annaMail)])));
    // readAgain asks the app before reading again (REV-1)
    let answers: (response: Response) => void = () => {};
    const probe = vi.fn(() => new Promise<Response>((resolve) => (answers = resolve)));
    vi.stubGlobal("fetch", probe);
    sheet();
    await userEvent.click(await enabled("Manda per email"));
    expect(await screen.findByText(/^Inviata il/)).toBeTruthy();
    expect(server.send).toHaveBeenCalledTimes(1);
    expect(probe).toHaveBeenCalled();
    expect(server.refresh).not.toHaveBeenCalled();
    answers(new Response(null, { status: 200 }));
    await waitFor(() => expect(server.refresh).toHaveBeenCalledTimes(1));
    vi.unstubAllGlobals();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("one is leaving: Controlla asks the page again (REV4-8)", async () => {
    sheet(context(guests, { latest: ledger([emailCopy(annaMail, { status: "claimed" })]) }));
    expect(screen.getByTestId("email-status").textContent).toContain("Sta partendo");
    await userEvent.click(button("Controlla"));
    expect(server.refresh).toHaveBeenCalledTimes(1);
  });

  it("a tap that has to wait says so: closing and Indietro while it leaves", async () => {
    let answer: (r: EmailReply) => void = () => {};
    server.send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    sheet();
    await userEvent.click(await enabled("Manda per email"));
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(button("Chiudi"));
    expect(screen.getByRole("alert").textContent).toBe(
      "Sto mandando l'email: aspetta che finisca, poi puoi chiudere.",
    );
    answer(OK);
    await screen.findByText(/^Inviata il/);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("while it leaves, the way to somebody's page says to wait instead of losing the answer", async () => {
    let answer: (r: EmailReply) => void = () => {};
    server.send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const openGuest = vi.fn();
    const ctx = context(guests, {
      latest: ledger([emailCopy(annaMail, { status: "failed", reason: "address" })]),
    });
    sheet(ctx, { openGuest });
    await userEvent.click(await enabled("Riprova"));
    await userEvent.click(button("Apri la scheda di Anna"));
    expect(openGuest).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("aspetta che finisca");
    answer(OK);
    await screen.findByText(/^Inviata il/);
    await userEvent.click(button("Apri la scheda di Anna"));
    expect(openGuest).toHaveBeenCalledWith("anna");
  });

  it("the preview says that its button is only to be seen (QA5-5)", async () => {
    sheet();
    await enabled("Manda per email");
    expect(
      screen.getByText(
        "Qui il pulsante dell'email è solo da vedere: funziona nell'email che arriva.",
      ),
    ).toBeTruthy();
  });

  it("the yes to Manda di nuovo waits, in sight, if the email is being prepared again", async () => {
    const copy = emailCopy(annaMail, { status: "uncertain", reason: "network" });
    const shown = (address: string) => {
      const ctx = context([person("anna", "Anna", address)], { latest: ledger([copy]) });
      return (
        <EmailSheet
          firstNames={["Anna"]}
          {...recipientEmails(recipients[0]!, ctx)}
          latest={ctx.latest}
          placeKnown
          onOpenGuest={() => {}}
          onOpenChange={() => {}}
          returnLabels={[]}
          createRunner={createRunner}
        />
      );
    };
    const { rerender } = render(shown("anna@example.test"));
    await userEvent.click(await enabled("Manda di nuovo"));
    let ready: (v: unknown) => void = () => {};
    server.preview.mockImplementationOnce(() => new Promise((resolve) => (ready = resolve)));
    rerender(shown("anna.nuova@example.test"));
    const dialog = within(screen.getByRole("alertdialog"));
    expect(dialog.getByRole<HTMLButtonElement>("button", { name: "Un attimo…" }).disabled).toBe(
      true,
    );
    await waitFor(() => expect(server.preview).toHaveBeenCalledTimes(2));
    ready({ ok: false, answer: { kind: "stop", why: "unavailable" } });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull()); // the reason is in the sheet
  });

  it("no address: why, and the way to write one", async () => {
    const openGuest = vi.fn();
    sheet(context([person("anna", "Anna", null)]), { openGuest });
    expect(screen.queryByRole("button", { name: "Manda per email" })).toBeNull();
    await userEvent.click(button("Apri la scheda di Anna"));
    expect(openGuest).toHaveBeenCalledWith("anna");
  });
});

describe("the offer inside Manda l'invito", () => {
  const offer = (service: "on" | "off" | "unknown", hasDate = true) =>
    render(
      <EmailOffer
        service={service}
        hasDate={hasDate}
        {...recipientEmails(recipients[0]!, context(guests))}
        onOpen={() => {}}
        onOpenGuest={() => {}}
      />,
    );

  it("only when it can leave; otherwise why, and where to fix it", () => {
    offer("on");
    expect(button("Manda per email")).toBeTruthy();
    cleanup();
    offer("off");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/altro/servizio-email");
    cleanup();
    offer("unknown");
    expect(screen.getByRole("note").textContent).not.toContain("non sono accese"); // not the same as off
    cleanup();
    offer("on", false);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("Manda a tutti (AC13, AC15)", () => {
  const dialog = (ctx: EmailContext = context(guests)) => {
    const onOpenChange = vi.fn();
    const props = { recipients, context: ctx, onOpenChange, returnLabels: [], createRunner };
    return { onOpenChange, ...render(<EmailAllDialog {...props} />) };
  };
  const mails = (...ids: string[]) =>
    ledger(
      ids.map((id) => emailCopy({ id, firstName: nameOf(id), address: `${id}@example.test` })),
    );

  it("before the first send ever it proposes the test, not a made-up guest", async () => {
    server.board.mockResolvedValue(board(mails()));
    dialog();
    expect(
      await screen.findByText("Prima del primo invio a tutti, usate Manda una prova."),
    ).toBeTruthy();
  });

  it("how many, who, who is out and why, then the outcome in plain numbers", async () => {
    server.board.mockResolvedValue(board(mails("marta")));
    dialog();
    expect(await screen.findByText("2 gruppi, 2 email. Partono tutte oggi.")).toBeTruthy();
    expect(screen.getByText("Già inviata (1)").closest("details")!.textContent).toContain(
      "Marta · marta@example.test",
    );
    await userEvent.click(button("Vedi chi riceve"));
    await userEvent.click(screen.getByRole("checkbox", { name: /Luca · luca@example.test/ }));
    await userEvent.click(button("Manda 1 email"));
    expect((await screen.findByTestId("run-summary")).textContent).toBe("Partite 1, non partite 0");
    expect(server.send.mock.calls.map((c) => c[0].guestId)).toEqual(["anna"]);
    expect(server.resend).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Riprendi/ })).toBeNull();
    expect(server.refresh).toHaveBeenCalled();
  });

  it("the connection drops: the report stays and the page is read only once the app answers (REV-44)", async () => {
    let answers: (response: Response) => void = () => {};
    const probe = vi.fn(() => new Promise<Response>((resolve) => (answers = resolve)));
    vi.stubGlobal("fetch", probe);
    server.send.mockImplementation(async () => {
      server.board.mockRejectedValue(new TypeError("Failed to fetch"));
      return { kind: "lost" };
    });
    dialog();
    await userEvent.click(await screen.findByRole("button", { name: "Manda 3 email" }));
    expect(await screen.findByText(/La connessione è caduta/)).toBeTruthy();
    expect(probe).toHaveBeenCalled();
    expect(server.refresh).not.toHaveBeenCalled();
    answers(new Response(null, { status: 200 }));
    await waitFor(() => expect(server.refresh).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/La connessione è caduta/)).toBeTruthy();
    vi.unstubAllGlobals();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("today's limit: how many leave now, and from when the others; none left = no button", async () => {
    server.board.mockResolvedValue(board(ledger(), { used: 299 }));
    dialog();
    expect(
      await screen.findByText(/Oggi ne partono 1; le altre 2 dopo le \d\d\.\d\d di domani\./),
    ).toBeTruthy();
    cleanup();
    server.board.mockResolvedValue(
      board(ledger(), { used: 300, resumeAt: "2030-01-01T10:00:00Z" }),
    );
    dialog();
    expect(await screen.findByText(/Oggi ne sono partite 300 su 300/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Manda \d/ })).toBeNull();
  });

  it("who has an invitation already is out until the couple asks", async () => {
    const latest = ledger([emailCopy(annaMail, {}, { date: "2027-05-01" })]);
    server.board.mockResolvedValue(board(latest));
    dialog();
    await screen.findByText("2 gruppi, 2 email. Partono tutte oggi.");
    await userEvent.click(screen.getByRole("checkbox", { name: "Anche a chi è da rimandare (1)" }));
    await userEvent.click(button("Manda 3 email"));
    await screen.findByTestId("run-summary");
    expect(server.send.mock.calls.map((c) => [c[0].guestId, c[1]])).toEqual([
      ["luca", null],
      ["marta", null],
      ["anna", "mail-anna"],
    ]);
  });

  it("stop in the middle, then Riprendi from the ledger: who the partner did meanwhile is not sent again", async () => {
    let answer: (r: EmailReply) => void = () => {};
    server.send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { onOpenChange } = dialog();
    await userEvent.click(await screen.findByRole("button", { name: "Manda 3 email" }));
    expect((await screen.findByTestId("run-at")).textContent).toBe("1 di 3 · Anna");
    await waitFor(() => expect(server.send).toHaveBeenCalledTimes(1));
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled(); // not away by mistake
    await userEvent.click(button("Interrompi"));
    expect(button("Finisco questa e mi fermo…").disabled).toBe(true);
    answer(OK);
    expect(await screen.findByText("Fermo a 1 di 3.")).toBeTruthy();
    server.board.mockResolvedValue(board(mails("anna", "luca")));
    await userEvent.click(button("Riprendi (2 rimasti)"));
    await waitFor(() => expect(screen.getByRole("heading").textContent).toBe("Fatto"));
    expect(server.send.mock.calls.map((c) => c[0].guestId)).toEqual(["anna", "marta"]);
    expect(screen.getByTestId("run-summary").textContent).toBe("Partite 2, non partite 0");
    expect(screen.getByText("Già mandate (1)")).toBeTruthy();
  });

  it("after a reload the ledger alone is enough: only who is left", async () => {
    server.board.mockResolvedValue(board(mails("anna", "luca")));
    dialog();
    await userEvent.click(await screen.findByRole("button", { name: "Manda 1 email" }));
    await screen.findByTestId("run-summary");
    expect(server.send.mock.calls.map((c) => c[0].guestId)).toEqual(["marta"]);
  });

  it("the missing links are created together, before; a revoked one never", async () => {
    server.board.mockResolvedValue({
      ...board(),
      data: {
        ...board().data,
        links: [{ id: "link-anna", groupId: null, guestId: "anna", splitId: null }],
      },
    });
    dialog(
      context(guests, {
        links: [
          linkTo("anna"),
          linkTo("marta", { revokedAt: "2026-12-01T00:00:00Z", working: false }),
        ],
      }),
    );
    await screen.findByText("2 gruppi, 2 email. Partono tutte oggi.");
    expect(screen.getByText("Il link non funziona più (1)")).toBeTruthy();
    server.board.mockResolvedValue(board());
    await userEvent.click(button("Manda 2 email"));
    await screen.findByTestId("run-summary");
    expect(server.createLinks).toHaveBeenCalledExactlyOnceWith({ targets: [{ guestId: "luca" }] });
    expect(server.send.mock.calls.map((c) => c[0].linkId)).toEqual(["link-anna", "link-luca"]);
  });

  it("one that did not leave can be tried again; an address that refuses is only to be corrected", async () => {
    server.send
      .mockResolvedValueOnce({ kind: "failed", sendId: "a", reason: "later" })
      .mockResolvedValueOnce({ kind: "failed", sendId: "b", reason: "address" });
    dialog();
    await userEvent.click(await screen.findByRole("button", { name: "Manda 3 email" }));
    expect((await screen.findByTestId("run-summary")).textContent).toBe("Partite 1, non partite 2");
    await userEvent.click(button("Riprova chi non è partito (1)"));
    await waitFor(() =>
      expect(screen.getByTestId("run-summary").textContent).toBe("Partite 2, non partite 1"),
    );
    expect(server.send.mock.calls.map((c) => c[0].guestId)).toEqual([
      "anna",
      "luca",
      "marta",
      "anna",
    ]);
  });

  it("leaving the page while it runs asks first; before and after it does not", async () => {
    const asks = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    let answer: (r: EmailReply) => void = () => {};
    server.send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    dialog();
    const go = await screen.findByRole("button", { name: "Manda 3 email" });
    expect(asks()).toBe(false);
    await userEvent.click(go);
    await waitFor(() => expect(server.send).toHaveBeenCalled());
    expect(asks()).toBe(true);
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "tocca Interrompi prima di uscire",
    );
    answer(OK);
    await screen.findByTestId("run-summary");
    await waitFor(() => expect(asks()).toBe(false)); // the guard goes away just after the summary is drawn
  });

  it("a refused way out says why, and Riprova shows that it is reading", async () => {
    let answer: (r: EmailReply) => void = () => {};
    server.send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    server.board.mockResolvedValueOnce({
      ok: false,
      code: "error",
      message: "Non sono riuscito a leggere.",
    });
    dialog();
    const again = await screen.findByRole("button", { name: "Riprova" });
    let read: (v: unknown) => void = () => {};
    server.board.mockImplementationOnce(() => new Promise((resolve) => (read = resolve)));
    await userEvent.click(again);
    expect(button("Un attimo…").disabled).toBe(true);
    read(board());
    await userEvent.click(await screen.findByRole("button", { name: "Manda 3 email" }));
    await waitFor(() => expect(server.send).toHaveBeenCalled());
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("alert").textContent).toContain("tocca Interrompi prima di uscire");
    answer(OK);
    await screen.findByTestId("run-summary");
  });

  it("switched off since the page was read: nothing to press, and why", async () => {
    server.board.mockResolvedValue(board(ledger(), { service: "off" }));
    dialog();
    expect((await screen.findByRole("link")).getAttribute("href")).toBe("/altro/servizio-email");
    expect(screen.queryByRole("button", { name: /^Manda \d/ })).toBeNull();
  });

  /** The dialog on a page that changes under it, as a server action that refreshes the page does. */
  const living = (ctx: EmailContext, people = recipients) => {
    const at = (now: EmailContext) => (
      <EmailAllDialog
        recipients={people}
        context={now}
        onOpenChange={() => {}}
        returnLabels={[]}
        createRunner={createRunner}
      />
    );
    const { rerender } = render(at(ctx));
    return (now: EmailContext) => rerender(at(now));
  };

  it("the preview of somebody without a link creates it, and nobody drops out for that (REV4-1)", async () => {
    server.board.mockResolvedValueOnce(board(ledger(), { links: [] }));
    const change = living(context(guests, { links: [] }));
    await userEvent.click(await screen.findByRole("button", { name: "Vedi chi riceve" }));
    await userEvent.click(button("Anteprima email per Anna"));
    await screen.findByTitle("Anteprima dell'email per Anna");
    change(context(guests, { links: [linkTo("anna")] }));
    expect(button("Manda 3 email")).toBeTruthy();
    expect(screen.queryByText(/Il link non funziona più/)).toBeNull();
    expect(screen.getByTitle("Anteprima dell'email per Anna")).toBeTruthy();
  });

  it("the links are created and the read after it fails: an error with a retry, the list as it was (REV4-1)", async () => {
    server.board.mockResolvedValueOnce(board(ledger(), { links: [] }));
    const change = living(context(guests, { links: [] }));
    server.board.mockResolvedValueOnce({
      ok: false,
      code: "error",
      message: "Non sono riuscito a leggere. Riprova.",
    });
    await userEvent.click(await screen.findByRole("button", { name: "Manda 3 email" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Riprova");
    change(context(guests));
    await userEvent.click(button("Manda 3 email"));
    await screen.findByTestId("run-summary");
    expect(server.send).toHaveBeenCalledTimes(3);
  });

  it("a link the partner revoked since is still left out", async () => {
    const all = board().data as { links: object[] };
    server.board.mockResolvedValue(board(ledger(), { links: all.links.slice(1) }));
    dialog();
    expect(await screen.findByText("Il link non funziona più (1)")).toBeTruthy();
    expect(button("Manda 2 email")).toBeTruthy();
  });

  it("while it starts nobody can be ticked or unticked: who was chosen is who gets it", async () => {
    const all = board();
    server.board.mockResolvedValueOnce(board(ledger(), { links: all.data.links.slice(1) }));
    let created: (v: unknown) => void = () => {};
    server.createLinks.mockReturnValue(new Promise((resolve) => (created = resolve)));
    living(context(guests, { links: [linkTo("luca"), linkTo("marta")] }));
    await userEvent.click(await screen.findByRole("button", { name: "Vedi chi riceve" }));
    await userEvent.click(button("Manda 3 email"));
    expect(button("Un attimo…").disabled).toBe(true);
    for (const box of screen.getAllByRole<HTMLButtonElement>("checkbox"))
      expect(box.disabled).toBe(true);
    created({ ok: true, data: { created: 1 } });
    await screen.findByTestId("run-summary");
  });

  it("the state of the service cannot be read: said, with a retry", async () => {
    server.board.mockResolvedValueOnce(board(ledger(), { service: "unknown" }));
    dialog();
    await userEvent.click(await screen.findByRole("button", { name: "Riprova" }));
    expect(await screen.findByRole("button", { name: "Manda 3 email" })).toBeTruthy();
  });

  const nina = person("nina", "Nina", "nina@example.test", { partyOnly: true });
  const family = {
    kind: "group",
    id: "g",
    name: "Famiglia Prova",
    memberIds: ["anna", "luca", "nina"],
  } as const;
  const mixedGuests = [guests[0]!, guests[1]!, nina];
  const groupLink = { id: "link-g", groupId: "g", guestId: null, splitId: null };
  const both = {
    wedding: drawnPart("anna", "Anna", {
      people: [
        { id: "anna", first_name: "Anna" },
        { id: "luca", first_name: "Luca" },
      ],
      hash: "hash-w",
    }),
    party: drawnPart("nina", "Nina", { event: "party", style: "nero-oro", hash: "hash-p" }),
  };
  const mixed = (facts: object = FACTS) => {
    server.board.mockResolvedValue(board(ledger(), { links: [groupLink], facts }));
    server.prepare.mockResolvedValue({
      ok: true,
      data: { drawn: both, chat: { wedding: null, party: null } },
    });
    living(
      context(mixedGuests, { links: [linkTo("x", { id: "link-g", groupId: "g", guestId: null })] }),
      [{ ...family, memberIds: [...family.memberIds] }],
    );
  };

  it("a mixed group: each address its own email, with the card that is hers", async () => {
    mixed();
    expect(await screen.findByText("1 gruppo, 3 email. Partono tutte oggi.")).toBeTruthy();
    await userEvent.click(button("Manda 3 email"));
    await screen.findByTestId("run-summary");
    expect(server.send.mock.calls.map((c) => [c[0].guestId, c[0].event, c[0].hash])).toEqual([
      ["anna", "wedding", "hash-w"],
      ["luca", "wedding", "hash-w"],
      ["nina", "party", "hash-p"],
    ]);
  });

  it("a text of the party that lacks a datum: said before starting, and only the party waits (REV4-2)", async () => {
    const texts = {
      ...FACTS.texts,
      party: { ...FACTS.texts.party, email: { value: "Alle {ora}!", version: 1 } },
    };
    mixed({ ...FACTS, texts });
    expect((await screen.findByText(/Il testo dell'email usa l'ora/)).textContent).toContain(
      "(Party)",
    );
    expect(screen.getByText("Testo da completare (1)").closest("details")!.textContent).toContain(
      "Nina",
    );
    await userEvent.click(button("Manda 2 email"));
    await screen.findByTestId("run-summary");
    expect(server.send.mock.calls.map((c) => c[0].guestId)).toEqual(["anna", "luca"]);
  });

  it("the subject changed since the start: it stops and says so; Riprendi goes on with the new one (REV4-6)", async () => {
    server.send
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce({ kind: "skip", why: "changed", what: "subject" });
    dialog();
    const go = await screen.findByRole("button", { name: "Manda 3 email" });
    const texts = {
      ...FACTS.texts,
      wedding: { ...FACTS.texts.wedding, subject: { value: "Nuovo", version: 1 } },
    };
    server.board.mockResolvedValue(
      board(ledger([emailCopy(annaMail)]), { facts: { ...FACTS, texts } }),
    );
    await userEvent.click(go);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "è cambiato l'oggetto dell'email",
    );
    const words = { subject: null, email: null, responsesUntil: null };
    expect(server.send.mock.calls[1]![0].seen).toBe(seenMark(words, "luca@example.test"));
    await userEvent.click(await enabled("Riprendi (2 rimasti)"));
    await waitFor(() => expect(screen.getByRole("heading").textContent).toBe("Fatto"));
    expect(server.send.mock.calls[2]![0]).toMatchObject({
      guestId: "luca",
      seen: seenMark({ ...words, subject: "Nuovo" }, "luca@example.test"),
    });
  });

  it("the words changed: the new email is there to see, who was unticked stays out, one can still be taken off (REV4-12)", async () => {
    server.send.mockResolvedValueOnce({ kind: "skip", why: "changed", what: "subject" });
    dialog();
    await userEvent.click(await screen.findByRole("button", { name: "Vedi chi riceve" }));
    await userEvent.click(screen.getByRole("checkbox", { name: /^Luca/ }));
    const texts = {
      ...FACTS.texts,
      wedding: { ...FACTS.texts.wedding, subject: { value: "Nuovo", version: 1 } },
    };
    server.board.mockResolvedValue(board(ledger(), { facts: { ...FACTS, texts } }));
    await userEvent.click(button("Manda 2 email"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Nel frattempo è cambiato l'oggetto dell'email, quindi mi sono fermato. A chi manca non è ancora partito niente. Qui sotto vedi l'email com'è adesso: se va bene, tocca Riprendi.",
    );
    expect(await screen.findByTitle("Anteprima dell'email per Anna")).toBeTruthy(); // without a tap
    expect(screen.queryByRole("checkbox", { name: /^Luca/ })).toBeNull();
    await userEvent.click(screen.getByRole("checkbox", { name: /^Marta/ }));
    await userEvent.click(await enabled("Riprendi (1 rimasto)"));
    await waitFor(() => expect(screen.getByRole("heading").textContent).toBe("Fatto"));
    expect(server.send.mock.calls.map((c) => c[0].guestId)).toEqual(["anna", "anna"]);
  });

  it("changed again, or after Interrompi: Riprendi shows the new words before sending them (REV4-12)", async () => {
    let answer: (r: EmailReply) => void = () => {};
    server.send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    dialog();
    await userEvent.click(await screen.findByRole("button", { name: "Manda 3 email" }));
    await waitFor(() => expect(server.send).toHaveBeenCalledTimes(1));
    await userEvent.click(button("Interrompi"));
    answer(OK);
    await screen.findByText("Fermo a 1 di 3.");
    const texts = {
      ...FACTS.texts,
      wedding: { ...FACTS.texts.wedding, email: { value: "Nuovo", version: 1 } },
    };
    server.board.mockResolvedValue(
      board(ledger([emailCopy(annaMail)]), { facts: { ...FACTS, texts } }),
    );
    await userEvent.click(button("Riprendi (2 rimasti)"));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "è cambiato il testo dell'email",
    );
    expect(server.send).toHaveBeenCalledTimes(1);
    await userEvent.click(await enabled("Riprendi (2 rimasti)"));
    await waitFor(() => expect(screen.getByRole("heading").textContent).toBe("Fatto"));
    expect(server.send).toHaveBeenCalledTimes(3);
  });

  it("who was unticked stays out also when the page brings another address (REV4-12)", async () => {
    const change = living(context(guests));
    await userEvent.click(await screen.findByRole("button", { name: "Vedi chi riceve" }));
    await userEvent.click(screen.getByRole("checkbox", { name: /^Luca/ }));
    change(context([guests[0]!, person("luca", "Luca", "luca.nuovo@example.test"), guests[2]!]));
    expect(button("Manda 2 email")).toBeTruthy();
  });

  describe("new words never leave unseen (REV4-14)", () => {
    const withWords = (event: "wedding" | "party", value: string, from: object = FACTS) => {
      const facts = from as typeof FACTS;
      const texts = {
        ...facts.texts,
        [event]: { ...facts.texts[event], subject: { value, version: 1 } },
      };
      return { ...FACTS, texts };
    };
    const mixedBoard = (facts: object, sent = ledger()) =>
      board(sent, { links: [groupLink], facts });
    /** Anna has left, then "Interrompi": Luca (wedding) and Nina (party) are still to go. */
    const stopped = async () => {
      let answer: (r: EmailReply) => void = () => {};
      server.send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
      mixed();
      await userEvent.click(await screen.findByRole("button", { name: "Manda 3 email" }));
      await waitFor(() => expect(server.send).toHaveBeenCalledTimes(1));
      await userEvent.click(button("Interrompi"));
      answer(OK);
      await screen.findByText("Fermo a 1 di 3.");
    };
    const anna = ledger([emailCopy(annaMail, {}, { linkId: "link-g" })]);
    const ids = () => server.send.mock.calls.map((c) => c[0].guestId);

    it("trying again who did not leave: the new email first, under words that name that button", async () => {
      server.send.mockResolvedValueOnce({ kind: "failed", sendId: "a", reason: "later" });
      dialog();
      await userEvent.click(await screen.findByRole("button", { name: "Manda 3 email" }));
      await screen.findByTestId("run-summary");
      server.board.mockResolvedValue(board(ledger(), { facts: withWords("wedding", "Nuovo") }));
      await userEvent.click(button("Riprova chi non è partito (1)"));
      expect((await screen.findByRole("alert")).textContent).toBe(
        "Nel frattempo è cambiato l'oggetto dell'email, quindi non ho ancora riprovato. Qui sotto vedi l'email com'è adesso: se va bene, tocca Riprova chi non è partito.",
      );
      expect(await screen.findByTitle("Anteprima dell'email per Anna")).toBeTruthy();
      expect(server.send).toHaveBeenCalledTimes(3);
      // QA5-4: not "Fatto. Ho finito." above "non ho ancora riprovato"
      expect(screen.getByRole("heading").textContent).toBe("Non ho ancora riprovato");
      expect(screen.queryByText("Ho finito.")).toBeNull();
      expect(screen.getByText("Prima c'è un'email da guardare.")).toBeTruthy();
      await userEvent.click(await enabled("Riprova chi non è partito (1)"));
      await waitFor(() =>
        expect(screen.getByTestId("run-summary").textContent).toBe("Partite 3, non partite 0"),
      );
      expect(ids()).toEqual(["anna", "luca", "marta", "anna"]);
    });

    it("only the party's words changed: the email that opens is the party's", async () => {
      await stopped();
      server.board.mockResolvedValue(mixedBoard(withWords("party", "Festa"), anna));
      await userEvent.click(button("Riprendi (2 rimasti)"));
      expect(await screen.findByTitle("Anteprima dell'email per Nina")).toBeTruthy();
      expect(screen.queryByTitle("Anteprima dell'email per Luca")).toBeNull();
      expect(ids()).toEqual(["anna"]);
      await userEvent.click(await enabled("Riprendi (2 rimasti)"));
      await waitFor(() => expect(ids()).toEqual(["anna", "luca", "nina"]));
    });

    it("both changed: one after the other, and nothing leaves until both were seen", async () => {
      await stopped();
      server.board.mockResolvedValue(
        mixedBoard(withWords("party", "Festa", withWords("wedding", "Nozze")), anna),
      );
      await userEvent.click(button("Riprendi (2 rimasti)"));
      await screen.findByTitle("Anteprima dell'email per Luca");
      await userEvent.click(await enabled("Riprendi (2 rimasti)"));
      await screen.findByTitle("Anteprima dell'email per Nina");
      expect(ids()).toEqual(["anna"]);
      await userEvent.click(await enabled("Riprendi (2 rimasti)"));
      await waitFor(() => expect(ids()).toEqual(["anna", "luca", "nina"]));
    });

    /** The party's email now needs the hour, which nobody has written. */
    const wantsHour = () => {
      const texts = {
        ...FACTS.texts,
        party: { ...FACTS.texts.party, email: { value: "Alle {ora}!", version: 1 } },
      };
      return { ...FACTS, texts };
    };
    const noHour = {
      kind: "stop",
      why: "text",
      event: "party",
      field: "email",
      missing: ["{ora}"],
      invalid: null,
    };
    const HOUR = /^Il testo dell'email usa l'ora, che non c'è ancora\./;

    it("the party's new words cannot be composed: said, and Riprendi goes on with the wedding alone (QA5-3)", async () => {
      await stopped();
      server.board.mockResolvedValue(mixedBoard(wantsHour(), anna));
      server.preview.mockResolvedValue({ ok: false, answer: noHour });
      await userEvent.click(button("Riprendi (2 rimasti)"));
      expect(await screen.findByText(HOUR)).toBeTruthy();
      expect(
        await screen.findByText(
          "Se tocchi Riprendi partono gli altri: gli inviti del party restano fuori.",
        ),
      ).toBeTruthy();
      expect(screen.queryByText(/quando l'email qui sopra è pronta/)).toBeNull();
      expect(ids()).toEqual(["anna"]);
      await userEvent.click(await enabled("Riprendi (2 rimasti)"));
      await waitFor(() => expect(screen.getByRole("heading").textContent).toBe("Fatto"));
      expect(ids()).toEqual(["anna", "luca"]);
      expect(screen.getByText("Da controllare (1)").closest("details")!.textContent).toContain(
        "Nina: Il testo dell'email usa l'ora, che non c'è ancora.",
      );
    });

    it("the hour arrives before Riprendi: the party's email is shown first, never sent unseen (QA5-3)", async () => {
      await stopped();
      server.board.mockResolvedValue(mixedBoard(wantsHour(), anna));
      server.preview.mockResolvedValueOnce({ ok: false, answer: noHour });
      await userEvent.click(button("Riprendi (2 rimasti)"));
      await screen.findByText(HOUR);
      const facts = wantsHour();
      server.board.mockResolvedValue(
        mixedBoard({ ...facts, settings: { ...FACTS.settings, partyTime: "21:00" } }, anna),
      );
      await userEvent.click(await enabled("Riprendi (2 rimasti)"));
      expect(await screen.findByTitle("Anteprima dell'email per Nina")).toBeTruthy();
      expect(ids()).toEqual(["anna"]);
      await userEvent.click(await enabled("Riprendi (2 rimasti)"));
      await waitFor(() => expect(ids()).toEqual(["anna", "luca", "nina"]));
    });

    it("the wedding's words change after the party's, then the hour arrives: both are seen before they leave (REV4-17)", async () => {
      await stopped();
      server.board.mockResolvedValue(mixedBoard(wantsHour(), anna));
      server.preview.mockResolvedValueOnce({ ok: false, answer: noHour });
      await userEvent.click(button("Riprendi (2 rimasti)"));
      await screen.findByText(HOUR);
      server.board.mockResolvedValue(mixedBoard(withWords("wedding", "Nozze", wantsHour()), anna));
      await userEvent.click(await enabled("Riprendi (2 rimasti)"));
      await screen.findByTitle("Anteprima dell'email per Luca");
      const facts = withWords("wedding", "Nozze", wantsHour());
      server.board.mockResolvedValue(
        mixedBoard({ ...facts, settings: { ...FACTS.settings, partyTime: "21:00" } }, anna),
      );
      await userEvent.click(await enabled("Riprendi (2 rimasti)"));
      expect(await screen.findByTitle("Anteprima dell'email per Nina")).toBeTruthy();
      expect(ids()).toEqual(["anna"]);
      await userEvent.click(await enabled("Riprendi (2 rimasti)"));
      await waitFor(() => expect(ids()).toEqual(["anna", "luca", "nina"]));
    });

    it("unticked before the email was ready, ticked again under other news: still to be seen (REV4-17)", async () => {
      await stopped();
      server.board.mockResolvedValue(mixedBoard(withWords("party", "Festa"), anna));
      server.preview.mockImplementationOnce(() => new Promise(() => {}));
      await userEvent.click(button("Riprendi (2 rimasti)"));
      await userEvent.click(await screen.findByRole("checkbox", { name: /^Nina/ }));
      server.board.mockResolvedValue(
        mixedBoard(withWords("wedding", "Nozze", withWords("party", "Festa")), anna),
      );
      await userEvent.click(await enabled("Riprendi (1 rimasto)"));
      await screen.findByTitle("Anteprima dell'email per Luca");
      await userEvent.click(screen.getByRole("checkbox", { name: /^Nina/ }));
      await userEvent.click(await enabled("Riprendi (2 rimasti)"));
      expect(await screen.findByTitle("Anteprima dell'email per Nina")).toBeTruthy();
      expect(ids()).toEqual(["anna"]);
    });

    it("a preview that fails for another reason is not seen: Riprendi waits and says the way out (QA5-3)", async () => {
      await stopped();
      server.board.mockResolvedValue(mixedBoard(withWords("party", "Festa"), anna));
      server.preview.mockResolvedValueOnce({
        ok: false,
        answer: { kind: "stop", why: "unavailable" },
      });
      await userEvent.click(button("Riprendi (2 rimasti)"));
      expect(
        await screen.findByText(
          "Così non posso andare avanti: tocca Riprova qui sopra, oppure togli la spunta a chi riceve questa email.",
        ),
      ).toBeTruthy();
      expect(button("Riprendi (2 rimasti)").disabled).toBe(true);
      await userEvent.click(button("Riprova"));
      await enabled("Riprendi (2 rimasti)");
    });

    it("Riprendi waits for the email to be on screen, and says so", async () => {
      await stopped();
      server.board.mockResolvedValue(mixedBoard(withWords("wedding", "Nozze"), anna));
      let show: () => void = () => {};
      const reply = await server.preview({ guestId: "luca" });
      server.preview.mockImplementationOnce(
        () => new Promise((resolve) => (show = () => resolve(reply))),
      );
      await userEvent.click(button("Riprendi (2 rimasti)"));
      expect(
        await screen.findByText("Puoi andare avanti quando l'email qui sopra è pronta."),
      ).toBeTruthy();
      expect(button("Riprendi (2 rimasti)").disabled).toBe(true);
      await waitFor(() => expect(server.preview).toHaveBeenCalledTimes(2));
      await userEvent.click(button("Chiudi anteprima per Luca"));
      expect(screen.getByText("Prima guarda l'email: tocca Anteprima email di Luca.")).toBeTruthy();
      server.preview.mockImplementationOnce(
        () => new Promise((resolve) => (show = () => resolve(reply))),
      );
      await userEvent.click(button("Anteprima email per Luca"));
      await waitFor(() => expect(server.preview).toHaveBeenCalledTimes(3));
      expect(button("Riprendi (2 rimasti)").disabled).toBe(true);
      show();
      await enabled("Riprendi (2 rimasti)");
      expect(screen.queryByText(/quando l'email qui sopra è pronta/)).toBeNull();
    });

    it("Chiudi anteprima closes that email, not the list; with nobody ticked the button stays, off (REV4-15)", async () => {
      server.send.mockResolvedValueOnce({ kind: "skip", why: "changed", what: "subject" });
      dialog();
      await userEvent.click(await screen.findByRole("button", { name: "Manda 3 email" }));
      await enabled("Riprendi (3 rimasti)");
      await userEvent.click(button("Chiudi anteprima per Anna"));
      expect(screen.queryByTitle(/^Anteprima dell'email/)).toBeNull();
      for (const box of screen.getAllByRole("checkbox")) await userEvent.click(box);
      expect(button("Riprendi (0 rimasti)").disabled).toBe(true);
    });
  });

  it("over 12 names is counted on each card, not on the whole group (REV4-9)", async () => {
    const many = Array.from({ length: 14 }, (_, i) =>
      person(
        `p${i}`,
        "Anna",
        i === 0 || i === 8 ? `p${i}@example.test` : null,
        i < 8 ? {} : { partyOnly: true },
      ),
    );
    server.board.mockResolvedValue(board(ledger(), { links: [groupLink] }));
    living(context(many, { links: [linkTo("x", { id: "link-g", groupId: "g", guestId: null })] }), [
      { kind: "group", id: "g", name: "Famiglia Prova", memberIds: many.map((p) => p.id) },
    ]);
    await screen.findByText("1 gruppo, 2 email. Partono tutte oggi.");
    expect(screen.queryByText(/Con più di 12 nomi/)).toBeNull();
  });

  it("a Scegli tu group: one link per invitation, one email per address", async () => {
    const splits = [
      {
        kind: "split",
        id: "s1",
        groupId: "g",
        linkGuestId: null,
        name: "Anna e Luca",
        memberIds: ["anna", "luca"],
      },
      {
        kind: "split",
        id: "s2",
        groupId: "g",
        linkGuestId: "marta",
        name: "Marta Prova",
        memberIds: ["marta"],
      },
    ] as const;
    const links = [
      { id: "link-s1", groupId: null, guestId: null, splitId: "s1" },
      { id: "link-marta", groupId: null, guestId: "marta", splitId: null },
    ];
    server.board
      .mockResolvedValueOnce(board(ledger(), { links: [links[1]] }))
      .mockResolvedValue(board(ledger(), { links }));
    server.prepare.mockImplementation(async ({ linkId }: { linkId: string }) => ({
      ok: true,
      data: {
        drawn: {
          wedding: linkId === "link-s1" ? both.wedding : drawnPart("marta", "Marta"),
          party: null,
        },
        chat: { wedding: null, party: null },
      },
    }));
    living(
      context(guests, { links: [linkTo("marta")] }),
      splits.map((s) => ({ ...s, memberIds: [...s.memberIds] })),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Manda 3 email" }));
    await screen.findByTestId("run-summary");
    expect(server.createLinks).toHaveBeenCalledExactlyOnceWith({ targets: [{ splitId: "s1" }] });
    expect(server.send.mock.calls.map((c) => [c[0].guestId, c[0].linkId])).toEqual([
      ["anna", "link-s1"],
      ["luca", "link-s1"],
      ["marta", "link-marta"],
    ]);
  });

  it("more than a day can take: how many today, the rest over the next days, no date promised (REV4-5)", async () => {
    server.board.mockResolvedValue(board(ledger(), { cap: 1 }));
    dialog();
    expect(
      await screen.findByText(
        /Oggi ne partono 1; le altre 2 nei giorni dopo, al massimo 1 al giorno\./,
      ),
    ).toBeTruthy();
  });

  it("Riprendi: each reason is the true one, and nobody is called the partner (REV4-4)", async () => {
    let answer: (r: EmailReply) => void = () => {};
    server.send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const change = living(context(guests));
    await userEvent.click(await screen.findByRole("button", { name: "Manda 3 email" }));
    await waitFor(() => expect(server.send).toHaveBeenCalledTimes(1));
    await userEvent.click(button("Interrompi"));
    answer(OK);
    await screen.findByText("Fermo a 1 di 3.");
    const leaving = emailCopy(
      { id: "luca", firstName: "Luca", address: "luca@example.test" },
      { status: "claimed" },
    );
    server.board.mockResolvedValue(board(ledger([emailCopy(annaMail), leaving])));
    const no = {
      guestId: "marta",
      status: "no" as const,
      diet: [],
      dietNote: null,
      answeredAt: "2026-12-23T09:00:00Z",
    };
    change(context(guests, { snapshot: { responses: [no] } }));
    await userEvent.click(button("Riprendi (2 rimasti)"));
    await waitFor(() => expect(screen.getByRole("heading").textContent).toBe("Fatto"));
    expect(
      screen.getByText("Stavano partendo: guarda fra poco (1)").closest("details")!.textContent,
    ).toContain("Luca");
    expect(screen.getByText("Da controllare (1)").closest("details")!.textContent).toContain(
      "Marta: Ha risposto No",
    );
    expect(screen.getByTestId("email-all").textContent).not.toContain("partner");
  });
});
