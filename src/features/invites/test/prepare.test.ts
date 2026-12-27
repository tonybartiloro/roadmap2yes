import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/features/guests/data";

vi.mock("@/features/rsvp/data", () => ({
  getLinkUrl: vi.fn(async () => ({ ok: true, data: { url: "http://localhost:3000/rsvp/real-link" } })),
}));
import { composeEmail } from "../email/compose";
import type { TestScreen } from "./contract";
import { prepareTest } from "./prepare";
import { readMailTicket, readPageTicket } from "./ticket";

const NOW = new Date("2027-01-10T10:00:00Z");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const USER = { userId: id(900), email: "jolanda@example.test" };
const PEOPLE = [
  { id: id(1), first_name: "Marta", category: "adult" },
  { id: id(2), first_name: "Luca", category: "adult" },
  { id: id(3), first_name: "Sofia", category: "child" },
  { id: id(4), first_name: "Leo", category: "child" },
  { id: id(5), first_name: "Nina", category: "infant" },
];

type World = {
  allowed?: boolean;
  partners?: { slot: string; first_name: string }[];
  date?: string | null;
  guests?: Record<string, unknown>[];
  texts?: Record<string, string>;
  error?: string;
  deadline?: string;
  /** The wedding page; not there = a database without it. */
  page?: { parts?: object[]; images?: object[]; programme?: boolean; moments?: { audience: string }[] };
};

/** Every read answers from `world`; a write does not exist. */
function database(world: World = {}) {
  const tables: Record<string, unknown[]> = {
    weddings: [{ id: id(800), theme_id: "giardino" }],
    wedding_partners: world.partners ?? [
      { slot: "A", first_name: "Jolanda" },
      { slot: "B", first_name: "Tito" },
    ],
    decisions: [
      { key: "date", chosen_option_id: id(700) },
      { key: "location", chosen_option_id: id(701) },
    ],
    date_scenarios: world.date === null ? [] : [{ kind: "fixed", date_from: world.date ?? "2027-06-12" }],
    decision_options: [{ title: "Villa dei Cipressi", comune: "Fiesole" }],
    rsvp_settings: [{ responses_until: world.deadline ?? "2027-05-01" }],
    guests: world.guests ?? PEOPLE,
    invite_texts: Object.entries(world.texts ?? {}).map(([field, value]) => ({ field, value })),
    ...(world.page
      ? {
          wedding_page_parts: world.page.parts ?? [],
          wedding_page_images: world.page.images ?? [],
          programme_settings: [{ visible: world.page.programme ?? false }],
          programme_moments: world.page.moments ?? [],
        }
      : {}),
  };
  const from = vi.fn((table: string) => {
    const answer = <T,>(data: T) => ({ data, error: world.error === table ? { message: "Marta" } : null });
    const query = {
      select: () => query,
      eq: () => query,
      in: () => query,
      is: () => query,
      limit: () => query,
      maybeSingle: async () => answer(tables[table]![0] ?? null),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(answer(tables[table])).then(resolve),
    };
    return query;
  });
  const rpc = vi.fn(async (name: string) => ({
    data:
      name === "has_permission"
        ? (world.allowed ?? true)
        : {
            wedding: {
              style: "ceralacca",
              palette: 2,
              couple: ["Jolanda", "Tito"],
              date: "2027-06-12",
              time: "16:30",
              place: "Villa dei Cipressi, Fiesole",
              phrase: null,
              people: PEOPLE,
              hash: "h",
            },
            party: {
              style: "nero-oro",
              palette: 1,
              couple: ["Jolanda", "Tito"],
              date: "2027-06-12",
              time: "21:30",
              place: "Villa dei Cipressi, Fiesole",
              phrase: null,
              people: PEOPLE,
              hash: "h",
            },
          },
    error: null,
  }));
  return { db: { from, rpc } as unknown as Db, from, rpc };
}

const screen = (patch: Partial<TestScreen> = {}): TestScreen => ({
  event: "wedding",
  style: "ceralacca",
  palette: 2,
  time: "16:30",
  music: null,
  first: 1,
  texts: { phrase: null, chat: null, subject: null, email: null },
  guestIds: PEOPLE.map((p) => p.id),
  ...patch,
});

async function prepared(patch: Partial<TestScreen> = {}, world: World = {}) {
  const result = await prepareTest(database(world).db, screen(patch), USER, NOW);
  if (!result.ok) throw new Error(result.why);
  return result.test;
}

const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
afterEach(() => expect(errors).not.toHaveBeenCalled());

/** What the test is allowed to say differently: the tag and the address. */
const asReal = (value: string, testUrl: string) =>
  value
    .replaceAll("[Prova] ", "")
    .replaceAll(`${testUrl}?invito=party`, "http://localhost:3000/rsvp/real-link?invito=party")
    .replaceAll(testUrl, "http://localhost:3000/rsvp/real-link");

describe("the test says what the real send says", () => {
  const one = [PEOPLE[0]!];
  it.each([
    ["wedding", "many names", PEOPLE, {}],
    ["wedding", "one name", one, {}],
    ["party", "many names", PEOPLE, {}],
    ["wedding", "the couple's own texts", PEOPLE, { subject: "Per {nomi} da {sposi}", email: "Il {data} a {luogo}, {nomi}" }],
  ] as const)("%s, %s", async (event, _title, people, texts) => {
    const style = event === "wedding" ? "ceralacca" : "nero-oro";
    const palette = event === "wedding" ? 2 : 1;
    const real = await composeEmail(
      database({ texts }).db,
      { linkId: id(600), event, guestId: id(1), hash: "h" },
      NOW,
    );
    // the party people for the party, as the database keeps them apart
    const guests = people.map((p) => ({ ...p, party_only: event === "party" }));
    const test = await prepared(
      {
        event,
        style,
        palette,
        time: event === "wedding" ? "16:30" : "21:30",
        guestIds: people.map((p) => p.id),
        // not saved yet: they travel from the screen
        texts: { phrase: null, chat: null, subject: null, email: null, ...texts },
      },
      { guests },
    );
    if (!real.ok || !test.email.ok) throw new Error("not composed");
    // the real card above always has five people
    if (people.length === PEOPLE.length) {
      const sent = real.email.render(false);
      expect(test.content).toEqual(real.email.content);
      expect(asReal(test.email.html, test.url)).toBe(sent.html);
      expect(test.email.subject).toBe(`[Prova] ${sent.subject}`);
      // the sender name, as `guestInviteMessage` writes it
      expect(test.email.from).toBe(real.email.content.coupleText);
      const carried = readMailTicket(test.email.ticket, USER.userId, NOW);
      if (!carried.ok) throw new Error("no ticket");
      expect(carried.data).toMatchObject({ subject: test.email.subject, html: test.email.html, fromName: test.email.from });
      expect(asReal(carried.data.text, test.url)).toBe(sent.text);
    } else {
      expect(test.content.namesText).toBe("Marta");
      expect(test.email.html).toContain("Marta");
      expect(test.email.html).not.toContain("Luca");
    }
  });
});

describe("what travels", () => {
  it("the link opens the same invitation, and the chat carries it", async () => {
    const test = await prepared();
    const read = readPageTicket(test.url.split("/rsvp/prova/")[1]!, NOW);
    expect(read).toMatchObject({ ok: true, data: { themeId: "giardino", couple: ["Jolanda", "Tito"] } });
    expect(test.ownEmail).toBe(USER.email);
    expect(test.expiresAt).toBe("2027-01-13T10:00:00.000Z");
    if (!test.chat.ok) throw new Error("no chat");
    expect(test.chat.text).toContain(`\n${test.url}\nRisposte entro`);
    expect(test.chat.words).toContain("Ciao Marta, Luca, Sofia, Leo e Nina");
    expect(test.chat.words).not.toContain("http");
  });

  it("the link carries the couple's own wedding", async () => {
    const test = await prepared({}, { page: {} });
    const read = readPageTicket(test.url.split("/rsvp/prova/")[1]!, NOW);
    // `id(800)` is the one wedding the user's client reads
    expect(read).toMatchObject({ ok: true, data: { weddingId: id(800) } });
  });

  const part = (name: string, over: object = {}) => ({
    part: name,
    visible: true,
    body: "Testo finto",
    colours: null,
    place_confirmed: true,
    drawn: 1,
    ...over,
  });
  const whole = {
    parts: [part("cover"), part("place"), part("story"), part("dress")],
    images: [{ slot: "cover" }],
    programme: true,
    moments: [{ audience: "wedding" }],
  };
  const but = (name: string, over: object) => ({
    ...whole,
    parts: whole.parts.map((p) => (p.part === name ? part(name, over) : p)),
  });
  const one = (what: string) => `Nella prova non si vede: ${what}.`;
  it.each([
    ["nothing", {}, "Nella prova non si vedono: luogo, programma, storia, vestiti e foto in alto."],
    ["all on", whole, null],
    ["place off", but("place", { visible: false }), one("luogo")],
    ["place of another location", but("place", { place_confirmed: false }), one("luogo")],
    ["no drawing", but("place", { drawn: null }), one("mappa")],
    ["programme off", { ...whole, programme: false }, one("programma")],
    ["moments of the party only", { ...whole, moments: [{ audience: "party" }] }, one("programma")],
    ["story empty", but("story", { body: null }), one("storia")],
    ["clothes off", but("dress", { visible: false }), "Nella prova non si vedono: vestiti."],
    ["no cover photo", { ...whole, images: [] }, one("foto in alto")],
  ])("the line about the wedding page: %s", async (_name, page, line) => {
    expect((await prepared({}, { page })).pageHint).toBe(line);
  });

  it("no line when the page cannot be read", async () => {
    expect((await prepared()).pageHint).toBeNull();
  });

  it("the order of the partners is the one on screen", async () => {
    expect((await prepared({ first: 2 })).content.coupleText).toBe("Tito e Jolanda");
  });

  it("no recipient: the sample names, and no guest is read", async () => {
    const fake = database();
    const result = await prepareTest(fake.db, screen({ guestIds: null }), USER, NOW);
    expect(result).toMatchObject({ ok: true, test: { content: { namesText: "Marta, Luca, Sofia, Leo e Nina" } } });
    expect(fake.from).not.toHaveBeenCalledWith("guests");
  });
});

describe("what cannot be sent", () => {
  it("without a date: text and link only", async () => {
    const test = await prepared({}, { date: null });
    expect(test.email).toEqual({ ok: false, blocked: { why: "no_date" } });
    expect(test.chat.ok).toBe(true);
  });

  it.each([
    ["subject", { subject: "x".repeat(101) }, "email"],
    ["email", { email: "{nome}" }, "email"],
    ["email", { email: "guarda http://a.test/rsvp/abcdefgh123" }, "email"],
    ["phrase", { phrase: "alle {ora}" }, "email"],
    ["chat", { chat: "alle {ora}" }, "chat"],
    ["chat", { chat: "http://a.test/rsvp/abcdefgh123" }, "chat"],
  ] as const)("%s %o stops %s only", async (field, texts, channel) => {
    const test = await prepared({ time: null, texts: { phrase: null, chat: null, subject: null, email: null, ...texts } });
    const [stopped, other] = channel === "email" ? [test.email, test.chat] : [test.chat, test.email];
    expect(stopped).toMatchObject({ ok: false, blocked: { why: "text", field, message: expect.any(String) } });
    expect(other.ok).toBe(true);
  });

  it.each(["x".repeat(91), "{nome}", "due\nrighe"])("an invalid phrase (%o) stops chat and email with its reason", async (phrase) => {
    const test = await prepared({ texts: { phrase, chat: null, subject: null, email: null } });
    const stopped = { ok: false, blocked: { why: "text", field: "phrase", message: expect.any(String) } };
    expect(test.chat).toMatchObject(stopped);
    expect(test.email).toMatchObject(stopped);
  });

  it("a phrase with a missing value is named before the other texts: the sheet turns the video off on it", async () => {
    const test = await prepared({ time: null, texts: { phrase: "alle {ora}", chat: null, subject: "{nome}", email: null } });
    expect(test.email).toMatchObject({ ok: false, blocked: { why: "text", field: "phrase" } });
    // as the real send: the message and the link still leave
    expect(test.chat.ok).toBe(true);
  });

  it.each([
    ["forbidden", { allowed: false }, {}],
    ["no_couple", { partners: [{ slot: "A", first_name: "  " }] }, {}],
    ["changed", { guests: PEOPLE.slice(1) }, {}],
    ["changed", { guests: PEOPLE.map((p) => ({ ...p, party_only: true })) }, {}],
    ["changed", { guests: PEOPLE.map((p) => ({ ...p, deleted_at: "2027-01-01" })) }, {}],
    ["unavailable", { error: "guests" }, {}],
  ] as const)("%s", async (why, world, patch) => {
    expect(await prepareTest(database(world as World).db, screen(patch), USER, NOW)).toEqual({ ok: false, why });
  });

  it("too many names for a link", async () => {
    const guests = Array.from({ length: 150 }, (_, i) => ({ id: id(i + 1), first_name: "Annamaria", category: "adult" }));
    const result = await prepareTest(database({ guests }).db, screen({ guestIds: guests.map((g) => g.id) }), USER, NOW);
    expect(result).toEqual({ ok: false, why: "too_many_names" });
  });
});

describe("a deadline past date + 30 (FEAT-2026-039)", () => {
  // the wedding is on 12 June 2027: answers close on 12 July whatever was chosen
  const world = { deadline: "2027-09-01" };

  it("is named as date + 30 in the email and in the test of chat and email", async () => {
    const real = await composeEmail(
      database(world).db,
      { linkId: id(600), event: "wedding", guestId: id(1), hash: "h" },
      NOW,
    );
    if (!real.ok) throw new Error("not composed");
    const test = await prepared({}, world);
    if (!test.chat.ok || !test.email.ok) throw new Error("blocked");
    for (const text of [real.email.render(false).text, test.chat.text, test.email.html]) {
      expect(text).toContain("Risposte entro il 12 luglio.");
      expect(text).not.toContain("settembre.");
    }
    // the mark of what was seen keeps the stored day
    expect(real.email.words.responsesUntil).toBe("2027-09-01");
  });
});
