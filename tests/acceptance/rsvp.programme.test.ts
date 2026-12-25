import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXPECTED, MIXED, WRITTEN } from "@/domain/programme/cases";
import { serviceClient, type TestWedding } from "../support/supabase";
import { linkFor, makeGroup, setCouple } from "./support/invites";
import {
  APP_BUILT,
  cleanupAttempts,
  fakeIp,
  hiddenFields,
  newWedding,
  request,
  startApp,
  type AppServer,
  type TestLink,
} from "./support/rsvp";
import { sql } from "./support/sql";

/**
 * FEAT-2026-037 (AC6-AC8, BR1-BR3): the programme of the day as it reaches a guest. The rules of the database are
 * checked against the same cases as the domain; then the raw page and the raw answer of a form posted to the BUILT
 * app are searched for what a guest must not receive. The second part needs `npm run build` (skipped without it;
 * CI sets HEADERS_REQUIRED=1). Invented data only.
 */
if (process.env["HEADERS_REQUIRED"] === "1" && !APP_BUILT) {
  throw new Error("HEADERS_REQUIRED=1 but there is no .next/BUILD_ID: run `npm run build`");
}

type Guests = { link: TestLink; ids: Record<string, string> };

/** Title, place and note of each moment are unique words, so a search of the page says which one leaked. */
const placeOf = (title: string) => `Luogo di ${title}`;
const noteOf = (title: string) => `Nota di ${title}`;
/** The apostrophe is escaped in HTML: search for what comes before it. */
const needle = (text: string) => text.split("'")[0]!;
const tracesOf = (title: string) => [title, placeOf(title), noteOf(title)].map(needle);
const hiddenFrom = (view: "everything" | "party") =>
  EXPECTED.ordered.filter((title) => !EXPECTED[view].includes(title));

const ips: string[] = [];
const linkIds: string[] = [];
const ip = () => {
  const value = fakeIp();
  ips.push(value);
  return value;
};

let w: TestWedding;

async function guests(group: string, names: string[], partyOnly: string[] = []): Promise<Guests> {
  const made = await makeGroup(w, group, names);
  for (const name of partyOnly)
    sql(`update public.guests set party_only = true where id = '${made.ids[name]}'`);
  const link = await linkFor(w, { groupId: made.group });
  linkIds.push(link.linkId);
  return { link, ids: made.ids };
}

async function show(visible: boolean): Promise<void> {
  const done = await w.founderClient.rpc("programme_set_visible", { p_visible: visible });
  if (done.error) throw new Error(`programme_set_visible: ${done.error.message}`);
}

async function write(): Promise<void> {
  w = await newWedding();
  setCouple(w.weddingId);
  // One at a time: two moments at the same time keep the order of writing.
  for (const m of WRITTEN) {
    const done = await w.founderClient.from("programme_moments").insert({
      wedding_id: w.weddingId,
      starts_at: m.starts,
      title: m.title,
      audience: m.audience,
      place: placeOf(m.title),
      note: noteOf(m.title),
    });
    if (done.error) throw new Error(`moment: ${done.error.message}`);
  }
  await show(true);
}

afterAll(() => cleanupAttempts(ips, linkIds));

async function answerYes({ link, ids }: Guests, names: string[]): Promise<void> {
  const done = await serviceClient().rpc("rsvp_submit", {
    p_token_hash: link.hash,
    p_ip_key: null as unknown as string,
    p_answers: names.map((n) => ({
      id: ids[n]!,
      status: "yes",
      diet: [],
      diet_note: null,
      seen_at: null,
    })),
  });
  if (done.error) throw new Error(`rsvp_submit: ${done.error.message}`);
}

async function programmeOf(link: TestLink) {
  const done = await serviceClient().rpc("rsvp_programme", { p_token_hash: link.hash });
  if (done.error) throw new Error(`rsvp_programme: ${done.error.message}`);
  return done.data as {
    programme: { moments: { title: string; for: string | null }[] } | null;
  };
}

describe("the database filters as the domain does", () => {
  beforeAll(write);

  it.each([
    ["everything", []],
    ["party", ["Marta"]],
  ] as const)("who comes to %s reads the shared cases, in their order", async (view, partyOnly) => {
    const link = await guests(`Gruppo ${view}`, ["Marta"], [...partyOnly]);
    await answerYes(link, ["Marta"]);
    const moments = (await programmeOf(link.link)).programme!.moments;
    expect(moments.map((m) => m.title)).toEqual(EXPECTED[view]);
    expect(moments.every((m) => m.for === null)).toBe(true);
  });

  it.each(MIXED)(
    "a link with both kinds, yes from $yes: says for whom what is not for all (BR1, BR2)",
    async ({ yes, reads }) => {
      const link = await guests(`Gruppo misto ${yes.join(" ")}`, ["Anna", "Mario"], ["Mario"]);
      await answerYes(
        link,
        yes.map((kind) => (kind === "party" ? "Mario" : "Anna")),
      );
      const moments = (await programmeOf(link.link)).programme!.moments;
      expect(moments.map((m) => m.title)).toEqual(EXPECTED[reads]);
      expect(moments.map((m) => m.for)).toEqual(
        EXPECTED[reads].map((title) => {
          const { audience } = WRITTEN.find((m) => m.title === title)!;
          return audience === "all" ? null : audience;
        }),
      );
    },
  );
});

describe.skipIf(!APP_BUILT)("the programme on the guests' page (built app)", () => {
  let app: AppServer;
  let whole: Guests;
  let party: Guests;
  let refusing: Guests;

  beforeAll(async () => {
    app = await startApp(Number(process.env["PROGRAMME_QA_PORT"] ?? 3398));
    await write();
    whole = await guests("Gruppo Intero", ["Anna"]);
    party = await guests("Gruppo Festa", ["Marco"], ["Marco"]);
    refusing = await guests("Gruppo No", ["Leo"]);
  }, 120_000);

  afterAll(() => app?.stop());

  const get = async ({ link }: Guests) =>
    (await request(app.base, `/rsvp/${link.token}`, { ip: ip() })).text;

  /** The form as a phone without JavaScript posts it: the answer is the page with the action's result. */
  async function send(who: Guests, name: string, status: "yes" | "no"): Promise<string> {
    const mine = ip();
    const page = await request(app.base, `/rsvp/${who.link.token}`, { ip: mine });
    const form = new FormData();
    for (const [key, value] of hiddenFields(page.text)) form.append(key, value);
    form.set(`status:${who.ids[name]}`, status);
    const reply = await request(app.base, `/rsvp/${who.link.token}`, {
      method: "POST",
      ip: mine,
      body: form,
      headers: { origin: app.base },
    });
    expect(reply.status).toBe(200);
    expect(reply.text).toContain("Grazie! Abbiamo ricevuto le risposte");
    return reply.text;
  }

  const expectNothing = (html: string) => {
    for (const trace of ["Il programma", ...EXPECTED.ordered.flatMap(tracesOf)])
      expect(html, trace).not.toContain(trace);
  };

  it("before the yes the page holds nothing of it (AC6)", async () => {
    for (const who of [whole, party, refusing]) expectNothing(await get(who));
  });

  it("only a no: nothing, in the answer and at the next opening (BR1)", async () => {
    expectNothing(await send(refusing, "Leo", "no"));
    expectNothing(await get(refusing));
  });

  it.each([
    ["everything", () => whole, "Anna"],
    ["party", () => party, "Marco"],
  ] as const)(
    "after the yes, who comes to %s receives their moments and no trace of the others (AC6, AC7)",
    async (view, who, name) => {
      for (const html of [await send(who(), name, "yes"), await get(who())]) {
        expect(html).toContain("Il programma");
        for (const title of EXPECTED[view])
          for (const trace of tracesOf(title)) expect(html, trace).toContain(trace);
        for (const title of hiddenFrom(view))
          for (const trace of tracesOf(title)) expect(html, trace).not.toContain(trace);
        // No sign of who the moments are for, in the page or in the data sent with it.
        expect(html).not.toMatch(/Solo matrimonio|Solo party|audience|for\\?":\\?"(wedding|party)/);
        expect(html).not.toMatch(/>Per [A-Z]/);
      }
    },
  );

  it("switched off it is the page without a programme (AC8)", async () => {
    await show(false);
    const off = await get(whole);
    expectNothing(off);
    expect(off).toContain("Anna");
    await show(true);
    expect(await get(whole)).toContain("Il programma");
  });

  it("a yes changed to no takes it away at once (BR3)", async () => {
    expectNothing(await send(whole, "Anna", "no"));
  });

  it("the server logs no text of a moment and no token", () => {
    const out = app.output();
    for (const s of [whole.link.token, party.link.token, "Cerimonia", "Luogo di"])
      expect(out).not.toContain(s);
    expect(out).not.toContain("programme:not_read");
  });
});
