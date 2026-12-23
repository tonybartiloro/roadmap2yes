import { describe, expect, it, vi } from "vitest";
import { renderEmailServiceNotice } from "@/lib/email/templates/security-notices";
import { loadRecipients, sendServiceNotices } from "./notify";
import type { Db } from "./data";

const context = {
  recipients: [
    { email: "tito@example.test", name: "Tito" },
    { email: "jolanda@example.test", name: "Jolanda" },
  ],
  actorName: "Tito",
  pageUrl: "https://app.example.test/altro/servizio-email",
};

describe("renderEmailServiceNotice", () => {
  it.each(["credentials", "on", "off", "cleared"] as const)(
    "%s says what changed and who did it",
    (change) => {
      const mail = renderEmailServiceNotice({
        recipientName: "Jolanda",
        actorName: "Tito",
        change,
        serviceLabel: "Gmail",
        pageUrl: context.pageUrl,
      });
      expect(mail.subject.length).toBeGreaterThan(5);
      expect(mail.text).toContain("Tito");
      expect(mail.text).toContain("Gmail");
      expect(mail.text).toContain(context.pageUrl);
      expect(mail.html).toContain("Tito");
    },
  );

  it("carries no address and no secret, only the service name", () => {
    const mail = renderEmailServiceNotice({
      recipientName: "Jolanda",
      actorName: "Tito",
      change: "credentials",
      serviceLabel: "Resend",
      pageUrl: context.pageUrl,
    });
    expect(`${mail.subject}${mail.text}${mail.html}`.replace(context.pageUrl, "")).not.toMatch(/@/);
  });
});

describe("sendServiceNotices", () => {
  it("sends one notice to each partner through the given sender", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    await sendServiceNotices({ transport: "gmail", send }, context, "off", "gmail");
    expect(send.mock.calls.map(([m]) => m.to)).toEqual([
      "tito@example.test",
      "jolanda@example.test",
    ]);
  });

  it("a failing or throwing sender does not stop the other and never throws", async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue({ ok: false, error: "x", retryable: false });
    await expect(
      sendServiceNotices({ transport: "gmail", send }, context, "on", "resend"),
    ).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("loadRecipients", () => {
  it("both partners with an account, the actor's name, nobody still pending", async () => {
    const rows = [
      { user_id: "u1", email: "tito@example.test", first_name: "Tito", label: null },
      { user_id: "u2", email: "jolanda@example.test", first_name: "Jolanda", label: null },
      { user_id: null, email: "nuova@example.test", first_name: null, label: null },
    ];
    const db = { from: () => ({ select: async () => ({ data: rows }) }) } as unknown as Db;
    const out = await loadRecipients(db, "u1");
    expect(out.actorName).toBe("Tito");
    expect(out.recipients.map((r) => r.email)).toEqual([
      "tito@example.test",
      "jolanda@example.test",
    ]);
  });
});
