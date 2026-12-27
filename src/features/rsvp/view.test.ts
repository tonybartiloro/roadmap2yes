import { describe, expect, it, vi } from "vitest";
import type { GroupView, GuestView } from "@/features/guests/data";
import { withArticle } from "./public/format";
import {
  compareInstants,
  createAllTargets,
  dateNoticeCount,
  deadlineWarningText,
  deadlineWarnings,
  ANSWERS_CLOSED,
  answersClosedText,
  effectiveDeadline,
  quotedDeadline,
  greetingNames,
  groupAccessibleName,
  isExpired,
  linkOf,
  linkState,
  linkStateText,
  markPresencePreview,
  presenceOf,
  presenceSummary,
  recipientsOf,
  RESTORE_BODY_LIMIT,
  resendNames,
  restoreChunks,
  restoreItemsOf,
  telegramHref,
  whatsappHref,
  whatsappText,
  type RestoreItem,
  type RsvpLink,
  type RsvpResponse,
  type RsvpSnapshot,
} from "./view";

const guest = (id: string, groupId: string | null, extra: Partial<GuestView> = {}): GuestView => ({
  id,
  firstName: id.toUpperCase(),
  lastName: "Rossi",
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId,
  tableId: null,
  deletedAt: null,
  version: 1,
  ...extra,
});
const group = (id: string, rsvpMode: "together" | "separate" = "together", deleted = false) =>
  ({
    id,
    name: `G ${id}`,
    deletedAt: deleted ? "2027-01-01T00:00:00Z" : null,
    version: 1,
    rsvpMode,
  }) as GroupView;
const link = (extra: Partial<RsvpLink>): RsvpLink => ({
  id: "l",
  groupId: null,
  guestId: null,
  working: true,
  revokedAt: null,
  sharedAt: null,
  createdAt: "2027-01-01T00:00:00Z",
  ...extra,
});
const snap = (extra: Partial<RsvpSnapshot> = {}): RsvpSnapshot => ({
  expiresOn: null,
  links: [],
  resendGuestIds: [],
  responses: [],
  ...extra,
});
const NOW = new Date("2027-06-01T10:00:00Z");

describe("recipientsOf", () => {
  it("makes one recipient per together group, one per loose person", () => {
    const out = recipientsOf(
      [guest("a", "g1"), guest("b", "g1"), guest("c", null), guest("d", "g2")],
      [group("g1"), group("g2", "separate")],
    );
    expect(out.map((r) => [r.kind, r.id, r.memberIds])).toEqual([
      ["group", "g1", ["a", "b"]],
      ["guest", "c", ["c"]],
      ["guest", "d", ["d"]],
    ]);
  });
  it("a deleted group means no group; deleted people and empty groups are not recipients", () => {
    const out = recipientsOf(
      [guest("a", "g1"), guest("b", "g2", { deletedAt: "2027-01-01T00:00:00Z" })],
      [group("g1", "together", true), group("g2"), group("g3")],
    );
    expect(out.map((r) => [r.kind, r.id])).toEqual([["guest", "a"]]);
  });
  it("the spouses are nobody's recipient: no link, not in the queue (AC17)", () => {
    const spouse = { ...guest("s", null), spouse: "A" } as GuestView;
    const out = recipientsOf([spouse, guest("a", null)], []);
    expect(out.map((r) => r.id)).toEqual(["a"]);
    expect(createAllTargets(out, snap(), NOW).recipients.map((r) => r.id)).toEqual(["a"]);
  });
  it("treats a group without rsvpMode as together", () => {
    const g = { id: "g1", name: "G", deletedAt: null, version: 1 } as GroupView;
    expect(recipientsOf([guest("a", "g1")], [g])[0]).toMatchObject({ kind: "group" });
  });
});

describe("linkState precedence", () => {
  const [r] = recipientsOf([guest("a", "g1"), guest("b", "g1")], [group("g1")]);
  const recipient = r!;
  const working = link({ id: "l1", groupId: "g1" });

  it("Scaduto comes first, whatever else is true", () => {
    const state = linkState(
      recipient,
      snap({
        expiresOn: "2027-05-31",
        links: [{ ...working, sharedAt: "2027-01-01T10:00:00Z" }],
        resendGuestIds: ["a"],
      }),
      NOW,
    );
    expect(state).toEqual({ kind: "expired", on: "2027-05-31" });
    expect(linkStateText(state)).toBe("Scaduto il 31 maggio 2027");
  });
  it("the expiry day itself still works (Europe/Rome day)", () => {
    expect(isExpired("2027-06-01", new Date("2027-06-01T21:59:59Z"))).toBe(false);
    expect(isExpired("2027-06-01", new Date("2027-06-01T22:00:00Z"))).toBe(true);
    expect(isExpired(null, NOW)).toBe(false);
  });
  it("a working link is Da condividere or Condiviso il", () => {
    expect(linkState(recipient, snap({ links: [working] }), NOW)).toEqual({ kind: "to_share" });
    const shared = linkState(
      recipient,
      snap({ links: [{ ...working, sharedAt: "2027-03-12T10:00:00Z" }] }),
      NOW,
    );
    expect(linkStateText(shared)).toBe("Condiviso il 12 marzo");
  });
  it("a working link wins over Da rimandare", () => {
    expect(linkState(recipient, snap({ links: [working], resendGuestIds: ["a"] }), NOW).kind).toBe(
      "to_share",
    );
  });
  it("Da rimandare when someone was sent a link that no longer covers them", () => {
    const dormant = link({ id: "l1", groupId: "g1", working: false });
    expect(
      linkState(recipient, snap({ links: [dormant], resendGuestIds: ["b", "zz"] }), NOW),
    ).toEqual({
      kind: "resend",
      guestIds: ["b"],
    });
    expect(linkStateText({ kind: "resend", guestIds: ["b"] })).toBe("Il link non funziona più");
  });
  it("a revoked link is no link", () => {
    const revoked = link({ groupId: "g1", revokedAt: "2027-02-01T00:00:00Z" });
    expect(linkOf(recipient, [revoked])).toBeNull();
    expect(linkState(recipient, snap({ links: [revoked] }), NOW)).toEqual({ kind: "none" });
    expect(linkStateText({ kind: "none" })).toBe("Nessun link");
  });
});

describe("Map/Set lookups", () => {
  it("presenceOf reads a Map: first response of a person wins, no scan", () => {
    const r = (guestId: string, status: "yes" | "no") => ({
      guestId,
      status,
      diet: [],
      dietNote: null,
      answeredAt: "x",
    });
    const responses = [r("a", "no"), r("a", "yes"), r("b", "yes")];
    const find = vi.spyOn(responses, "find");
    expect(presenceOf("a", responses)).toBe("no");
    expect(presenceOf("b", responses)).toBe("yes");
    expect(presenceOf("zz", responses)).toBe("pending");
    expect(find).not.toHaveBeenCalled();
  });

  it("linkOf skips revoked links and keeps the first of a recipient", () => {
    const recipient = recipientsOf([guest("a", "g1")], [group("g1")])[0]!;
    const revoked = link({ id: "r", groupId: "g1", revokedAt: "2027-01-02T00:00:00Z" });
    const first = link({ id: "f", groupId: "g1" });
    const second = link({ id: "s", groupId: "g1" });
    expect(linkOf(recipient, [revoked, first, second])?.id).toBe("f");
  });

  it("linkState reads the resend list as a Set, without includes", () => {
    const recipient = recipientsOf([guest("a", null), guest("b", null)], [])[0]!;
    const resendGuestIds = ["a"];
    const includes = vi.spyOn(resendGuestIds, "includes");
    expect(linkState(recipient, snap({ resendGuestIds }), NOW)).toEqual({
      kind: "resend",
      guestIds: ["a"],
    });
    expect(includes).not.toHaveBeenCalled();
  });
});

describe("presenceSummary", () => {
  const responses = [
    { guestId: "a", status: "yes" as const, diet: [], dietNote: null, answeredAt: "x" },
    { guestId: "b", status: "yes" as const, diet: [], dietNote: null, answeredAt: "x" },
    { guestId: "c", status: "no" as const, diet: [], dietNote: null, answeredAt: "x" },
  ];
  it("says '2 sì · 1 in attesa' and leaves zeros out", () => {
    expect(presenceSummary(["a", "b", "d"], responses)).toBe("2 sì · 1 in attesa");
    expect(presenceSummary(["a", "b"], responses)).toBe("2 sì");
    expect(presenceSummary(["a", "c", "d"], responses)).toBe("1 sì · 1 no · 1 in attesa");
    expect(presenceSummary([], responses)).toBe("");
  });
  it("names the link state of a group in every case, without 'link nessun link'", () => {
    const name = (state: Parameters<typeof groupAccessibleName>[2]) =>
      groupAccessibleName("Famiglia Rossi", "2 sì", state);
    expect(name({ kind: "none" })).toBe("Famiglia Rossi, 2 sì");
    expect(name(null)).toBe("Famiglia Rossi, 2 sì");
    expect(name({ kind: "to_share" })).toBe("Famiglia Rossi, 2 sì, link da condividere");
    expect(name({ kind: "resend", guestIds: ["a"] })).toBe(
      "Famiglia Rossi, 2 sì, il link non funziona più",
    );
    expect(name({ kind: "expired", on: "2027-05-31" })).toBe(
      "Famiglia Rossi, 2 sì, link scaduto il 31 maggio 2027",
    );
  });
  it("builds the accessible name of a group", () => {
    expect(
      groupAccessibleName("Famiglia Rossi", "2 sì · 1 in attesa", {
        kind: "shared",
        sharedAt: "2027-03-12T10:00:00Z",
      }),
    ).toBe("Famiglia Rossi, 2 sì, 1 in attesa, link condiviso il 12 marzo");
  });
});

describe("createAllTargets", () => {
  const recipients = recipientsOf(
    [guest("a", "g1"), guest("b", null), guest("c", null)],
    [group("g1")],
  );
  it("counts recipients without a non-revoked link, Da rimandare included", () => {
    const s = snap({ links: [link({ groupId: "g1" })], resendGuestIds: ["b"] });
    expect(createAllTargets(recipients, s, NOW).recipients.map((r) => r.id)).toEqual(["b", "c"]);
  });
  it("is disabled after the expiry", () => {
    expect(createAllTargets(recipients, snap({ expiresOn: "2027-05-01" }), NOW).disabled).toBe(
      true,
    );
    expect(createAllTargets(recipients, snap(), NOW).disabled).toBe(false);
  });
});

describe("WhatsApp text", () => {
  const input = { couple: ["Tito", "Jolanda"], url: "https://x.test/rsvp/T" };
  it("greets 1, 2 and 3 first names", () => {
    expect(greetingNames(["Anna"])).toBe("Anna");
    expect(greetingNames(["Anna", "Luca"])).toBe("Anna e Luca");
    expect(whatsappText({ ...input, firstNames: ["Anna", "Luca", "Sara"] })).toBe(
      "Ciao Anna, Luca e Sara! Tito e Jolanda si sposano e vorrebbero sapere se ci sarete. Rispondi da qui, ci vuole un minuto: https://x.test/rsvp/T",
    );
  });
  it("with 4 people or none says 'Ciao a tutti!'", () => {
    expect(whatsappText({ ...input, firstNames: ["A", "B", "C", "D"] })).toMatch(/^Ciao a tutti! /);
    expect(whatsappText({ ...input, firstNames: [] })).toMatch(/^Ciao a tutti! /);
  });
  it("encodes special characters in the href", () => {
    const href = whatsappHref(whatsappText({ ...input, firstNames: ["Zoë"] }));
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    expect(href).toContain("Zo%C3%AB");
    expect(href).toContain("%3A%20https%3A%2F%2Fx.test%2Frsvp%2FT");
    expect(href).not.toMatch(/[ ?&]text=.*[ &]/);
  });
  it("gives Telegram the link apart from the words", () => {
    expect(telegramHref("https://x.test/rsvp/prova/T", "Ciao Zoë & co!")).toBe(
      "https://t.me/share/url?url=https%3A%2F%2Fx.test%2Frsvp%2Fprova%2FT&text=Ciao%20Zo%C3%AB%20%26%20co!",
    );
  });
  it("lists the names of the people to resend to", () => {
    expect(resendNames(["a", "zz"], [guest("a", null)])).toEqual(["A Rossi"]);
  });
  it("adds 'entro il {data}' to the one 'Rispondi' sentence while the deadline is not past, 'oggi' included (AC10, DES-113)", () => {
    const base = { ...input, firstNames: ["Anna"], deadline: "2027-06-12" };
    const text = whatsappText({ ...base, now: new Date("2027-06-12T21:30:00Z") });
    expect(text).toContain(
      "sapere se ci sarete. Rispondi da qui entro il 12 giugno, ci vuole un minuto: ",
    );
    expect(text.match(/Rispondi/g)).toHaveLength(1);
    // the elided article of 8 and 11 (DES-110)
    expect(whatsappText({ ...base, deadline: "2027-12-08", now: NOW })).toContain(
      "entro l'8 dicembre,",
    );
    expect(whatsappText({ ...base, deadline: "2027-12-11", now: NOW })).toContain(
      "entro l'11 dicembre,",
    );
    // 2027-06-12 22:00Z is already the 13th in Rome: past
    expect(whatsappText({ ...base, now: new Date("2027-06-12T22:00:00Z") })).not.toContain("entro");
    expect(whatsappText({ ...base, deadline: null, now: NOW })).not.toContain("entro");
    expect(whatsappText({ ...input, firstNames: ["Anna"] })).not.toContain("entro");
  });
});

describe("withArticle (DES-110)", () => {
  it("elides before 8 and 11 only, long or short month", () => {
    expect(withArticle("8 dic")).toBe("l'8 dic");
    expect(withArticle("11 dicembre")).toBe("l'11 dicembre");
    expect(withArticle("12 giugno")).toBe("il 12 giugno");
    expect(withArticle("18 giugno")).toBe("il 18 giugno");
    expect(withArticle("1 mag")).toBe("il 1 mag");
    expect(withArticle("28 mar")).toBe("il 28 mar");
    expect(withArticle("8 dic", "al")).toBe("all'8 dic");
    expect(withArticle("11 dic", "al")).toBe("all'11 dic");
    expect(withArticle("12 dic", "al")).toBe("al 12 dic");
    expect(deadlineWarningText({ kind: "after_answers", on: "2027-10-08" })).toBe(
      "Le risposte si chiudono comunque l'8 ottobre, 30 giorni dopo il matrimonio: vale quella data.",
    );
  });
});

describe("effectiveDeadline and deadlineWarnings (AC9)", () => {
  const s = { weddingDate: "2027-09-03" };

  it("is the first of deadline and date + 30; none without a deadline", () => {
    expect(effectiveDeadline({ responsesUntil: null, ...s })).toBeNull();
    expect(effectiveDeadline({ responsesUntil: "2027-06-12", weddingDate: null })).toEqual({
      on: "2027-06-12",
      by: "deadline",
    });
    expect(effectiveDeadline({ responsesUntil: "2027-11-01", ...s })).toEqual({
      on: "2027-10-03",
      by: "wedding",
    });
    expect(effectiveDeadline({ responsesUntil: "2027-10-03", ...s })?.by).toBe("deadline");
  });
  it("quotes a day never later than date + 30 (FEAT-2026-039)", () => {
    expect(quotedDeadline(null, "2027-09-03")).toBeNull();
    expect(quotedDeadline("2027-10-04", "2027-09-03")).toBe("2027-10-03");
    expect(quotedDeadline("2027-06-12", "2027-09-03")).toBe("2027-06-12");
    expect(quotedDeadline("2027-06-12", null)).toBe("2027-06-12");
  });
  it("warns once: past date + 30, else after the wedding", () => {
    expect(deadlineWarnings(null, s)).toEqual([]);
    expect(deadlineWarnings("2027-09-03", s)).toEqual([]);
    expect(deadlineWarnings("2027-09-04", s)).toEqual([
      { kind: "after_wedding", on: "2027-09-03" },
    ]);
    expect(deadlineWarnings("2027-10-03", s)).toEqual([
      { kind: "after_wedding", on: "2027-09-03" },
    ]);
    expect(deadlineWarnings("2027-10-04", s)).toEqual([
      { kind: "after_answers", on: "2027-10-03" },
    ]);
    expect(deadlineWarnings("2027-10-04", { weddingDate: null })).toEqual([]);
    expect(deadlineWarningText({ kind: "after_wedding", on: "2027-09-03" })).toBe(
      "È dopo la data del matrimonio (3 settembre).",
    );
    expect(deadlineWarningText({ kind: "after_answers", on: "2027-10-03" })).toBe(
      "Le risposte si chiudono comunque il 3 ottobre, 30 giorni dopo il matrimonio: vale quella data.",
    );
  });
  it("says why the answers are closed", () => {
    expect(answersClosedText({ responsesUntil: "2027-06-12", ...s })).toBe(ANSWERS_CLOSED);
    for (const responsesUntil of [null, "2027-12-01"]) {
      expect(answersClosedText({ responsesUntil, ...s })).toContain("30 giorni dopo il matrimonio");
    }
  });
});

describe("dateNoticeCount (AC14, BR9)", () => {
  const resp = (guestId: string, answeredAt: string): RsvpResponse => ({
    guestId,
    status: "yes",
    diet: [],
    dietNote: null,
    answeredAt,
  });
  const CHOSEN = "2027-03-01T10:00:00.500000+00:00";
  const guests = [
    guest("a", null),
    guest("b", null),
    guest("c", null),
    guest("d", null, { deletedAt: "2027-01-01T00:00:00Z" }),
  ];
  const responses = [
    resp("a", "2027-02-01T10:00:00+00:00"),
    resp("b", CHOSEN), // exactly at chosen_at: not counted
    resp("c", "2027-03-01T10:00:00.499999+00:00"), // a microsecond before: counted
    resp("d", "2027-01-01T10:00:00+00:00"), // deleted person: not counted
  ];
  it("counts live people answered strictly before the date was chosen, to the microsecond", () => {
    expect(
      dateNoticeCount({ responses, dateChosenAt: CHOSEN, dateNoticeDismissedFor: null }, guests),
    ).toBe(2);
  });
  it("QA-F3: the spouses' automatic Sì is not counted: they have no link to resend", () => {
    const spouses = [
      { ...guest("s1", null), spouse: "A" },
      { ...guest("s2", null), spouse: "B" },
    ] as GuestView[];
    const early = [
      resp("s1", "2027-01-01T10:00:00+00:00"),
      resp("s2", "2027-01-01T10:00:00+00:00"),
    ];
    const snapshot = { dateChosenAt: CHOSEN, dateNoticeDismissedFor: null };
    expect(
      dateNoticeCount({ responses: [...responses, ...early], ...snapshot }, [
        ...guests,
        ...spouses,
      ]),
    ).toBe(2);
    expect(dateNoticeCount({ responses: early, ...snapshot }, spouses)).toBe(0);
  });
  it("is 0 without a taken date, after 'Ho capito' for this date, and on old data", () => {
    expect(dateNoticeCount({ responses, dateChosenAt: null }, guests)).toBe(0);
    expect(
      dateNoticeCount({ responses, dateChosenAt: CHOSEN, dateNoticeDismissedFor: CHOSEN }, guests),
    ).toBe(0);
    // a different chosen_at (date chosen again) shows it again
    expect(
      dateNoticeCount(
        { responses, dateChosenAt: CHOSEN, dateNoticeDismissedFor: "2027-02-01T00:00:00+00:00" },
        guests,
      ),
    ).toBe(2);
    expect(dateNoticeCount({ responses }, guests)).toBe(0);
  });
  it("compareInstants orders microseconds and refuses non instants", () => {
    expect(compareInstants("2027-03-01T10:00:00.000001Z", "2027-03-01T10:00:00.000002Z")).toBe(-1);
    expect(compareInstants("2027-03-01T11:00:00+01:00", "2027-03-01T10:00:00Z")).toBe(0);
    expect(compareInstants("x", "2027-03-01T10:00:00Z")).toBeNull();
  });
});

describe("markPresencePreview (AC7, D10)", () => {
  const r = (
    guestId: string,
    status: "yes" | "no",
    extra: Partial<RsvpResponse> = {},
  ): RsvpResponse => ({
    guestId,
    status,
    diet: [],
    dietNote: null,
    answeredAt: "2027-01-01T10:00:00Z",
    source: "couple",
    ...extra,
  });
  const responses = [
    r("y1", "yes", { diet: ["vegan"], source: "guest" }),
    r("y2", "yes", { dietNote: "niente noci" }),
    r("n1", "no", { source: "guest" }),
  ];
  const ids = ["y1", "y2", "n1", "none1", "none2", "y1"];
  it("Sì: who is already Sì stays, preferences are kept", () => {
    expect(markPresencePreview(ids, "yes", responses)).toEqual({
      total: 5,
      toChange: 3,
      alreadyAnswered: 1,
      answeredByGuest: 1,
      preferencesCleared: 0,
      unchanged: 2,
    });
  });
  it("No clears the preferences of the Sì who change", () => {
    expect(markPresencePreview(ids, "no", responses)).toEqual({
      total: 5,
      toChange: 4,
      alreadyAnswered: 2,
      answeredByGuest: 1,
      preferencesCleared: 2,
      unchanged: 1,
    });
  });
  it("In attesa removes every answer; who has none stays as is", () => {
    expect(markPresencePreview(ids, null, responses)).toEqual({
      total: 5,
      toChange: 3,
      alreadyAnswered: 3,
      answeredByGuest: 2,
      preferencesCleared: 2,
      unchanged: 2,
    });
  });
});

describe("restoreChunks (P7, QA-29)", () => {
  const item = (i: number, note: string | null): RestoreItem => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    token: "2027-01-01T10:00:00.123456+00:00",
    previous: {
      status: "yes",
      diet: ["vegan"],
      diet_note: note,
      source: "guest",
      answered_at: "2027-01-01T09:00:00.123456+00:00",
    },
  });
  it("splits in 1000s when the body is small", () => {
    const items = Array.from({ length: 2500 }, (_, i) => item(i, "ok"));
    expect(restoreChunks(items).map((c) => c.length)).toEqual([1000, 1000, 500]);
  });
  it("splits in 500s when 1000 notes of 200 emoji go over 800 KB", () => {
    const emoji = "😀".repeat(200);
    const items = Array.from({ length: 1000 }, (_, i) => item(i, emoji));
    expect(new TextEncoder().encode(JSON.stringify({ items })).length).toBeGreaterThan(
      RESTORE_BODY_LIMIT,
    );
    expect(restoreChunks(items).map((c) => c.length)).toEqual([500, 500]);
  });
  it("keeps halving while a half is still over the limit, measuring each half (REV-65)", () => {
    const items = Array.from({ length: 1000 }, (_, i) => item(i, "😀".repeat(1000)));
    const chunks = restoreChunks(items);
    expect(chunks.map((c) => c.length)).toEqual(Array(8).fill(125));
    for (const c of chunks) {
      expect(new TextEncoder().encode(JSON.stringify({ items: c })).length).toBeLessThanOrEqual(
        RESTORE_BODY_LIMIT,
      );
    }
    expect(chunks.flat()).toEqual(items); // order and content kept
    // a single huge item cannot be split further: it travels alone
    expect(restoreChunks([item(1, "😀".repeat(300_000))]).map((c) => c.length)).toEqual([1]);
  });
  it("restoreItemsOf drops updated_at from previous and keeps the token as it is", () => {
    const row = {
      status: "no" as const,
      diet: [],
      diet_note: null,
      source: "guest" as const,
      answered_at: "a",
      updated_at: "u",
    };
    expect(
      restoreItemsOf([
        { id: "1", previous: row, token: "t" },
        { id: "2", previous: null, token: null },
      ]),
    ).toEqual([
      {
        id: "1",
        token: "t",
        previous: { status: "no", diet: [], diet_note: null, source: "guest", answered_at: "a" },
      },
      { id: "2", token: null, previous: null },
    ]);
  });
});
