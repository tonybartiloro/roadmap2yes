// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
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
// the sheets themselves are tested in rsvp/: here only what the screen hands to them
const seen = vi.hoisted(() => ({ link: [] as unknown[], queue: [] as unknown[] }));
vi.mock("@/features/rsvp/LinkSheet", () => ({
  LinkSheet: (props: { invite?: unknown }) => {
    seen.link.push(props.invite);
    return <p>sheet del link</p>;
  },
}));
vi.mock("@/features/rsvp/QueueSheet", () => ({
  QueueSheet: (props: {
    invite?: unknown;
    recipients: readonly unknown[];
    onSplitGroup?: (recipient: unknown) => void;
  }) => {
    seen.queue.push(props.invite);
    return (
      <>
        <p>sheet della coda</p>
        {props.onSplitGroup ? (
          <button onClick={() => props.onSplitGroup!(props.recipients[0])}>dividi dalla coda</button>
        ) : null}
      </>
    );
  },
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
afterEach(() => {
  cleanup();
  seen.link.length = 0;
  seen.queue.length = 0;
});

const person = (id: string, firstName: string, extra: Partial<GuestView> = {}): GuestView => ({
  id,
  firstName,
  lastName: "Rossi",
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId: "g1",
  tableId: null,
  deletedAt: null,
  version: 1,
  ...extra,
});
const snapshot = {
  guests: [
    person("00000000-0000-4000-8000-000000000001", "Anna"),
    person("00000000-0000-4000-8000-000000000002", "Luca", { partyOnly: true }),
  ],
  groups: [{ id: "g1", name: "Famiglia Rossi", deletedAt: null, version: 1 }],
  tables: [],
} as never;
const link: RsvpLink = {
  id: "l1",
  groupId: "g1",
  guestId: null,
  working: true,
  revokedAt: null,
  sharedAt: null,
  createdAt: "2027-01-01T00:00:00Z",
};
const rsvp = (links: RsvpLink[]) => ({
  snapshot: {
    expiresOn: "2027-10-03",
    links,
    resendGuestIds: [],
    responses: [],
  } satisfies RsvpSnapshot,
  now: "2027-01-10T10:00:00Z",
  couple: ["Jolanda", "Tito"],
  canWrite: true,
});
const data = {
  settings: DEFAULT_SETTINGS,
  texts: NO_TEXTS,
  date: null,
  datePeriod: false,
  place: null,
  openLinkIds: [],
};
const invites = { state: data, partnerA: "Jolanda", partnerB: "Tito" } as const;
const partners = { a: "Jolanda", b: "Tito" };

describe("the screen hands the invitation to the sheets (AC19)", () => {
  it("the link sheet gets the choices, the partners and the live people", async () => {
    render(
      <GuestsScreen
        snapshot={snapshot}
        partners={partners}
        canWrite
        rsvp={rsvp([link])}
        invites={invites}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Invia il link di Famiglia Rossi" }));
    const invite = seen.link.at(-1) as {
      data: unknown;
      partnerA: string;
      partnerB: string;
      guests: { firstName: string; partyOnly?: boolean }[];
    };
    expect(invite.data).toBe(data);
    expect([invite.partnerA, invite.partnerB]).toEqual(["Jolanda", "Tito"]);
    expect(invite.guests.map((g) => g.firstName)).toEqual(["Anna", "Luca"]);
    expect(invite.guests[1]!.partyOnly).toBe(true);
  });

  it("the queue gets it too", async () => {
    render(
      <GuestsScreen
        snapshot={snapshot}
        partners={partners}
        canWrite
        rsvp={rsvp([])}
        invites={invites}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Invia i link" }));
    expect(screen.getByText("sheet della coda")).toBeTruthy();
    expect((seen.queue.at(-1) as { partnerA: string }).partnerA).toBe("Jolanda");
    // the schema has no divisions: no "Dividi il gruppo" to offer
    expect(screen.queryByRole("button", { name: "dividi dalla coda" })).toBeNull();
  });

  it.each([
    [invites, true],
    [{ ...invites, archive: false }, false],
  ])("both sheets know whether the database has the archive (REV3-5)", async (its, archive) => {
    const props = { snapshot, partners, canWrite: true, invites: its };
    const { unmount } = render(<GuestsScreen {...props} rsvp={rsvp([link])} />);
    await userEvent.click(screen.getByRole("button", { name: "Invia il link di Famiglia Rossi" }));
    expect(seen.link.at(-1)).toMatchObject({ archive });
    unmount();
    render(<GuestsScreen {...props} rsvp={rsvp([])} />);
    await userEvent.click(screen.getByRole("button", { name: "Invia i link" }));
    expect(seen.queue.at(-1)).toMatchObject({ archive });
  });

  it("'Dividi il gruppo' in the queue (over 12 names) puts the division in its place", async () => {
    const base = rsvp([]);
    render(
      <GuestsScreen
        snapshot={snapshot}
        partners={partners}
        canWrite
        rsvp={{ ...base, snapshot: { ...base.snapshot, splits: [], peopleOrder: [] } }}
        invites={invites}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Invia i link" }));
    await userEvent.click(screen.getByRole("button", { name: "dividi dalla coda" }));
    expect(screen.queryByText("sheet della coda")).toBeNull();
    expect(await screen.findByRole("dialog", { name: /Dividi/ })).toBeTruthy();
  });

  it("without the invitations (old schema) or after a failed read, the sheets get nothing: today's send", async () => {
    const { unmount } = render(
      <GuestsScreen snapshot={snapshot} partners={partners} canWrite rsvp={rsvp([link])} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Invia il link di Famiglia Rossi" }));
    expect(seen.link.at(-1)).toBeUndefined();
    unmount();
    render(
      <GuestsScreen
        snapshot={snapshot}
        partners={partners}
        canWrite
        rsvp={rsvp([link])}
        invites={{ state: "error", partnerA: null, partnerB: null }}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Invia il link di Famiglia Rossi" }));
    expect(seen.link.at(-1)).toBeUndefined();
  });
});
