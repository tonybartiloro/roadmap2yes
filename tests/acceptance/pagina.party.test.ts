import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXPECTED, WRITTEN } from "@/domain/programme/cases";
import { addPartnerB, type TestWedding } from "../support/supabase";
import { linkFor, makeGroup, setCouple } from "./support/invites";
import {
  APP_BUILT,
  chooseDate,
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
 * FEAT-2026-039 (rules 5 and 6): the wedding page of a link of party guests only never carries the time of the
 * ceremony, another moment or "solo al party", in the page, in the answer of the form, in the calendar or in an
 * error. Read on the BUILT app and the real database (skipped without `npm run build`; CI sets HEADERS_REQUIRED=1).
 * Invented data only.
 */
if (process.env["HEADERS_REQUIRED"] === "1" && !APP_BUILT) {
  throw new Error("HEADERS_REQUIRED=1 but there is no .next/BUILD_ID: run `npm run build`");
}

/** Saturday 4 September 2027, summer time: 16.37 is 14.37 UTC and 22.43 is 20.43 UTC. */
const DATE = "2027-09-04";
const CEREMONY = "16:37";
const PARTY = "22:43";
const CEREMONY_TRACES = ["16:37", "16.37", "T143700Z"];
const ADDRESS = "Via dei Cipressi 7, Fiesole";
const OTHERS = EXPECTED.ordered.filter((title) => !EXPECTED.party.includes(title));
/** The apostrophe is escaped in HTML: search for what comes before it. */
const needle = (text: string) => text.split("'")[0]!;
const placeOf = (title: string) => `Luogo di ${title}`;

type Guests = { link: TestLink; ids: Record<string, string> };

describe.skipIf(!APP_BUILT)("the wedding page of a party only link (built app)", () => {
  let app: AppServer;
  let w: TestWedding;
  let party: Guests;
  let mixed: Guests;
  const ips: string[] = [];
  const linkIds: string[] = [];
  const ip = () => {
    const value = fakeIp();
    ips.push(value);
    return value;
  };

  const ok = async (call: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await call;
    if (error) throw new Error(error.message);
  };

  async function guests(group: string, names: string[], partyOnly: string[]): Promise<Guests> {
    const made = await makeGroup(w, group, names);
    for (const name of partyOnly)
      sql(`update public.guests set party_only = true where id = '${made.ids[name]}'`);
    const link = await linkFor(w, { groupId: made.group });
    linkIds.push(link.linkId);
    await ok(w.founderClient.rpc("rsvp_mark_shared", { p_link_id: link.linkId, p_invite: true }));
    return { link, ids: made.ids };
  }

  beforeAll(async () => {
    app = await startApp(Number(process.env["PAGINA_QA_PORT"] ?? 3397));
    w = await newWedding();
    await addPartnerB(w); // the second partner's row exists only from here
    setCouple(w.weddingId);
    await chooseDate(w, DATE);
    await ok(
      w.founderClient.rpc("invite_settings_save", {
        p_expected_version: 0,
        p_fields: { ceremony_time: CEREMONY, party_time: PARTY },
      }),
    );
    for (const m of WRITTEN) {
      await ok(
        w.founderClient.from("programme_moments").insert({
          wedding_id: w.weddingId,
          starts_at: m.starts,
          title: m.title,
          audience: m.audience,
          place: placeOf(m.title),
        }),
      );
    }
    await ok(w.founderClient.rpc("programme_set_visible", { p_visible: true }));
    const written = [
      ["place", { body: ADDRESS, note: "Parcheggio dietro la villa" }],
      ["story", { body: "Ci siamo conosciuti a Fiesole." }],
      ["dress", { body: "Vestitevi comodi." }],
    ] as const;
    for (const [part, fields] of written) {
      await ok(
        w.founderClient.rpc("wedding_page_save", {
          p_part: part,
          p_expected_version: 0,
          p_fields: fields,
        }),
      );
      await ok(w.founderClient.rpc("wedding_page_show", { p_part: part, p_visible: true }));
    }
    party = await guests("Gruppo Festa", ["Paolo"], ["Paolo"]);
    mixed = await guests("Gruppo Misto", ["Anna", "Leo"], ["Leo"]);
  }, 120_000);

  afterAll(() => {
    app?.stop();
    cleanupAttempts(ips, linkIds);
  });

  const get = (path: string) => request(app.base, path, { ip: ip() });

  /** The form as a phone without JavaScript posts it. */
  async function answerYes(who: Guests, name: string): Promise<string> {
    const mine = ip();
    const path = `/rsvp/${who.link.token}`;
    const page = await request(app.base, path, { ip: mine });
    const form = new FormData();
    for (const [key, value] of hiddenFields(page.text)) form.append(key, value);
    form.set(`status:${who.ids[name]}`, "yes");
    const reply = await request(app.base, path, {
      method: "POST",
      ip: mine,
      body: form,
      headers: { origin: app.base },
    });
    expect(reply.status).toBe(200);
    return reply.text;
  }

  const expectOnlyTheParty = (text: string) => {
    const traces = [
      ...CEREMONY_TRACES,
      ...OTHERS.flatMap((title) => [title, placeOf(title)].map(needle)),
    ];
    for (const trace of traces) expect(text, trace).not.toContain(trace);
    expect(text).not.toMatch(/solo al party/i);
  };

  it("the page, before and after the yes, speaks of the party only", async () => {
    const before = (await get(`/rsvp/${party.link.token}`)).text;
    expect(before).toContain("Ti aspettiamo al party");
    expect(before).toContain(ADDRESS);
    expect(before).toContain("22.43");
    const answered = await answerYes(party, "Paolo");
    const after = (await get(`/rsvp/${party.link.token}`)).text;
    for (const html of [before, answered, after]) expectOnlyTheParty(html);
    // ?invito=matrimonio behaves as if it were not there (rule 5)
    expectOnlyTheParty((await get(`/rsvp/${party.link.token}?invito=matrimonio`)).text);
  });

  it.each(["", "?per=party", "?per=wedding", "?per=matrimonio"])(
    "the calendar%s is the party's",
    async (query) => {
      const file = await get(`/rsvp/${party.link.token}/calendario${query}`);
      expect(file.status).toBe(200);
      expect(file.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
      const text = file.text.replace(/\r\n /g, "");
      expect(text).toContain("SUMMARY:Party di Jolanda e Tito");
      expect(text).toContain("DTSTART:20270904T204300Z");
      expect(text).toContain("Via dei Cipressi 7\\, Fiesole");
      expectOnlyTheParty(text);
    },
  );

  it("an address that does not exist says nothing either", async () => {
    for (const path of ["immagine/cover-large-00000000.jpg", "calendario/altro"]) {
      const reply = await get(`/rsvp/${party.link.token}/${path}`);
      expect(reply.status).toBe(404);
      expectOnlyTheParty(reply.text);
    }
  });

  it("a mixed link has the wedding, one more line and both calendars (rule 6)", async () => {
    const html = (await get(`/rsvp/${mixed.link.token}`)).text;
    expect(html).toContain("16.37");
    expect(html).toContain("Per Leo: il party, dalle 22.43");
    const wedding = (await get(`/rsvp/${mixed.link.token}/calendario`)).text;
    expect(wedding).toContain("DTSTART:20270904T143700Z");
    const later = (await get(`/rsvp/${mixed.link.token}/calendario?per=party`)).text;
    expect(later).toContain("DTSTART:20270904T204300Z");
  });

  it("the server logs no token", () => {
    const out = app.output();
    for (const secret of [party.link.token, mixed.link.token]) expect(out).not.toContain(secret);
    expect(out).not.toContain("info:not_read");
  });
});
