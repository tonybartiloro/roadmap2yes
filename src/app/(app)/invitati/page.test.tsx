import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InvitesProps } from "@/features/guests/GuestsScreen";
import GuestsRoute from "./page";

/** The page with the archive of the invitations sent: there, not there yet, or not readable (FEAT-2026-026, T21). */
const reads = vi.hoisted(() => ({ latest: vi.fn(), invites: vi.fn(), service: vi.fn(), column: vi.fn(), card: vi.fn(), programme: vi.fn() }));
vi.mock("@/features/invites/save-the-date/data", () => ({ loadSaveTheDate: reads.card }));
vi.mock("@/features/programme/data", () => ({ loadProgrammeEntry: reads.programme }));
vi.mock("@/lib/email", () => ({ loadEmailState: reads.service }));
vi.mock("server-only", () => ({}));
vi.mock("@/features/guests/GuestsScreen", () => ({ GuestsScreen: () => null }));
vi.mock("./LoadError", () => ({ LoadError: () => null }));
vi.mock("@/features/guests/data", () => ({
  canReadGuests: async () => true,
  loadGuests: async () => ({ guests: [], groups: [], tables: [] }),
  GuestsLoadError: class extends Error {},
}));
vi.mock("@/features/invites/data", async (original) => ({
  ...(await original<typeof import("@/features/invites/data")>()),
  loadInvites: reads.invites,
}));
vi.mock("@/features/invites/sent-data", () => ({ loadLatestSent: reads.latest }));
vi.mock("@/features/rsvp/data", () => ({ loadRsvp: async () => null, RsvpLoadError: class extends Error {} }));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2026-12-23T10:00:00Z") }));
vi.mock("@/features/guests/server", () => ({
  pageContext: async () => ({
    db: {
      from: (table: string) =>
        table === "wedding_partners"
          ? {
              select: async () => ({
                data: [
                  { user_id: "u1", slot: "A", first_name: "Jolanda", last_name: "Prova", label: null },
                  { user_id: null, slot: "B", first_name: "Tito", last_name: null, label: null },
                ],
              }),
            }
          : table === "sent_invites"
            ? { select: () => ({ limit: reads.column }) }
            : { select: () => ({ limit: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) },
    },
  }),
}));

const log = vi.spyOn(console, "error").mockImplementation(() => {});
const open = async () => {
  const page = (await GuestsRoute({ searchParams: Promise.resolve({}) })) as ReactElement<{ invites?: InvitesProps }>;
  return page.props.invites;
};
const LATEST = { copies: [], byGuest: {} };

beforeEach(() => {
  reads.invites.mockResolvedValue({ openLinkIds: [] });
  reads.latest.mockReset().mockResolvedValue({ ok: true, ...LATEST });
  reads.service.mockResolvedValue({ state: "on" });
  reads.column.mockResolvedValue({ data: [], error: null });
  reads.card.mockReset().mockResolvedValue(null);
  reads.programme.mockReset().mockResolvedValue(null);
});
afterEach(() => log.mockClear());

describe("/invitati and the invitations sent", () => {
  it("reads the last sends once and names who sent them", async () => {
    expect(await open()).toMatchObject({ partnerA: "Jolanda", sent: { latest: LATEST, senders: { u1: "Jolanda" } } });
    expect(reads.latest).toHaveBeenCalledTimes(1);
  });

  it("a link with a copy was sent on, even if its marks do not say so any more (REV3-7)", async () => {
    reads.invites.mockResolvedValue({ openLinkIds: ["l1"] });
    const copies = [{ linkId: "l1" }, { linkId: "l2" }, { linkId: null }];
    reads.latest.mockResolvedValue({ ok: true, copies, byGuest: {} });
    expect((await open())?.state).toEqual({ openLinkIds: ["l1", "l2"] });
    expect(reads.latest).toHaveBeenCalledTimes(1); // the read the page makes already
  });

  it("the emails sent and the state of the service go to the screen; unknown is not off", async () => {
    const emails = { copies: [], byGuest: { g: "e" } };
    reads.latest.mockResolvedValue({ ok: true, ...LATEST, emails });
    reads.service.mockResolvedValue({ state: "unknown" });
    expect(await open()).toMatchObject({ email: "unknown", sent: { latest: { emails } } });
  });

  it("a database of release 3: no emails anywhere, the archive of the chat as before", async () => {
    reads.column.mockResolvedValue({ data: null, error: { code: "42703" } });
    const invites = await open();
    expect(invites).not.toHaveProperty("email");
    expect(invites).toHaveProperty("sent");
  });

  it("the emails are there but could not be asked about: unknown, not missing", async () => {
    reads.column.mockResolvedValue({ data: null, error: { code: "57014" } });
    expect((await open())?.email).toBe("unknown");
  });

  it("the tables are not there yet: the tab of before, without marks and without noise", async () => {
    reads.latest.mockResolvedValue({ ok: false, code: "not_migrated" });
    const invites = await open();
    expect(invites?.state).toEqual({ openLinkIds: [] });
    expect(invites).not.toHaveProperty("sent");
    expect(invites?.archive).toBe(false); // the sheets send as in release 2 (REV3-5)
    expect(log).not.toHaveBeenCalled();
  });

  it("save the date: its data; none on a database without it; a failed read keeps the entry point", async () => {
    expect(await open()).not.toHaveProperty("saveTheDate");
    reads.card.mockResolvedValue({ cards: [] });
    expect((await open())?.saveTheDate).toEqual({ cards: [] });
    reads.card.mockRejectedValue(new Error("Anna"));
    expect((await open())?.saveTheDate).toBe("error");
    expect(log.mock.calls).toEqual([["invitati: save the date load failed"]]);
  });

  it("programme of the day: its box's facts; none on a database without it (FEAT-2026-037)", async () => {
    expect(await open()).not.toHaveProperty("programme");
    reads.programme.mockResolvedValue({ count: 7, visible: true, canWrite: true });
    expect((await open())?.programme).toEqual({ count: 7, visible: true, canWrite: true });
  });

  it("?scheda=save-the-date asks for the sheet, anything else does not", async () => {
    const asked = async (scheda?: string) => {
      const page = (await GuestsRoute({ searchParams: Promise.resolve(scheda ? { scheda } : {}) })) as ReactElement<{
        openSaveTheDate: boolean;
      }>;
      return page.props.openSaveTheDate;
    };
    expect([await asked("save-the-date"), await asked("altro"), await asked()]).toEqual([true, false, false]);
  });

  it("?vista=inviti (the tile of Home) opens the Inviti tab, Sala and the list do not", async () => {
    const asked = async (vista?: string) => {
      const page = (await GuestsRoute({ searchParams: Promise.resolve(vista ? { vista } : {}) })) as ReactElement<{
        openInvites: boolean;
      }>;
      return page.props.openInvites;
    };
    expect([await asked("inviti"), await asked("sala"), await asked()]).toEqual([true, false, false]);
  });

  it("the read fails, even by throwing: the same, with a fixed code in the log", async () => {
    reads.latest.mockResolvedValue({ ok: false, code: "invalid_answer" });
    const unread = await open();
    expect(unread).not.toHaveProperty("sent");
    expect(unread?.archive).not.toBe(false); // it is there, only not readable now
    reads.latest.mockRejectedValue(new Error("Anna"));
    expect((await open())?.state).toEqual({ openLinkIds: [] });
    expect(log.mock.calls).toEqual([
      ["invitati: sent invites load failed (invalid_answer)"],
      ["invitati: sent invites load failed (error)"],
    ]);
  });
});
