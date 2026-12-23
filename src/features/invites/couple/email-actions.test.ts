import { beforeEach, describe, expect, it, vi } from "vitest";
import { emailBoardAction } from "./email-actions";

const fake = vi.hoisted(() => ({
  user: "u1" as string | null,
  usage: null as unknown,
  linksError: null as { code: string } | null,
  calls: [] as unknown[][],
  latest: vi.fn(),
  invites: vi.fn(),
  service: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/email", () => ({ loadEmailState: fake.service }));
vi.mock("../data", () => ({ loadInvites: fake.invites }));
vi.mock("../sent-data", () => ({ loadLatestSent: fake.latest }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: fake.user ? { claims: { sub: fake.user } } : null }) },
    rpc: async (name: string, args: unknown) => {
      fake.calls.push(["rpc", name, args]);
      return fake.usage;
    },
    from: (table: string) => {
      const query: Record<string, unknown> = {};
      const chain =
        (name: string) =>
        (...args: unknown[]) => {
          fake.calls.push([table, name, ...args]);
          return query;
        };
      for (const name of ["select", "eq", "neq", "gt", "is", "order"]) query[name] = chain(name);
      query["maybeSingle"] = async () => ({ data: { responses_until: "2027-05-01" }, error: null });
      query["range"] = async () => ({ data: [{ id: "l1", group_id: "g", guest_id: null, split_id: null }], error: fake.linksError });
      return query;
    },
  }),
}));

const FACTS = { date: "2027-06-12", place: null, settings: {}, texts: {} };
const USAGE = { data: { used: 0, cap: 80, resume_at: null }, error: null };
const LATEST = { copies: [], byGuest: {} };
beforeEach(() => {
  Object.assign(fake, { user: "u1", usage: USAGE, linksError: null, calls: [] });
  fake.latest.mockReset().mockResolvedValue({ ok: true, ...LATEST });
  fake.invites.mockReset().mockResolvedValue({ ...FACTS, openLinkIds: [], datePeriod: false });
  fake.service.mockReset().mockResolvedValue({ state: "on", service: "resend", guestDailyCap: 80 });
});

describe("emailBoardAction", () => {
  it("the ledger, the links, what the invitation says now, and the day as the database counts it (SEC4-4)", async () => {
    fake.usage = { data: { used: 12, cap: 80, resume_at: null }, error: null };
    expect(await emailBoardAction()).toEqual({
      ok: true,
      data: {
        latest: LATEST,
        facts: { ...FACTS, responsesUntil: "2027-05-01" },
        links: [{ id: "l1", groupId: "g", guestId: null, splitId: null }],
        service: "on",
        used: 12,
        cap: 80,
        resumeAt: null,
      },
    });
    expect(fake.calls).toContainEqual(["rpc", "invite_email_usage", { p_service: "resend", p_cap: 80 }]);
    expect(fake.calls.some(([table]) => table === "sent_invites")).toBe(false);
  });

  it("limit reached: from when, as the next one would be told", async () => {
    fake.usage = { data: { used: 85, cap: 80, resume_at: "2026-12-24T09:30:00.000001+00:00" }, error: null };
    expect(await emailBoardAction()).toMatchObject({ data: { used: 85, resumeAt: "2026-12-24T09:30:00.000001+00:00" } });
  });

  it("off: nothing to count, and it says off", async () => {
    fake.service.mockResolvedValue({ state: "off", service: null, guestDailyCap: 300 });
    expect(await emailBoardAction()).toMatchObject({ ok: true, data: { service: "off", used: 0 } });
  });

  it("the database does not have the emails yet: said, and never a count of zero", async () => {
    fake.usage = { data: null, error: { code: "PGRST202" } };
    expect(await emailBoardAction()).toMatchObject({ ok: false, code: "not_migrated" });
  });

  it("a read that failed is never an empty ledger; no session says so", async () => {
    const error = { ok: false, code: "error" };
    fake.latest.mockResolvedValue({ ok: false, code: "error" });
    expect(await emailBoardAction()).toMatchObject(error);
    fake.latest.mockResolvedValue({ ok: true, ...LATEST });
    fake.usage = { data: null, error: { code: "57014" } };
    expect(await emailBoardAction()).toMatchObject(error);
    fake.usage = { data: { used: "x" }, error: null };
    expect(await emailBoardAction()).toMatchObject(error);
    fake.usage = USAGE;
    fake.linksError = { code: "57014" };
    expect(await emailBoardAction()).toMatchObject(error);
    fake.linksError = null;
    fake.invites.mockRejectedValue(new Error("x"));
    expect(await emailBoardAction()).toMatchObject(error);
    fake.user = null;
    expect(await emailBoardAction()).toMatchObject({ ok: false, code: "session" });
  });
});
