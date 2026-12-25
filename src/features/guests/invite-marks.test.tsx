// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SentCopy } from "@/domain/invites/sent";
import { DEFAULT_SETTINGS, NO_TEXTS } from "@/features/invites/data";
import type { RsvpLink, RsvpSnapshot } from "@/features/rsvp/view";
import type { GuestView } from "./data";
import { GuestsScreen } from "./GuestsScreen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/invitati",
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  Toaster: () => null,
}));
vi.mock("./actions", () => ({}));
vi.mock("./seats-actions", () => ({}));
vi.mock("@/features/rsvp/actions", () => ({}));
vi.mock("@/features/invites/actions", () => ({}));
vi.mock("@/features/invites/fonts", () => ({ inviteFonts: {}, inviteFontClassName: "" }));
vi.mock("@/features/invites/public/player", () => ({
  motionChoice: () => "reduced",
  createInvitePlayer: () => ({
    show() {},
    play() {},
    dispose() {},
    freeze() {},
    stats: () => null,
  }),
}));
// the sheets have their own tests: here only what the screen hands to them
type SheetProps = {
  linkId?: string;
  firstNames: string[];
  onSplitGroup?: () => void;
  archive?: React.ReactNode;
  email?: React.ReactNode;
};
vi.mock("@/features/invites/couple/EmailStatus", () => ({
  EmailSheet: (p: { firstNames: string[]; jobs: { state: string }[] }) => (
    <p>{`email di ${p.firstNames.join()}: ${p.jobs.map((j) => (j.state === "chat" ? "sent-in-chat" : j.state)).join()}`}</p>
  ),
}));
vi.mock("@/features/invites/couple/EmailAllDialog", () => ({
  EmailAllDialog: () => <div role="dialog" aria-label="Manda a tutti" />,
}));
vi.mock("@/features/invites/couple/SendInviteSheet", () => ({
  SendInviteSheet: (p: SheetProps) => (
    <div role="dialog" aria-label="Manda l'invito">
      {`${p.linkId} per ${p.firstNames.join()}`}
      <button onClick={p.onSplitGroup}>{p.onSplitGroup ? "Dividi" : "niente da dividere"}</button>
      {p.email}
      {p.archive}
    </div>
  ),
}));
vi.mock("@/features/invites/couple/SentInvites", () => ({
  SentInvites: (p: object) => <pre data-testid="archive">{JSON.stringify(p)}</pre>,
  SentInvitesSheet: (p: object) => (
    <pre role="dialog" aria-label="Inviti mandati">
      {JSON.stringify(p)}
    </pre>
  ),
}));
vi.mock("@/features/rsvp/LinkSheet", () => ({
  LinkSheet: (p: SheetProps) => (
    <div role="dialog" aria-label="Link">
      <button onClick={p.onSplitGroup}>Dividi</button>
      {p.archive}
    </div>
  ),
}));
vi.mock("@/features/rsvp/SplitGroupSheet", () => ({
  SplitGroupSheet: (p: { groupId: string }) => (
    <div role="dialog" aria-label={`Divisione di ${p.groupId}`} />
  ),
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
afterEach(cleanup);

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [ANNA, LUCA, SOFIA, MARTA] = [id(1), id(2), id(3), id(4)];
const person = (guestId: string, firstName: string, groupId: string | null = null): GuestView => ({
  id: guestId,
  firstName,
  lastName: "Prova",
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId,
  tableId: null,
  deletedAt: null,
  version: 1,
});
const SENT = "2026-12-20T10:00:00Z";
const link = (linkId: string, over: Partial<RsvpLink>): RsvpLink => ({
  id: linkId,
  groupId: null,
  guestId: null,
  working: true,
  revokedAt: null,
  sharedAt: SENT,
  inviteAt: SENT,
  createdAt: SENT,
  ...over,
});
const copyOf = (
  copyId: string,
  linkId: string,
  people: [string, string][],
  date: string,
): SentCopy => ({
  id: copyId,
  linkId,
  channel: "video",
  event: "wedding",
  sentAt: SENT,
  sentBy: "u1",
  style: "ceralacca",
  palette: 1,
  couple: ["Jolanda", "Tito"],
  date,
  time: null,
  place: null,
  people: people.map(([guestId, firstName]) => ({
    part: "wedding",
    guestId,
    firstName,
    address: null,
  })),
});

/** Famiglia Prova (Anna, Luca): sent with another date. Sofia: sent, nothing changed. Marta: her link is dead. */
function screenProps(over: { canWrite?: boolean; sent?: boolean; splits?: boolean } = {}) {
  const { canWrite = true, sent = true, splits = true } = over;
  return {
    snapshot: {
      guests: [
        person(ANNA, "Anna", "g1"),
        person(LUCA, "Luca", "g1"),
        person(SOFIA, "Sofia"),
        person(MARTA, "Marta"),
      ],
      groups: [{ id: "g1", name: "Famiglia Prova", deletedAt: null, version: 1 }],
      tables: [],
    } as never,
    partners: { a: "Jolanda", b: "Tito" },
    canWrite,
    rsvp: {
      snapshot: {
        expiresOn: null,
        links: [link("l1", { groupId: "g1" }), link("l2", { guestId: SOFIA })],
        resendGuestIds: [MARTA],
        responses: [],
        ...(splits ? { splits: [], peopleOrder: [ANNA, LUCA, SOFIA, MARTA] } : {}),
      } satisfies RsvpSnapshot,
      now: "2026-12-23T10:00:00Z",
      couple: ["Jolanda", "Tito"],
      canWrite,
    },
    invites: {
      state: {
        settings: DEFAULT_SETTINGS,
        texts: NO_TEXTS,
        date: "2027-06-19",
        datePeriod: false,
        place: null,
        openLinkIds: ["l1", "l2"],
      },
      partnerA: "Jolanda",
      partnerB: "Tito",
      ...(sent
        ? {
            sent: {
              latest: {
                copies: [
                  copyOf(
                    "c1",
                    "l1",
                    [
                      [ANNA, "Anna"],
                      [LUCA, "Luca"],
                    ],
                    "2027-06-12",
                  ),
                  copyOf("c2", "l2", [[SOFIA, "Sofia"]], "2027-06-19"),
                  copyOf("c3", "gone", [[MARTA, "Marta"]], "2027-06-12"),
                ],
                byGuest: { [ANNA]: "c1", [LUCA]: "c1", [SOFIA]: "c2", [MARTA]: "c3" },
              },
              senders: { u1: "Jolanda" },
            },
          }
        : {}),
    },
  };
}
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const rowOf = (name: string) =>
  screen.getAllByTestId("guest-row").find((r) => r.textContent?.includes(name))!;
/** The sheet of one person, where "Il suo invito" is (design §7). */
const openPerson = (name: string) =>
  userEvent.click(within(rowOf(name)).getAllByRole("button")[0]!);
/** "Azioni" of the group: everything after its first button. */
const groupActions = () => userEvent.click(button("Azioni del gruppo Famiglia Prova")!);
const openGroupLink = async () => {
  await groupActions();
  await userEvent.click(
    await screen.findByRole("button", { name: "Invia il link di Famiglia Prova" }),
  );
};

describe("one mark per recipient in the list (AC12, AC16)", () => {
  it("Da rimandare with its reason, Condiviso, and Il link non funziona più", async () => {
    render(<GuestsScreen {...screenProps()} />);
    const family = screen.getAllByTestId("guest-group")[0]!;
    // the line of the invitation, and the line a closed group shows on a phone
    expect(within(family).getAllByText("Da rimandare").length).toBeGreaterThan(0);
    expect(within(family).getByText("Aveva la data 12 giugno 2027")).toBeTruthy();
    expect(within(family).queryByText(/Condiviso/)).toBeNull();
    expect(button(/^Famiglia Prova, .*, da rimandare$/)).toBeTruthy();
    // a good invitation has nothing to do: the row says nothing, the sheet of the person does
    expect(rowOf("Sofia").textContent).not.toContain("Condiviso");
    expect(rowOf("Marta").textContent).toContain("Il link non funziona più");
    expect(
      screen.getAllByTestId("guest-group").filter((g) => g.textContent?.includes("Da rimandare")),
    ).toHaveLength(1);
    await openPerson("Sofia");
    expect(screen.getByText("Invito: link personale, condiviso il 20 dicembre")).toBeTruthy();
  });

  it("a good link has Manda l'invito and Link; a dead one Nuovo link and what was sent", async () => {
    render(<GuestsScreen {...screenProps()} />);
    expect(button("Manda l'invito a Famiglia Prova")).toBeTruthy();
    await groupActions();
    expect(
      (await screen.findByRole("button", { name: "Invia il link di Famiglia Prova" })).textContent,
    ).toBe("Link");
    cleanup();
    render(<GuestsScreen {...screenProps()} />);
    await openPerson("Marta");
    expect(button("Nuovo link per Marta Prova")).toBeTruthy();
    expect(button("Manda l'invito a Marta Prova")).toBeNull();
    expect(button("Inviti mandati a Marta Prova")).toBeTruthy();
  });

  it("without the archive (old database, failed read) the rows are those of before", () => {
    render(<GuestsScreen {...screenProps({ sent: false })} />);
    expect(screen.queryByText("Da rimandare")).toBeNull();
    expect(button("Invia il link di Famiglia Prova")?.textContent).toBe("Invia il link");
    expect(button(/^(Manda l'invito|Inviti mandati)/)).toBeNull();
    expect(rowOf("Marta").textContent).toContain("Il link non funziona più");
  });
});

describe("Scegli tu: one mark per invitation of the group", () => {
  /** Anna: sent with another date. Luca: sent, nothing changed. Sofia: her link is dead. Marta: never sent. */
  function divided(canWrite = true) {
    const base = screenProps({ canWrite });
    const people = [
      person(ANNA, "Anna", "g1"),
      person(LUCA, "Luca", "g1"),
      person(SOFIA, "Sofia", "g1"),
      person(MARTA, "Marta", "g1"),
    ];
    const splitOf = (splitId: string, guestId: string) => ({
      id: splitId,
      groupId: "g1",
      originGuestId: null,
      guestIds: [guestId],
    });
    return {
      ...base,
      snapshot: {
        guests: people,
        groups: [
          { id: "g1", name: "Famiglia Prova", deletedAt: null, version: 1, rsvpMode: "custom" },
        ],
        tables: [],
      } as never,
      rsvp: {
        ...base.rsvp,
        snapshot: {
          ...base.rsvp.snapshot,
          links: [
            link("l1", { splitId: "s1" }),
            link("l2", { splitId: "s2" }),
            link("l4", { splitId: "s4", sharedAt: null, inviteAt: null }),
          ],
          resendGuestIds: [SOFIA],
          splits: [
            splitOf("s1", ANNA),
            splitOf("s2", LUCA),
            splitOf("s3", SOFIA),
            splitOf("s4", MARTA),
          ],
        },
      },
      invites: {
        ...base.invites,
        sent: {
          latest: {
            copies: [
              copyOf("c1", "l1", [[ANNA, "Anna"]], "2027-06-12"),
              copyOf("c2", "l2", [[LUCA, "Luca"]], "2027-06-19"),
              copyOf("c3", "gone", [[SOFIA, "Sofia"]], "2027-06-12"),
            ],
            byGuest: { [ANNA]: "c1", [LUCA]: "c2", [SOFIA]: "c3" },
          },
          senders: { u1: "Jolanda" },
        },
      },
    };
  }
  /** Mark (with its reason) and buttons of each row. */
  const rows = () =>
    screen.getAllByTestId("invitation-row").map((r) => [
      r.querySelector("p + p")!.textContent,
      ...within(r)
        .queryAllByRole("button")
        .map((b) => b.getAttribute("aria-label")),
    ]);

  it("each row has its own mark, reason and buttons; the title of the group has none", () => {
    render(<GuestsScreen {...divided()} />);
    expect(rows()).toEqual([
      [
        "Da rimandareAveva la data 12 giugno 2027",
        "Manda l'invito a Anna Prova",
        "Invia il link di Anna Prova",
      ],
      ["Condiviso il 20 dicembre", "Manda l'invito a Luca Prova", "Invia il link di Luca Prova"],
      ["Il link non funziona più", "Inviti mandati a Sofia Prova", "Nuovo link per Sofia Prova"],
      ["Da condividere", "Manda l'invito a Marta Prova", "Invia il link di Marta Prova"],
    ]);
    expect(button(/^Famiglia Prova/)).toBeTruthy();
    expect(button(/^Famiglia Prova.*da rimandare/)).toBeNull();
  });

  it("read only: the same marks, and only what was sent", () => {
    render(<GuestsScreen {...divided(false)} />);
    expect(rows().map((r) => r.slice(1))).toEqual([
      ["Inviti mandati a Anna Prova"],
      ["Inviti mandati a Luca Prova"],
      ["Inviti mandati a Sofia Prova"],
      [],
    ]);
  });
});

describe("the sheets", () => {
  it("the sheet of the link gets the archive too, for its own Manda l'invito", async () => {
    render(<GuestsScreen {...screenProps()} />);
    await openGroupLink();
    expect(JSON.parse((await screen.findByTestId("archive")).textContent!)).toMatchObject({
      guestIds: [ANNA, LUCA],
      disclosure: true,
    });
  });

  it("Manda l'invito opens the sending sheet on the link, with the archive of its people", async () => {
    render(<GuestsScreen {...screenProps()} />);
    await userEvent.click(button("Manda l'invito a Famiglia Prova")!);
    expect((await screen.findByRole("dialog", { name: "Manda l'invito" })).textContent).toContain(
      "l1 per Anna,Luca",
    );
    expect(JSON.parse(screen.getByTestId("archive").textContent!)).toEqual({
      guestIds: [ANNA, LUCA],
      sentAt: SENT,
      open: true,
      senders: { u1: "Jolanda" },
      version: "c1,c1",
      disclosure: true,
    });
  });

  it("a video only downloaded: row, archive and summary all say not sent (REV3-7)", async () => {
    const base = screenProps();
    const opened = {
      ...base,
      rsvp: {
        ...base.rsvp,
        snapshot: {
          ...base.rsvp.snapshot,
          links: [link("l1", { groupId: "g1", sharedAt: null })],
          resendGuestIds: [],
        },
      },
      invites: {
        ...base.invites,
        state: { ...base.invites.state, openLinkIds: [] },
        sent: { latest: { copies: [], byGuest: {} }, senders: {} },
      },
    };
    render(<GuestsScreen {...opened} />);
    expect(
      within(screen.getAllByTestId("guest-group")[0]!).getByText("Da condividere"),
    ).toBeTruthy();
    await userEvent.click(button("Manda l'invito a Famiglia Prova")!);
    expect(JSON.parse((await screen.findByTestId("archive")).textContent!)).toMatchObject({
      sentAt: null,
      open: true,
    });
    await userEvent.click(screen.getByRole("tab", { name: "Inviti" }));
    expect((await screen.findByTestId("invite-counts")).textContent).toBe(
      "Mandati 0 · Da mandare 3",
    );
  });

  it("a refresh without the last sends (that one read failed) does not take away the sheet at work (REV3-10)", async () => {
    const { rerender } = render(<GuestsScreen {...screenProps()} />);
    await userEvent.click(button("Manda l'invito a Famiglia Prova")!);
    const open = await screen.findByRole("dialog", { name: "Manda l'invito" });
    rerender(<GuestsScreen {...screenProps({ sent: false })} />);
    expect(screen.getByRole("dialog", { name: "Manda l'invito" })).toBe(open);
  });

  it("Dividi il gruppo opens the division, from the sending sheet and from the sheet of the link", async () => {
    for (const open of [
      () => userEvent.click(button("Manda l'invito a Famiglia Prova")!),
      openGroupLink,
    ]) {
      render(<GuestsScreen {...screenProps()} />);
      await open();
      await userEvent.click(await screen.findByRole("button", { name: "Dividi" }));
      expect(screen.getAllByRole("dialog").map((d) => d.getAttribute("aria-label"))).toEqual([
        "Divisione di g1",
      ]);
      cleanup();
    }
  });

  it("nothing to divide for a person alone, or on an old database", async () => {
    const { unmount } = render(<GuestsScreen {...screenProps()} />);
    await openPerson("Sofia");
    await userEvent.click(button("Manda l'invito a Sofia Prova")!);
    expect(await screen.findByText("niente da dividere")).toBeTruthy();
    unmount();
    render(<GuestsScreen {...screenProps({ splits: false })} />);
    await userEvent.click(button("Manda l'invito a Famiglia Prova")!);
    expect(await screen.findByText("niente da dividere")).toBeTruthy();
  });

  it("read only: no command, but Inviti mandati opens on its own", async () => {
    render(<GuestsScreen {...screenProps({ canWrite: false })} />);
    expect(button(/^(Manda l'invito|Invia il link|Nuovo link)/)).toBeNull();
    await userEvent.click(button("Inviti mandati a Famiglia Prova")!);
    const sheet = await screen.findByRole("dialog", { name: "Inviti mandati" });
    expect(JSON.parse(sheet.textContent!)).toMatchObject({
      guestIds: [ANNA, LUCA],
      firstNames: ["Anna", "Luca"],
    });
  });
});

describe("emails to guests", () => {
  /** Sofia has an address; Anna and Luca do not. */
  const withEmail = (
    service: "on" | "off" | "unknown",
    over: { canWrite?: boolean; date?: string | null } = {},
  ) => {
    const base = screenProps({ canWrite: over.canWrite ?? true });
    const { guests, ...rest } = base.snapshot as unknown as { guests: GuestView[] };
    return {
      ...base,
      snapshot: {
        ...rest,
        guests: guests.map((g) => (g.id === SOFIA ? { ...g, email: "sofia@example.test" } : g)),
      } as never,
      invites: {
        ...base.invites,
        email: service,
        state: { ...base.invites.state, ...(over.date === undefined ? {} : { date: over.date }) },
      },
    };
  };

  it("on: Manda per email where there is an address, and its sheet; elsewhere the sheet says what is missing", async () => {
    render(<GuestsScreen {...withEmail("on")} />);
    await openPerson("Sofia");
    expect(screen.getAllByRole("button", { name: /^Manda per email/ })).toHaveLength(1);
    await userEvent.click(button("Manda per email")!);
    expect(await screen.findByText("email di Sofia: sent-in-chat")).toBeTruthy();
    cleanup();
    render(<GuestsScreen {...withEmail("on")} />);
    await userEvent.click(button("Manda l'invito a Famiglia Prova")!);
    await userEvent.click(await screen.findByRole("button", { name: "Apri la scheda di Luca" }));
    expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("Luca");
  });

  it("the sheet of the person says what became of it, and leads to the email", async () => {
    render(<GuestsScreen {...withEmail("on")} />);
    await openPerson("Sofia");
    expect(
      await screen.findByText("Email con l'invito: ha già l'invito in chat, dal 20 dicembre"),
    ).toBeTruthy();
    await userEvent.click(button("Manda per email")!);
    expect(await screen.findByText(/^email di Sofia/)).toBeTruthy();
  });

  it.each([
    ["off", {}],
    ["unknown", {}],
    ["on", { canWrite: false }],
    ["on", { date: null }],
  ] as const)(
    "%s %o: nothing that cannot work is offered, and the chat stays",
    async (service, over) => {
      render(<GuestsScreen {...withEmail(service, over)} />);
      await openPerson("Sofia");
      expect(button(/^Manda per email/)).toBeNull();
      if (!("canWrite" in over)) expect(button("Manda l'invito a Sofia Prova")).toBeTruthy();
    },
  );

  it("subject and text of the email are there for who can only read, and when the sends could not be read (REV4-7)", async () => {
    const readOnly = withEmail("on", { canWrite: false });
    const unread = Object.fromEntries(
      Object.entries(withEmail("on").invites).filter(([key]) => key !== "sent"),
    );
    for (const props of [readOnly, { ...withEmail("on"), invites: unread as never }]) {
      render(<GuestsScreen {...props} />);
      await userEvent.click(screen.getByRole("tab", { name: "Inviti" }));
      await userEvent.click(await screen.findByRole("tab", { name: "Email" }));
      // who can only read sees the finished email and nothing to open its fields with
      expect(screen.getByTestId("finished-email").textContent).toContain("Apri l'invito");
      if (props === readOnly) {
        expect(button("Modifica il messaggio")).toBeNull();
      } else {
        await userEvent.click(button("Modifica il messaggio")!);
        expect(screen.getByLabelText("Oggetto dell'email")).toBeTruthy();
        expect(screen.getByLabelText("Testo dell'email")).toBeTruthy();
      }
      // who reads has no button; with the sends not read there is the chat alone
      expect(button("Manda gli inviti")).toBeNull();
      cleanup();
    }
  });

  it("the tab leads to Manda a tutti, which survives a refresh that could not read the sends", async () => {
    const { rerender } = render(<GuestsScreen {...withEmail("on")} />);
    await userEvent.click(screen.getByRole("tab", { name: "Inviti" }));
    await userEvent.click(await screen.findByRole("button", { name: "Manda gli inviti" }));
    await userEvent.click(await screen.findByRole("button", { name: "Manda a tutti per email" }));
    const all = await screen.findByRole("dialog", { name: "Manda a tutti" });
    rerender(<GuestsScreen {...screenProps({ sent: false })} />);
    expect(screen.getByRole("dialog", { name: "Manda a tutti" })).toBe(all);
  });
});

describe("In chat, uno alla volta", () => {
  it("goes to Persone and opens Invia i link (AC4)", async () => {
    render(<GuestsScreen {...screenProps()} />);
    await userEvent.click(screen.getByRole("tab", { name: "Inviti" }));
    await userEvent.click(await screen.findByRole("button", { name: "Manda in chat" }));
    await waitFor(() =>
      expect(
        screen.getByRole("tab", { name: "Persone", hidden: true }).getAttribute("aria-selected"),
      ).toBe("true"),
    );
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });
});

describe("Da rimandare of the summary", () => {
  it("the count, and the way to those recipients, by group, with the focus on the filter", async () => {
    render(<GuestsScreen {...screenProps()} />);
    await userEvent.click(screen.getByRole("tab", { name: "Inviti" }));
    expect((await screen.findByTestId("invite-counts")).textContent).toBe(
      "Mandati 1 · Da mandare 1 · Da rimandare 1",
    );
    await userEvent.click(button("1 da rimandare, vedi chi sono")!);
    expect(screen.getByRole("tab", { name: "Persone" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getAllByTestId("guest-group")).toHaveLength(1);
    expect(screen.getByText("Aveva la data 12 giugno 2027")).toBeTruthy();
    expect(button("Manda l'invito a Famiglia Prova")).toBeTruthy();
    expect(screen.getAllByTestId("guest-row").map((r) => r.textContent)).toHaveLength(2);
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("aria-label")).toBe(
        "Rimuovi filtro Link: Da rimandare",
      ),
    );
  });
});
