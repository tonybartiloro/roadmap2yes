import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/features/guests/data";
import { loadLatestSent, loadSentInvites } from "./sent-data";

const rpc = (result: { data?: unknown; error?: { code?: string; message?: string } | null }) =>
  ({ rpc: vi.fn().mockResolvedValue({ data: null, error: null, ...result }) }) as unknown as Db & { rpc: ReturnType<typeof vi.fn> };

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ANNA = { part: "wedding", guest_id: id(1), first_name: "Anna", address: null };
const GONE = { part: "wedding", guest_id: null, first_name: null, address: null };
const COPY = {
  id: id(10),
  link_id: null,
  channel: "video",
  event: "wedding",
  sent_at: "2026-12-23T10:00:00.123456+00:00",
  sent_by: id(20),
  style: "fedi",
  palette: 3,
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  time: "16:30",
  place: null,
  people: [ANNA, GONE],
};
const ITEM = { ...COPY, phrase: "Con gioia {vi} invitiamo", message: "Ciao {nomi} {link}", message_text: null };
const NEXT = "2026-12-23T09:00:00.654321+00:00";

const logs = (["log", "info", "warn", "error"] as const).map((name) => ({ name, spy: vi.fn() }));
beforeEach(() => logs.forEach(({ name, spy }) => vi.spyOn(console, name).mockImplementation(spy)));
afterEach(() => {
  for (const { spy } of logs) expect(spy).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe("loadSentInvites", () => {
  it("a page, the person deleted for good included, and the cursor untouched", async () => {
    const db = rpc({ data: { items: [ITEM], next: NEXT } });
    expect(await loadSentInvites(db, { guestIds: [id(1)] })).toEqual({
      ok: true,
      next: NEXT,
      items: [
        {
          id: id(10),
          linkId: null,
          channel: "video",
          event: "wedding",
          sentAt: COPY.sent_at,
          sentBy: id(20),
          style: "fedi",
          palette: 3,
          couple: ["Jolanda", "Tito"],
          date: "2027-06-12",
          time: "16:30",
          place: null,
          people: [
            { part: "wedding", guestId: id(1), firstName: "Anna", address: null },
            { part: "wedding", guestId: null, firstName: null, address: null },
          ],
          phrase: "Con gioia {vi} invitiamo",
          message: "Ciao {nomi} {link}",
          messageText: null,
        },
      ],
    });
    expect(db.rpc).toHaveBeenCalledWith("invite_sent_list", { p_guest_ids: [id(1)] });
  });

  it("asks for the next page", async () => {
    const db = rpc({ data: { items: [], next: null } });
    expect(await loadSentInvites(db, { guestIds: [id(1)], before: NEXT, limit: 5 })).toEqual({ ok: true, items: [], next: null });
    expect(db.rpc).toHaveBeenCalledWith("invite_sent_list", { p_guest_ids: [id(1)], p_before: NEXT, p_limit: 5 });
  });

  it.each([
    ["no answer", null],
    ["a nameless person", { items: [{ ...ITEM, people: [{ ...ANNA, first_name: null }] }], next: null }],
    ["a name without its person", { items: [{ ...ITEM, people: [{ ...ANNA, guest_id: null }] }], next: null }],
    ["nobody", { items: [{ ...ITEM, people: [] }], next: null }],
    ["a style of the other event", { items: [{ ...ITEM, style: "luci" }], next: null }],
    ["an unknown style", { items: [{ ...ITEM, style: "velo" }], next: null }],
    ["a date that does not exist", { items: [{ ...ITEM, date: "2027-02-30" }], next: null }],
    ["a bad cursor", { items: [], next: "ieri" }],
  ])("%s is an error, not an empty archive, and says nothing of the content", async (_, data) => {
    expect(await loadSentInvites(rpc({ data }), { guestIds: [id(1)] })).toEqual({ ok: false, code: "invalid_answer" });
  });
});

describe("loadLatestSent", () => {
  it("the copies and who has which", async () => {
    const result = await loadLatestSent(rpc({ data: { copies: [COPY], latest: { [id(1)]: id(10) } } }));
    expect(result).toMatchObject({ ok: true, copies: [{ id: id(10), date: "2027-06-12" }], byGuest: { [id(1)]: id(10) } });
    expect(result.ok && "phrase" in result.copies[0]!).toBe(false);
  });

  it("nothing sent is an answer; a copy that is not there is an error", async () => {
    expect(await loadLatestSent(rpc({ data: { copies: [], latest: {} } }))).toEqual({ ok: true, copies: [], byGuest: {} });
    expect(await loadLatestSent(rpc({ data: { copies: [], latest: { [id(1)]: id(10) } } }))).toEqual({ ok: false, code: "invalid_answer" });
  });
});

describe("emails, in keys of their own", () => {
  const EMAIL = {
    ...COPY,
    id: id(11),
    channel: "email",
    sent_at: "2026-12-23T10:00:00.1235+00:00",
    people: [{ ...ANNA, address: "anna@example.test" }],
    service: "gmail",
    status: "sent",
    reason: null,
    subject: "L'invito per {nomi}",
  };
  const FAILED = { ...EMAIL, id: id(12), sent_at: "2026-12-23T11:00:00+00:00", status: "failed", reason: "address" };
  const latest = (data: object) => loadLatestSent(rpc({ data: { copies: [COPY], latest: { [id(1)]: id(10) }, ...data } }));

  it("the archive is one list, by the time they left", async () => {
    const texts = { phrase: "Con gioia", message: "Ciao", message_text: null };
    const page = await loadSentInvites(rpc({ data: { items: [ITEM], emails: [{ ...FAILED, ...texts }, { ...EMAIL, ...texts }], next: NEXT } }), {
      guestIds: [id(1)],
    });
    if (!page.ok) throw new Error(page.code);
    expect(page.next).toBe(NEXT);
    // the last two differ by less than a millisecond
    expect(page.items.map((c) => c.id)).toEqual([id(12), id(11), id(10)]);
    expect(page.items[0]).toMatchObject({
      channel: "email",
      email: { service: "gmail", status: "failed", reason: "address", subject: "L'invito per {nomi}" },
    });
    expect(page.items[2]).not.toHaveProperty("email");
  });

  it("the last send is the newer of chat and email; one that did not leave is kept apart", async () => {
    const result = await latest({ emails: [FAILED, EMAIL], email_latest: { [id(1)]: id(12) }, email_received: { [id(1)]: id(11) } });
    if (!result.ok) throw new Error(result.code);
    expect(result.byGuest).toEqual({ [id(1)]: id(11) });
    expect(result.copies.map((c) => c.id)).toEqual([id(11), id(10)]);
    expect(result.emails?.byGuest).toEqual({ [id(1)]: id(12) });
    expect(result.emails?.copies.map((c) => c.id)).toEqual([id(12), id(11)]);
    const older = { ...EMAIL, sent_at: "2026-12-22T10:00:00+00:00" };
    const chatLast = await latest({ emails: [older], email_latest: { [id(1)]: id(11) }, email_received: { [id(1)]: id(11) } });
    expect(chatLast.ok && chatLast.byGuest).toEqual({ [id(1)]: id(10) });
  });

  it.each([
    ["a state nobody knows", { emails: [{ ...EMAIL, status: "read" }] }],
    ["an email that is not there", { emails: [EMAIL], email_latest: { [id(1)]: id(12) } }],
    ["a chat send among the emails", { emails: [COPY] }],
  ])("%s is an error", async (_, data) => {
    expect(await latest(data)).toEqual({ ok: false, code: "invalid_answer" });
  });
});

describe("failures, by code only", () => {
  it.each([
    [{ code: "42501", message: "forbidden" }, { ok: false, code: "forbidden" }],
    [{ code: "PGRST202", message: "x" }, { ok: false, code: "not_migrated" }],
    [{ code: "XX000", message: "Anna" }, { ok: false, code: "error", infra: null }],
    [{ code: "", message: "TypeError: fetch failed" }, { ok: false, code: "error", infra: "unreachable" }],
  ])("%o", async (error, expected) => {
    expect(await loadSentInvites(rpc({ error }), { guestIds: [id(1)] })).toEqual(expected);
    expect(await loadLatestSent(rpc({ error }))).toEqual(expected);
  });
});
