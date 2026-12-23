import { describe, expect, it } from "vitest";
import type { Recipient } from "@/features/rsvp/view";
import { alone, context, emailCopy, ledger, linkTo, person, SENT_AT } from "./email-fixtures";
import { emailPlan, emailsStarted, emailStatusText, linkFor, neverEmailed, recipientEmails } from "./email-plan";

const anna = person("anna", "Anna", "anna@example.test");
const annaMail = { id: "anna", firstName: "Anna", address: "anna@example.test" };
const one = alone("anna", "Anna Prova");
const stateOf = (ctx: ReturnType<typeof context>, recipient: Recipient = one) =>
  recipientEmails(recipient, ctx).jobs.map((j) => [j.names, j.state, j.why]);

describe("one address, one email (AC14)", () => {
  const family: Recipient = { kind: "group", id: "g", name: "Famiglia Prova", memberIds: ["anna", "luca", "leo", "nina"] };
  const people = [
    anna,
    person("luca", "Luca", " ANNA@example.test "),
    person("leo", "Leo", "leo@example.test"),
    person("nina", "Nina", "anna@example.test", { partyOnly: true }),
  ];
  const ctx = context(people, { links: [linkTo("x", { id: "l", groupId: "g", guestId: null })] });

  it("the same address on the same card is one; on the other card it is another email", () => {
    const { jobs, without } = recipientEmails(family, ctx);
    expect(jobs.map((j) => [j.event, j.names, j.to, j.ids])).toEqual([
      ["wedding", "Anna e Luca", "anna@example.test", ["anna", "luca"]],
      ["wedding", "Leo", "leo@example.test", ["leo"]],
      ["party", "Nina", "anna@example.test", ["nina"]],
    ]);
    expect(new Set(jobs.map((j) => j.key)).size).toBe(3);
    expect(without).toEqual([]);
  });

  it("a card where nobody has an address is said, whoever has one on the other", () => {
    const noParty = [anna, person("nina", "Nina", "  ", { partyOnly: true })];
    const { jobs, without } = recipientEmails({ ...family, memberIds: ["anna", "nina"] }, context(noParty, { links: ctx.snapshot.links }));
    expect(jobs).toHaveLength(1);
    expect(without.map((w) => [w.event, w.people.map((p) => p.firstName)])).toEqual([["party", ["Nina"]]]);
  });

  it("who joins an address that got the email already is not a new one to send to", () => {
    const shared = [anna, person("luca", "Luca", "anna@example.test")];
    const copy = emailCopy(annaMail, {}, {
      linkId: "l",
      people: [
        { part: "wedding", guestId: "anna", firstName: "Anna", address: "anna@example.test" },
        { part: "wedding", guestId: "luca", firstName: "Luca", address: null },
      ],
    });
    const [job] = recipientEmails({ ...family, memberIds: ["luca", "anna"] }, context(shared, { links: ctx.snapshot.links, latest: ledger([copy]) })).jobs;
    expect(job).toMatchObject({ guestId: "luca", state: "sent", after: copy.id });
  });
});

describe("what the ledger says of an address", () => {
  it.each([
    ["never", [], "new"],
    ["sent", [emailCopy(annaMail)], "sent"],
    ["leaving now", [emailCopy(annaMail, { status: "claimed" })], "leaving"],
    ["uncertain", [emailCopy(annaMail, { status: "uncertain", reason: "interrupted" })], "uncertain"],
    ["did not leave", [emailCopy(annaMail, { status: "failed", reason: "later" })], "failed"],
    ["the address refuses", [emailCopy(annaMail, { status: "failed", reason: "address" })], "refused"],
    ["in chat", [emailCopy(annaMail, {}, { channel: "video" })], "chat"],
  ])("%s", (_, copies, expected) => {
    const bare = copies.map((c) => (c.channel === "email" ? c : { ...c, email: undefined! }));
    expect(stateOf(context([anna], { latest: ledger(bare) }))[0]![1]).toBe(expected);
  });

  it("refused, then the address was corrected: it can go", () => {
    const refused = emailCopy({ ...annaMail, address: "ana@example.test" }, { status: "failed", reason: "address" });
    expect(stateOf(context([anna], { latest: ledger([refused]) }))[0]![1]).toBe("failed");
  });

  it("sent, then the date or the address changed: Da rimandare, with why (AC12, BR11)", () => {
    const latest = ledger([emailCopy(annaMail)]);
    expect(stateOf(context([anna], { latest, data: { date: "2027-06-19" } }))).toEqual([
      ["Anna", "outdated", "Aveva la data 12 giugno 2027"],
    ]);
    const moved = person("anna", "Anna", "anna.nuova@example.test");
    expect(stateOf(context([moved], { latest }))).toEqual([["Anna", "outdated", "L'indirizzo è cambiato"]]);
  });

  it("on a new link it starts as not sent; an uncertain one stays uncertain on any link (BR16)", () => {
    const links = [linkTo("anna", { id: "link-new" })];
    expect(stateOf(context([anna], { links, latest: ledger([emailCopy(annaMail)]) }))[0]![1]).toBe("new");
    const doubt = emailCopy(annaMail, { status: "uncertain", reason: "interrupted" });
    expect(stateOf(context([anna], { links, latest: ledger([doubt]) }))[0]![1]).toBe("uncertain");
  });

  it("an address the database would refuse never becomes a request", () => {
    expect(stateOf(context([person("anna", "Anna", "anna@example.test, luca@example.test")]))[0]![1]).toBe("invalid");
  });

  it("the words of AC16", () => {
    expect(emailStatusText({ state: "sent", why: null, at: SENT_AT })).toBe("Inviata il 20 dicembre");
    expect(emailStatusText({ state: "failed", why: "Il servizio di posta era occupato", at: null })).toBe(
      "Non partita: Il servizio di posta era occupato",
    );
    expect(emailStatusText({ state: "uncertain", why: null, at: SENT_AT })).toBe("Non sappiamo se è partita");
  });
});

describe("Manda a tutti: who gets it and who is left out (AC13)", () => {
  const names = ["Anna", "Luca", "Marta", "Paolo", "Sofia", "Leo", "Nina"];
  const guests = names.map((n) => person(n.toLowerCase(), n, n === "Marta" ? null : `${n.toLowerCase()}@example.test`));
  const recipients = guests.map((g) => alone(g.id, `${g.firstName} Prova`));
  const mail = (id: string, firstName: string) => ({ id, firstName, address: `${id}@example.test` });
  const ctx = context(guests, {
    links: [
      linkTo("anna"),
      linkTo("luca"),
      linkTo("marta"),
      linkTo("paolo"),
      linkTo("sofia", { revokedAt: SENT_AT, working: false }), // revoked: a new one is the couple's choice
      // leo never had one: the app creates it
      linkTo("nina"),
    ],
    latest: ledger([
      emailCopy(mail("luca", "Luca")),
      emailCopy(mail("paolo", "Paolo"), { status: "uncertain", reason: "network" }),
      emailCopy(mail("anna", "Anna"), {}, { date: "2027-05-01" }),
    ]),
    snapshot: { responses: [{ guestId: "nina", status: "no", diet: [], dietNote: null, answeredAt: SENT_AT }] },
  });

  it("every reason once, and Manda N is what leaves", () => {
    const plan = emailPlan(recipients, ctx);
    expect(plan.jobs.map((j) => [j.names, j.linkId])).toEqual([
      ["Leo", null],
    ]);
    expect(plan.out.map((o) => [o.reason, o.names])).toEqual([
      ["outdated", "Anna"],
      ["sent", "Luca"],
      ["no_address", "Marta"],
      ["uncertain", "Paolo"],
      ["link", "Sofia"],
      ["declined", "Nina"],
    ]);
    expect(plan.outdated.map((j) => j.names)).toEqual(["Anna"]);
  });

  it("links over: nothing at all can leave (BR10)", () => {
    const plan = emailPlan(recipients, { ...ctx, snapshot: { ...ctx.snapshot, expiresOn: "2026-12-01" } });
    expect(plan).toMatchObject({ jobs: [], out: [], expired: true });
  });

  it("a link that stopped working is not replaced behind the couple's back", () => {
    const dead = { ...ctx.snapshot, links: [], resendGuestIds: ["anna"] };
    expect(linkFor(recipients[0]!, dead, ctx.now).kind).toBe("dead");
    expect(linkFor(recipients[5]!, dead, ctx.now).kind).toBe("missing");
  });

  it("a run to resume: more than the one trial; an email that did not leave does not count", () => {
    const failed = ledger([emailCopy(annaMail, { status: "failed", reason: "later" })]);
    const one = ledger([emailCopy(annaMail)]);
    expect([ledger(), failed, one, ctx.latest].map(emailsStarted)).toEqual([false, false, false, true]);
    expect([ledger(), failed, one, ctx.latest].map(neverEmailed)).toEqual([true, true, false, false]);
  });

  describe("who has it, and the second email did not leave (REV4-3)", () => {
    const first = emailCopy(annaMail);
    const second = emailCopy(annaMail, { status: "failed", reason: "later" }, { id: "mail-2", sentAt: "2026-12-21T10:00:00Z" });
    const latest = { copies: [first], byGuest: { anna: first.id }, emails: { copies: [second, first], byGuest: { anna: second.id } } };

    it("her row says Non partita, Manda a tutti counts her as sent", () => {
      const ctx = context([anna], { latest });
      expect(stateOf(ctx)[0]!.slice(1)).toEqual(["failed", "Il servizio di posta era occupato"]);
      expect(emailPlan([one], ctx)).toMatchObject({ jobs: [], out: [{ reason: "sent", names: "Anna" }] });
    });

    it("with data that changed since, she is Da rimandare; on a new link, to be sent", () => {
      const moved = emailPlan([one], context([anna], { latest, data: { date: "2027-06-19" } }));
      expect(moved).toMatchObject({ jobs: [], outdated: [{ state: "outdated", why: "Aveva la data 12 giugno 2027", after: "mail-2" }] });
      const links = [linkTo("anna", { id: "link-new" })];
      expect(emailPlan([one], context([anna], { latest, links })).jobs).toHaveLength(1);
    });
  });
});
