import { describe, expect, it, vi } from "vitest";
import type { EmailMessage, EmailSender } from "@/lib/email";
import { sendTestEmail } from "./send-test";

const NOW = new Date("2026-12-22T10:00:00Z");
type Opts = { user?: object | null; allowed?: boolean; wedding?: object | null };

function setup({ user = { id: "u", email: "anna@example.test" }, allowed = true, wedding = { id: "w", theme_id: "giardino" } }: Opts = {}, transport: EmailSender["transport"] = "smtp") {
  const rpc = vi.fn(async () => ({ data: allowed, error: null }));
  const db = {
    auth: { getUser: async () => ({ data: { user } }) },
    from: () => ({ select: () => ({ limit: () => ({ maybeSingle: async () => ({ data: wedding, error: null }) }) }) }),
    rpc,
  } as unknown as Parameters<typeof sendTestEmail>[0];
  const sent: EmailMessage[] = [];
  const send = vi.fn(async (message: EmailMessage) => { sent.push(message); return { ok: true as const }; });
  return { db, rpc, sent, send, sender: { transport, send } as EmailSender };
}
const draft = { subject: "Vieni, {nome}?", greeting: "Ciao {nome}", body: "Un testo di prova." };

describe("sendTestEmail", () => {
  it("sends the draft to the session's own address, marked as a test, with no working link", async () => {
    const t = setup();
    expect(await sendTestEmail(t.db, t.sender, "invite", draft, NOW)).toEqual({ ok: true, to: "anna@example.test", invalid: [] });
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]).toMatchObject({ to: "anna@example.test", subject: "[Prova] Vieni, Anna?" });
    expect(t.sent[0]!.html).toContain("Un testo di prova.");
    expect(t.sent[0]!.html).not.toMatch(/\shref=/i);
    expect(t.sent[0]!.text).not.toContain("https://example.test");
    expect(t.rpc).toHaveBeenCalledWith("has_permission", { p_wedding_id: "w", p_area: "email_texts", p_action: "write" });
  });

  it.each([
    ["no session", { user: null }, "smtp", "session"],
    ["a session without an address", { user: { id: "u" } }, "smtp", "session"],
    ["emails off", {}, "none", "off"],
    ["no permission", { allowed: false }, "smtp", "forbidden"],
    ["no wedding", { wedding: null }, "smtp", "error"],
  ] as const)("sends nothing with %s", async (_label, options, transport, reason) => {
    const t = setup(options as Opts, transport);
    expect(await sendTestEmail(t.db, t.sender, "invite", draft, NOW)).toEqual({ ok: false, reason });
    expect(t.send).not.toHaveBeenCalled();
  });

  it("a refused or broken send is an error, never a throw", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup();
    t.send.mockRejectedValueOnce(new Error("smtp down"));
    expect(await sendTestEmail(t.db, t.sender, "digest", undefined, NOW)).toEqual({ ok: false, reason: "error" });
    t.sender.send = async () => ({ ok: false, error: "x", retryable: true });
    expect(await sendTestEmail(t.db, t.sender, "digest", undefined, NOW)).toEqual({ ok: false, reason: "error" });
    expect(log.mock.calls).toEqual([["[email-texts] test:failed"], ["[email-texts] test:not_sent"]]);
    log.mockRestore();
  });
});
