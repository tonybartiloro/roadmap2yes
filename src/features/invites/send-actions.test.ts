import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  auth: { getClaims: vi.fn() },
  rpc: vi.fn(),
  from: vi.fn(),
}));
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2027-01-10T10:00:00Z") }));
vi.mock("@/features/rsvp/actions", () => ({ getLinkUrlAction: vi.fn() }));

import {
  lastSentAction,
  markSentAction,
  openInviteAction,
  prepareInviteAction,
  unmarkSentAction,
} from "./send-actions";

/** Shapes, session and failures without a database; what the functions really do is in the integration test. */

const LINK = "00000000-0000-4000-8000-000000000001";
const part = {
  event: "wedding",
  style: "ceralacca",
  palette: 1,
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  time: "16:30",
  place: null,
  phrase: "Con gioia {vi} invitiamo al nostro matrimonio",
  people: [{ id: LINK, first_name: "Anna" }],
};
const good = {
  linkId: LINK,
  channel: "video",
  drawn: { wedding: part, party: null },
  message: "Ciao {nomi}\n{link}",
};

beforeEach(() => {
  vi.resetAllMocks();
  db.auth.getClaims.mockResolvedValue({ data: { claims: { sub: "u" } } });
});

describe("send actions", () => {
  it.each([
    ["no link", { ...good, linkId: "x" }],
    ["another channel", { ...good, channel: "email" }],
    ["two messages", { ...good, messageText: "Ciao {link}" }],
    ["no message", { ...good, message: undefined }],
    ["a key more", { ...good, now: "2027-01-01T00:00:00Z" }],
    ["a card in the wrong place", { ...good, drawn: { wedding: null, party: part } }],
    ["nobody", { ...good, drawn: { wedding: { ...part, people: [] }, party: null } }],
    ["a mark that is no instant", { ...good, opened: "ieri" }],
  ])("refuses %s before touching the database", async (_, input) => {
    expect(await markSentAction(input)).toMatchObject({ ok: false, code: "invalid" });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("without a session none of them asks anything", async () => {
    db.auth.getClaims.mockResolvedValue({ data: null });
    for (const result of [
      await prepareInviteAction({ linkId: LINK }),
      await markSentAction(good),
      await unmarkSentAction({ sentId: LINK }),
      await openInviteAction({ linkId: LINK }),
      await lastSentAction({ linkId: LINK }),
    ]) {
      expect(result).toMatchObject({ ok: false, code: "session" });
    }
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db.from).not.toHaveBeenCalled();
  });

  it("hands over what was drawn and the instant of the open mark as it is, to the microsecond", async () => {
    db.rpc.mockResolvedValue({ data: { sent_id: LINK, sent_at: "2027-01-10T10:00:00Z" }, error: null });
    const opened = "2027-01-10T09:59:59.123456+00:00";
    expect(await markSentAction({ ...good, opened })).toEqual({
      ok: true,
      data: { sentId: LINK, sentAt: "2027-01-10T10:00:00Z" },
    });
    expect(db.rpc).toHaveBeenCalledWith("invite_mark_sent", {
      p_link_id: LINK,
      p_channel: "video",
      p_drawn: good.drawn,
      p_message: good.message,
      p_now: "2027-01-10T10:00:00.000Z",
      p_opened: opened,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/invitati");
  });

  it.each(["too_many_sent", "invite_changed", "no_couple"])(
    "%s comes back as its code, and nothing is refreshed",
    async (code) => {
      db.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: code } });
      expect(await markSentAction(good)).toMatchObject({ ok: false, code });
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("an unknown error never carries what the database said, and nothing is logged", async () => {
    const logs = (["log", "info", "warn", "error"] as const).map((l) => vi.spyOn(console, l));
    db.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "row of Anna" } });
    const result = await markSentAction(good);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("Anna");
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });

  it("a link opened without a mark means there is no couple", async () => {
    db.rpc.mockResolvedValue({ data: { previous: {}, invited: false }, error: null });
    expect(await openInviteAction({ linkId: LINK })).toMatchObject({ ok: false, code: "no_couple" });
  });
});
