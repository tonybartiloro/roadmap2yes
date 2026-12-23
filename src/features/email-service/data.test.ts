import { describe, expect, it, vi } from "vitest";
import { loadEmailServiceWith, type EmailServiceInfo } from "@/lib/email/service";
import { loadServicePage, type Db } from "./data";

const NOW = new Date("2026-12-22T12:00:00Z");

function info(extra: Partial<EmailServiceInfo> = {}): EmailServiceInfo {
  return {
    state: "off",
    source: "app",
    service: null,
    problem: null,
    replyTo: null,
    guestDailyCap: 300,
    jobDailyCap: 50,
    fromAddress: null,
    sender: { transport: "none", send: vi.fn(), deliver: vi.fn() },
    ...extra,
  };
}

function db(rows: unknown[], permissions = { read: true, write: true }) {
  const select = vi.fn((columns: string) => {
    void columns;
    return Promise.resolve({ data: rows, error: null });
  });
  const client = {
    from: (table: string) =>
      table === "weddings"
        ? {
            select: () => ({
              limit: () => ({ maybeSingle: async () => ({ data: { id: "w1" }, error: null }) }),
            }),
          }
        : { select },
    rpc: async (_name: string, args: { p_action: "read" | "write" }) => ({
      data: permissions[args.p_action],
      error: null,
    }),
  };
  return { client: client as unknown as Db, select };
}

const gmail = {
  service: "gmail",
  version: 2,
  address: "sposi@example.test",
  sender_name: "J e T",
  reply_to: null,
  guest_daily_cap: null,
  secret_saved_at: "2026-12-03T10:00:00Z",
  tested_at: "2026-12-22T09:00:00Z",
  failed_code: null,
  is_active: true,
};

describe("loadServicePage", () => {
  it("variables of the environment win: read-only, nothing read from the database", async () => {
    const { client, select } = db([]);
    expect(
      await loadServicePage(client, {
        info: info({ source: "env" }),
        email: "a@example.test",
        now: NOW,
      }),
    ).toEqual({
      kind: "managed",
    });
    expect(select).not.toHaveBeenCalled();
  });

  it("a slow database is unknown, never off", async () => {
    const { client } = db([]);
    const snap = await loadServicePage(client, {
      info: info({ state: "unknown", problem: "database" }),
      email: null,
      now: NOW,
    });
    expect(snap).toEqual({ kind: "unknown" });
  });

  it("without the permission to read: no access", async () => {
    const { client } = db([gmail], { read: false, write: false });
    expect(
      (await loadServicePage(client, { info: info(), email: "a@example.test", now: NOW })).kind,
    ).toBe("no_access");
  });

  it("reads only columns that exclude the secret and maps the rows", async () => {
    const { client, select } = db([gmail]);
    const snap = await loadServicePage(client, {
      info: info({ state: "on", service: "gmail", fromAddress: "sposi@example.test" }),
      email: "tito@example.test",
      now: NOW,
    });
    expect(String(select.mock.calls[0]?.[0])).not.toContain("secret_box");
    expect(snap).toMatchObject({
      kind: "app",
      canWrite: true,
      active: "gmail",
      problem: null,
      fromAddress: "sposi@example.test",
      rows: {
        gmail: { version: 2, readyToSwitchOn: true, secretSavedAt: "2026-12-03T10:00:00Z" },
        resend: null,
      },
    });
    expect(JSON.stringify(snap)).not.toContain("secret_box");
  });

  it("a test older than a day does not allow switching on", async () => {
    const { client } = db([{ ...gmail, is_active: false, tested_at: "2026-12-20T09:00:00Z" }]);
    const snap = await loadServicePage(client, { info: info(), email: "a@example.test", now: NOW });
    expect(snap).toMatchObject({
      kind: "app",
      active: null,
      rows: { gmail: { readyToSwitchOn: false } },
    });
  });

  it("a refused access and an unreadable secret are told apart", async () => {
    const { client } = db([gmail]);
    const refused = await loadServicePage(client, {
      info: info({ state: "on", service: "gmail", problem: "access_refused" }),
      email: "a@example.test",
      now: NOW,
    });
    expect(refused).toMatchObject({ problem: "refused" });
    const unreadable = await loadServicePage(client, {
      info: info({ service: "gmail", problem: "secret_unreadable" }),
      email: "a@example.test",
      now: NOW,
    });
    expect(unreadable).toMatchObject({ problem: "unreadable" });
  });

  it("an unreadable secret marked on the row stays unreadable, never refused (QA-E7)", async () => {
    const { client } = db([{ ...gmail, failed_code: "secret_unreadable" }]);
    const snap = await loadServicePage(client, {
      info: info({ service: "gmail", problem: "secret_unreadable" }),
      email: "a@example.test",
      now: NOW,
    });
    expect(snap).toMatchObject({ kind: "app", problem: "unreadable" });
    // a refusal marked on the row alone is still a refusal
    const refused = await loadServicePage(db([{ ...gmail, failed_code: "gmail_auth_failed" }]).client, {
      info: info({ service: "gmail", problem: "access_refused" }),
      email: "a@example.test",
      now: NOW,
    });
    expect(refused).toMatchObject({ problem: "refused" });
  });

  it("loader and page together: nothing stored shows the form, not 'managed' (QA-E6)", async () => {
    const loaded = await loadEmailServiceWith({ env: {}, read: async () => null });
    expect(loaded).toMatchObject({ state: "off", source: "app", problem: "not_configured" });
    const snap = await loadServicePage(db([]).client, { info: loaded, email: "a@example.test", now: NOW });
    expect(snap).toMatchObject({ kind: "app", active: null, canWrite: true });
  });

  it("loader and page together: EMAIL_TRANSPORT=none is the managed case", async () => {
    const loaded = await loadEmailServiceWith({ env: { EMAIL_TRANSPORT: "none" } });
    expect(loaded.source).toBe("env");
    expect(await loadServicePage(db([]).client, { info: loaded, email: null, now: NOW })).toEqual({ kind: "managed" });
  });

  it("a member who can read but not write gets canWrite false", async () => {
    const { client } = db([], { read: true, write: false });
    expect(
      await loadServicePage(client, { info: info(), email: "a@example.test", now: NOW }),
    ).toMatchObject({ canWrite: false });
  });
});
