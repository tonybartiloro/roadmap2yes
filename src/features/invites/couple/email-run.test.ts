import { describe, expect, it, vi } from "vitest";
import type { InviteContent } from "@/domain/invites";
import type { LatestSent } from "@/domain/invites/sent";
import type { EmailReply } from "../email/answer";
import type { VideoState } from "../files/runner";
import { alone, context, drawnPart, emailCopy, ledger, person } from "./email-fixtures";
import { recipientEmails, type EmailJob } from "./email-plan";
import { drawnCard, startEmailRun, type RunDeps } from "./email-run";

const NAMES = ["Anna", "Luca", "Marta", "Paolo", "Sofia"] as const;
const guests = NAMES.map((n) => person(n.toLowerCase(), n, `${n.toLowerCase()}@example.test`));
const ctx = context(guests);
const jobs: EmailJob[] = guests.flatMap((g) => recipientEmails(alone(g.id, g.firstName), ctx).jobs);
const none = { wedding: null, party: null };
const prepared = (id: string, more: Parameters<typeof drawnPart>[2] = {}) => {
  const name = NAMES.find((n) => n.toLowerCase() === id)!;
  return { ok: true as const, data: { drawn: { wedding: drawnPart(id, name, more), party: null }, chat: none } };
};
const OK: EmailReply = { kind: "sent", sendId: "s", used: 1, cap: 300 };

/** A runner that finishes each animation in one turn, and writes down what it was asked. */
function fakeGifs(fail?: (content: InviteContent) => VideoState | null) {
  let state: VideoState = { phase: "idle" };
  const listeners = new Set<() => void>();
  const asked: string[] = [];
  const set = (next: VideoState) => {
    state = next;
    for (const l of [...listeners]) l();
  };
  let hold = false;
  return {
    asked,
    freeze: () => void (hold = true),
    state: () => state,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    open(content: InviteContent) {
      asked.push(`open ${content.namesText} ${content.dateText}`);
      set({ phase: "preparing", percent: 0 });
      if (hold) return;
      queueMicrotask(() => set(fail?.(content) ?? { phase: "ready", file: new File(["GIF"], "invito.gif") }));
    },
    ahead: (content: InviteContent) => void asked.push(`ahead ${content.namesText}`),
    cancel: () => set({ phase: "idle" }),
  };
}

function run(over: Partial<RunDeps> & { replies?: Record<string, EmailReply[]>; latest?: LatestSent } = {}) {
  const sent: string[] = [];
  const gifs = (over.gifs as ReturnType<typeof fakeGifs> | undefined) ?? fakeGifs();
  const send = vi.fn<RunDeps["send"]>(async (card) => {
    sent.push(card.guestId);
    return over.replies?.[card.guestId]?.shift() ?? OK;
  });
  const deps: RunDeps = {
    prepare: async (linkId) => prepared(linkId.replace("link-", "")),
    send,
    ledger: async () => ledger(),
    hold: () => undefined,
    seen: (job) => `seen-${job.guestId}`,
    now: () => new Date("2026-12-23T10:00:00Z"),
    ...over,
    gifs,
  };
  const mine = startEmailRun(jobs, over.latest ?? ctx.latest, deps);
  const outcomes = () => jobs.map((j) => mine.state().done.get(j.key)?.kind ?? null);
  return { mine, sent, send, gifs, outcomes };
}

describe("Manda a tutti, one at a time (AC15)", () => {
  it("everybody in order, the next animation asked for while one leaves, with what the partner had seen", async () => {
    const { mine, sent, send, gifs, outcomes } = run();
    await mine.over;
    expect(sent).toEqual(["anna", "luca", "marta", "paolo", "sofia"]);
    expect(outcomes()).toEqual(Array(5).fill("sent"));
    expect(mine.state()).toMatchObject({ phase: "ended", trouble: null, stopping: false });
    expect(send.mock.calls[0]).toEqual([
      { linkId: "link-anna", event: "wedding", guestId: "anna", hash: "hash-anna", seen: "seen-anna", gif: expect.any(File) },
      null,
    ]);
    expect(gifs.asked.slice(0, 3)).toEqual(["open Anna 12 giugno 2027", "ahead Luca", "open Luca 12 giugno 2027"]);
  });

  it("never two requests at the same time", async () => {
    let open = 0;
    let most = 0;
    const { mine } = run({
      send: async () => {
        most = Math.max(most, ++open);
        await new Promise((r) => setTimeout(r, 1));
        open -= 1;
        return OK;
      },
    });
    await mine.over;
    expect(most).toBe(1);
  });

  it("Interrompi while one is leaving: that one comes to its end and is known, the others stay", async () => {
    let answer: (r: EmailReply) => void = () => {};
    const { mine, outcomes } = run({
      send: () => new Promise((resolve) => (answer = resolve)),
    });
    await vi.waitFor(() => expect(mine.state().done.size === 0 && mine.state().current?.guestId === "anna").toBe(true));
    await new Promise((r) => setTimeout(r, 0));
    mine.stop();
    expect(mine.state()).toMatchObject({ phase: "running", stopping: true });
    answer(OK);
    await mine.over;
    expect(outcomes()).toEqual(["sent", null, null, null, null]);
    expect(mine.state().trouble).toBeNull();
  });

  it("Interrompi while the animation is being made: nothing leaves", async () => {
    const gifs = fakeGifs();
    gifs.freeze();
    const { mine, sent } = run({ gifs });
    await vi.waitFor(() => expect(gifs.asked).toContain("open Anna 12 giugno 2027"));
    mine.stop();
    await mine.over;
    expect(sent).toEqual([]);
  });

  it("an email that did not leave, a doubt, an address gone: the next one goes anyway", async () => {
    const { mine, outcomes } = run({
      replies: {
        anna: [{ kind: "failed", sendId: "s", reason: "address" }],
        luca: [{ kind: "uncertain", sendId: "s" }],
        marta: [{ kind: "skip", why: "no_address" }],
      },
    });
    await mine.over;
    expect(outcomes()).toEqual(["failed", "uncertain", "skipped", "sent", "sent"]);
    expect(mine.state().done.get(jobs[0]!.key)).toMatchObject({ text: "L'indirizzo non esiste o non riceve email", final: true });
  });

  it("the partner is sending too: what they have sent, or are sending, is skipped and never asked to repeat", async () => {
    const at = { sendId: "s", sentAt: "2026-12-23T09:59:00Z" };
    const { mine, sent, outcomes } = run({
      replies: {
        anna: [{ kind: "skip", why: "already", status: "sent", ...at }],
        luca: [{ kind: "skip", why: "busy", status: "claimed", ...at }],
      },
    });
    await mine.over;
    expect(outcomes()).toEqual(["already", "leaving", "sent", "sent", "sent"]);
    expect(sent).toHaveLength(5);
  });

  it("the limit half way: it stops, says how many are left and from when, and the one refused is among them", async () => {
    const { mine, sent, outcomes } = run({
      replies: { marta: [{ kind: "stop", why: "limit", used: 300, cap: 300, resumeAt: "2026-12-24T09:30:00Z" }] },
    });
    await mine.over;
    expect(sent).toEqual(["anna", "luca", "marta"]);
    expect(outcomes()).toEqual(["sent", "sent", null, null, null]);
    expect(mine.state().trouble?.text).toBe(
      "Oggi ne sono partite 300 su 300. Le altre 3 le puoi mandare dopo le 10.30 di domani.",
    );
  });

  it("the limit of the service itself: no time is made up", async () => {
    const { mine } = run({ replies: { luca: [{ kind: "stop", why: "service_limit", sendId: "s" }] } });
    await mine.over;
    expect(mine.state().trouble?.text).toContain("Non so da che ora");
    expect(mine.state().trouble?.text).not.toMatch(/\d/);
  });

  it("an address that is not the one on screen: that person only, not tried again (REV4-6)", async () => {
    const { mine, sent, outcomes } = run({ replies: { luca: [{ kind: "skip", why: "changed", what: "address" }] } });
    await mine.over;
    expect(sent).toHaveLength(5);
    expect(outcomes()).toEqual(["sent", "skipped", "sent", "sent", "sent"]);
  });

  it("changed: prepared and drawn again once, then sent; a second time it is left to look at", async () => {
    let turn = 0;
    const changed: EmailReply = { kind: "skip", why: "changed" };
    const { mine, gifs, outcomes } = run({
      replies: { anna: [changed, OK], luca: [changed, changed] },
      prepare: async (linkId) => prepared(linkId.replace("link-", ""), ++turn > 1 ? { date: "2027-06-19" } : {}),
    });
    await mine.over;
    expect(gifs.asked.filter((a) => a.startsWith("open Anna"))).toEqual(["open Anna 12 giugno 2027", "open Anna 19 giugno 2027"]);
    expect(gifs.asked.filter((a) => a.startsWith("open Luca"))).toHaveLength(2);
    expect(outcomes()).toEqual(["sent", "skipped", "sent", "sent", "sent"]);
  });
});

describe("lost: the answer never came, and it is never tried again", () => {
  const lost: EmailReply = { kind: "lost" };
  const mail = { id: "anna", firstName: "Anna", address: "anna@example.test" };

  it.each([
    ["it left", ledger([emailCopy(mail)]), "sent"],
    ["it did not", ledger([emailCopy(mail, { status: "failed", reason: "connection" })]), "failed"],
    ["it is still leaving", ledger([emailCopy(mail, { status: "claimed" })]), "uncertain"],
    ["nothing is there: it stays among who is left", ledger(), null],
  ])("the ledger says %s", async (_, now, expected) => {
    const { mine, sent, outcomes } = run({ replies: { anna: [lost] }, ledger: async () => now });
    await mine.over;
    expect(sent.filter((id) => id === "anna")).toHaveLength(1);
    expect(outcomes()).toEqual([expected, "sent", "sent", "sent", "sent"]);
  });

  it("an email she already had is not the answer to this one", async () => {
    const before = ledger([emailCopy(mail)]);
    const { mine, outcomes } = run({ replies: { anna: [lost] }, latest: before, ledger: async () => before });
    await mine.over;
    expect(outcomes()[0]).toBeNull();
  });

  it("the ledger cannot be read either: everybody stops, nobody is guessed", async () => {
    const { mine, sent } = run({ replies: { anna: [lost] }, ledger: async () => null });
    await mine.over;
    expect(sent).toEqual(["anna"]);
    expect(mine.state()).toMatchObject({ done: new Map(), trouble: { text: expect.stringContaining("connessione") } });
  });
});

describe("the page and the phone", () => {
  it("hidden: nothing new leaves until it is back", async () => {
    let back: () => void = () => {};
    let hidden = true;
    const { mine, sent } = run({ hold: () => (hidden ? new Promise<void>((r) => (back = r)) : undefined) });
    await vi.waitFor(() => expect(mine.state().paused).toBe(true));
    expect(sent).toEqual([]);
    hidden = false;
    back();
    await mine.over;
    expect(sent).toHaveLength(5);
    expect(mine.state().paused).toBe(false);
  });

  it("Interrompi works on a page that was hidden too", async () => {
    const { mine, sent } = run({ hold: () => new Promise<void>(() => {}) });
    await vi.waitFor(() => expect(mine.state().paused).toBe(true));
    mine.stop();
    await mine.over;
    expect(sent).toEqual([]);
  });

  it("a browser that cannot make animations stops everybody; one animation gone wrong does not", async () => {
    const cannot = run({ gifs: fakeGifs(() => ({ phase: "failed", reason: "unsupported" })) });
    await cannot.mine.over;
    expect(cannot.sent).toEqual([]);
    expect(cannot.mine.state().trouble?.text).toContain("Questo browser");
    const once = run({ gifs: fakeGifs((c) => (c.namesText === "Luca" ? { phase: "failed", reason: "error" } : null)) });
    await once.mine.over;
    expect(once.outcomes()).toEqual(["sent", "skipped", "sent", "sent", "sent"]);
  });

  it("a text that lacks a datum stops only its event (REV4-2)", async () => {
    const party = { ...jobs[0]!, key: "party", event: "party" as const, guestId: "nina", ids: ["nina"], linkId: "link-nina" };
    const again = { ...party, key: "party-2" };
    const bad = drawnPart("nina", "Nina", { event: "party", style: "nero-oro", phrase: "Alle {ora}" });
    const sent: string[] = [];
    const prepare = vi.fn(async (linkId: string) =>
      linkId === "link-nina"
        ? { ok: true as const, data: { drawn: { wedding: null, party: bad }, chat: none } }
        : prepared(linkId.replace("link-", "")),
    );
    const mine = startEmailRun([party, jobs[0]!, again, jobs[1]!], ctx.latest, {
      gifs: fakeGifs(),
      prepare,
      send: async (card) => {
        sent.push(card.guestId);
        return OK;
      },
      ledger: async () => ledger(),
      hold: () => undefined,
    seen: (job) => `seen-${job.guestId}`,
      now: () => new Date(),
    });
    await mine.over;
    expect(sent).toEqual(["anna", "luca"]);
    expect(mine.state().trouble).toBeNull();
    expect(mine.state().done.get("party")).toMatchObject({ kind: "skipped", text: expect.stringContaining("La frase usa l'ora") });
    expect(mine.state().done.get("party-2")?.kind).toBe("skipped");
  });

  it("the server refuses a text: that event only, asked once (REV4-2)", async () => {
    const text: EmailReply = { kind: "stop", why: "text", event: "wedding", field: "subject", missing: [], invalid: "has_link" };
    const { mine, sent, outcomes } = run({ replies: { anna: [text] } });
    await mine.over;
    expect(sent).toEqual(["anna"]);
    expect(outcomes()).toEqual(Array(5).fill("skipped"));
  });

  it("a link that is gone is one person; no session is everybody", async () => {
    const gone = run({
      prepare: async (linkId) =>
        linkId === "link-luca" ? { ok: false, code: "link_not_found", message: "x" } : prepared(linkId.replace("link-", "")),
    });
    await gone.mine.over;
    expect(gone.outcomes()).toEqual(["sent", "skipped", "sent", "sent", "sent"]);
    const out = run({ prepare: async () => ({ ok: false, code: "session", message: "x" }) });
    await out.mine.over;
    expect(out.mine.state().trouble?.fix?.href).toBe("/accesso");
  });
});

describe("drawnCard: the card that is hers", () => {
  const both = { wedding: drawnPart("anna", "Anna"), party: drawnPart("luca", "Luca", { event: "party", style: "nero-oro" }) };

  it("in a mixed invitation each one gets their own", () => {
    const result = drawnCard({ drawn: both, chat: none }, "luca", "l");
    expect(result).toMatchObject({ ok: true, drawn: { card: { event: "party", hash: "hash-luca" }, content: { namesText: "Luca" } } });
  });

  it("not there any more, no date, a phrase that needs what is missing (BR4, BR5)", () => {
    expect(drawnCard({ drawn: both, chat: none }, "marta", "l")).toMatchObject({ ok: false, skip: expect.any(String) });
    const wedding = drawnPart("anna", "Anna", { date: null });
    expect(drawnCard({ drawn: { wedding, party: null }, chat: none }, "anna", "l")).toMatchObject({
      stop: { fix: { href: "/scelte/date" } },
    });
    const phrase = drawnPart("anna", "Anna", { place: null, phrase: "Ci vediamo a {luogo}" });
    expect(drawnCard({ drawn: { wedding: phrase, party: null }, chat: none }, "anna", "l")).toMatchObject({
      event: "wedding",
      trouble: { text: expect.stringContaining("La frase usa il luogo") },
    });
  });
});
