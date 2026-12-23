import { beforeEach, describe, expect, it, vi } from "vitest";
import { sentInvitesAction } from "./archive-actions";

vi.mock("server-only", () => ({}));
const db = vi.hoisted(() => ({ rpc: vi.fn(), user: "u1" as string | null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: db.rpc,
    auth: { getClaims: async () => ({ data: db.user ? { claims: { sub: db.user } } : null }) },
  }),
}));

const ID = "00000000-0000-4000-8000-000000000001";
const NEXT = "2027-06-14T16:40:00.123456+00:00";

beforeEach(() => {
  db.rpc.mockReset().mockResolvedValue({ data: { items: [], next: NEXT }, error: null });
  db.user = "u1";
});

describe("sentInvitesAction", () => {
  it("asks for the people and hands `next` over untouched, both ways", async () => {
    expect(await sentInvitesAction({ guestIds: [ID], before: NEXT })).toEqual({ ok: true, data: { items: [], next: NEXT } });
    expect(db.rpc).toHaveBeenCalledWith("invite_sent_list", { p_guest_ids: [ID], p_before: NEXT });
  });

  it("refuses a wrong shape and a lost session before the database", async () => {
    expect(await sentInvitesAction({ guestIds: [], before: null })).toMatchObject({ ok: false, code: "invalid" });
    expect(await sentInvitesAction({ guestIds: [ID], before: "ieri" })).toMatchObject({ ok: false, code: "invalid" });
    db.user = null;
    expect(await sentInvitesAction({ guestIds: [ID], before: null })).toMatchObject({ ok: false, code: "session" });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("a failure is a fixed text, never an empty archive or a database message", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "forbidden for Anna" } });
    expect(await sentInvitesAction({ guestIds: [ID], before: null })).toEqual({
      ok: false,
      code: "forbidden",
      message: "Non hai il permesso di vedere gli inviti mandati.",
    });
    db.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom Anna" } });
    const failed = await sentInvitesAction({ guestIds: [ID], before: null });
    expect(failed).toMatchObject({ ok: false, message: "Non sono riuscito a leggere gli inviti mandati. Riprova." });
    expect(JSON.stringify(failed)).not.toContain("Anna");
  });
});
