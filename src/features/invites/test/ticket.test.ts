import { describe, expect, it } from "vitest";
import {
  MAIL_TICKET_MS,
  MAX_PAGE_TICKET_CHARS,
  PAGE_TICKET_MS,
  readMailTicket,
  readPageTicket,
  sealMailTicket,
  sealPageTicket,
  ticketContent,
  type PageData,
} from "./ticket";

const SECRET = "test-secret-0123456789abcdef0123456789";
const env = { RSVP_LINK_SECRET: SECRET };
const NOW = new Date("2027-01-10T10:00:00Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);

const NAMES = ["Marta", "Luca", "Sofia", "Leo", "Nina"];
const data = (names: readonly string[] = NAMES): PageData => ({
  event: "wedding",
  style: "ceralacca",
  palette: 2,
  people: names.map((firstName, i) => ({ firstName, category: i < 2 ? "adult" : i < 4 ? "child" : "infant" })),
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  time: "16:30",
  location: { name: "Villa dei Cipressi", comune: "Fiesole" },
  phrase: null,
  responsesUntil: "2027-05-01",
  themeId: "giardino",
});
const many = (count: number) => Array.from({ length: count }, (_, i) => ["Marta", "Luca", "Sofia", "Nina"][i % 4]!);
const mail = { subject: "[Prova] S", html: "<p>Marta</p>", text: "Marta", fromName: "Jolanda e Tito" };

/** Another character in the middle of the ticket. */
const altered = (ticket: string) => {
  const i = Math.floor(ticket.length / 2);
  return ticket.slice(0, i) + (ticket[i] === "A" ? "B" : "A") + ticket.slice(i + 1);
};

describe("page ticket", () => {
  it("gives back what went in, and draws the invitation", () => {
    const ticket = sealPageTicket(data(), NOW, env)!;
    const read = readPageTicket(ticket, later(1000), env);
    expect(read).toEqual({ ok: true, data: data(), expiresAt: later(PAGE_TICKET_MS) });
    expect(ticketContent(data())?.namesText).toBe("Marta, Luca, Sofia, Leo e Nina");
  });

  it("carries the music only when there is one", () => {
    const withMusic = { ...data(), music: "promessa" };
    const read = readPageTicket(sealPageTicket(withMusic, NOW, env)!, NOW, env);
    expect(read).toMatchObject({ ok: true, data: { music: "promessa" } });
    expect(ticketContent(withMusic)?.music).toBe("promessa");
    expect(ticketContent(data())).not.toHaveProperty("music");
  });

  it("carries the wedding in 16 bytes, unreadable; a ticket made before opens as it did", () => {
    const weddingId = "0b54c1de-8a2f-4f7e-9c61-3d2a5e7f9012";
    const before = sealPageTicket(data(), NOW, env)!;
    const ticket = sealPageTicket({ ...data(), weddingId }, NOW, env)!;
    expect(readPageTicket(ticket, NOW, env)).toMatchObject({ ok: true, data: { weddingId } });
    const old = readPageTicket(before, NOW, env);
    expect(old.ok && "weddingId" in old.data).toBe(false);
    // `,"w":"…"` of 22 characters: the id is not written out in full
    expect(ticket.length - before.length).toBeLessThanOrEqual(39);
    expect(Buffer.from(ticket, "base64url").toString("latin1")).not.toContain("0b54c1de");
  });

  it("shows no name and no place in the address", () => {
    const ticket = sealPageTicket(data(), NOW, env)!;
    expect(ticket).toMatch(/^[A-Za-z0-9_-]+$/);
    const readable = Buffer.from(ticket, "base64url").toString("latin1");
    for (const word of [...NAMES, "Jolanda", "Tito", "Fiesole", "2027-06-12"]) {
      expect(ticket).not.toContain(word);
      expect(readable).not.toContain(word);
    }
  });

  it("expires after 72 hours", () => {
    const ticket = sealPageTicket(data(), NOW, env)!;
    expect(readPageTicket(ticket, later(PAGE_TICKET_MS - 1), env).ok).toBe(true);
    expect(readPageTicket(ticket, later(PAGE_TICKET_MS), env)).toEqual({ ok: false, why: "expired" });
  });

  it("an altered, cut, too long or foreign one does not open", () => {
    const ticket = sealPageTicket(data(), NOW, env)!;
    const bad = { ok: false, why: "bad" };
    for (const token of [altered(ticket), ticket.slice(0, -4), `${ticket}A`, "", "abc", "a".repeat(MAX_PAGE_TICKET_CHARS + 1), `${ticket}=`]) {
      expect(readPageTicket(token, NOW, env)).toEqual(bad);
    }
    expect(readPageTicket(ticket, NOW, { RSVP_LINK_SECRET: "another-secret-0123456789abcdef012345" })).toEqual(bad);
    expect(readPageTicket(ticket, NOW, {})).toEqual(bad);
  });

  it("too many names do not fit; the longest one that fits still opens", () => {
    expect(sealPageTicket(data(many(200)), NOW, env)).toBeNull();
    let count = 5;
    while (sealPageTicket(data(many(count + 1)), NOW, env)) count += 1;
    const longest = sealPageTicket(data(many(count)), NOW, env)!;
    expect(longest.length).toBeLessThanOrEqual(MAX_PAGE_TICKET_CHARS);
    expect(readPageTicket(longest, NOW, env).ok).toBe(true);
    // the whole link with a site address of 30 characters: what a chat has to keep in one piece
    const url = (ticket: string) => "https://roadmap2yes.vercel.app/rsvp/prova/".length + ticket.length;
    console.info(`link: 5 names ${url(sealPageTicket(data(), NOW, env)!)}, ${count} names (the most) ${url(longest)}`);
    expect(url(sealPageTicket(data(), NOW, env)!)).toBeLessThan(500);
  });
});

describe("mail ticket", () => {
  it("opens only for who prepared it, for 30 minutes", () => {
    const ticket = sealMailTicket(mail, "user-1", NOW, env);
    expect(readMailTicket(ticket, "user-1", later(MAIL_TICKET_MS - 1), env)).toMatchObject({ ok: true, data: mail });
    expect(readMailTicket(ticket, "user-2", NOW, env)).toEqual({ ok: false, why: "bad" });
    expect(readMailTicket(ticket, "user-1", later(MAIL_TICKET_MS), env)).toEqual({ ok: false, why: "expired" });
    expect(readMailTicket(altered(ticket), "user-1", NOW, env)).toEqual({ ok: false, why: "bad" });
  });

  it("one kind is not the other", () => {
    expect(readPageTicket(sealMailTicket(mail, "", NOW, env), NOW, env)).toEqual({ ok: false, why: "bad" });
    expect(readMailTicket(sealPageTicket(data(), NOW, env)!, "", NOW, env)).toEqual({ ok: false, why: "bad" });
  });
});
