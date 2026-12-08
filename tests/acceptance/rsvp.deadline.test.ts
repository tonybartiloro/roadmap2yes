import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deadlineDayText } from "@/features/rsvp/public/format";
import { serviceClient } from "../support/supabase";
import {
  APP_BUILT,
  cleanupAttempts,
  fakeIp,
  fingerprint,
  hiddenFields,
  linkAttempt,
  newGroup,
  newLink,
  newPerson,
  newWedding,
  request,
  stableHeaders,
  startApp,
  submitRpc,
  type AppServer,
  type TestLink,
} from "./support/rsvp";
import type { TestWedding } from "../support/supabase";
import { SPOUSES } from "./support/sql";

/**
 * QA T17 (FEAT-2026-005 PR2, QA-31..34), the public page after the deadline, over HTTP on the BUILT
 * app (own `next start`, no clock cookie) and the real local database. No JavaScript anywhere: the
 * form is posted like a browser without scripts would.
 *
 *  - AC10  open: "Rispondi entro il ..." and the form; closed: no form, no "Modifica", the banner
 *          first (before the `<h1>`), the saved answers read-only, "Nessuna risposta" for who has none
 *  - AC11  a late submit is refused with the banner as the FIRST element (`role="alert"`) and the
 *          words "Quello che hai appena scelto non è stato salvato"; NOTHING is written (answers,
 *          audit) and the limiter is not touched (P4: also for a malformed late submit); reopening
 *          the deadline lets the same page take answers again
 *  - AC14  the server output keeps the note out, whether the late submit was refused or not
 * The deadline is set through the couple's own RPC with a `p_now` three days in the past (the API refuses a
 * past date at the real now), so the page runs on the real clock. Needs `npm run build`.
 */

if (process.env["HEADERS_REQUIRED"] === "1" && !APP_BUILT) {
  throw new Error("HEADERS_REQUIRED=1 but there is no .next/BUILD_ID: run `npm run build`");
}

const NOTE = "nota-tardiva-QA-9142";
// Three days ago: yesterday and today are "not in the past" for it, and the 3-year bound still covers the future.
const THEN = new Date(Date.now() - 3 * 86_400_000).toISOString();
/** A Europe/Rome calendar day `offset` days from now. */
const romeDay = (offset: number): string => {
  const base = new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date())}T00:00:00Z`,
  );
  base.setUTCDate(base.getUTCDate() + offset);
  return base.toISOString().slice(0, 10);
};

async function setDeadline(w: TestWedding, until: string | null, version: number | null) {
  const r = await w.founderClient.rpc("rsvp_set_deadline", {
    p_until: until as string,
    p_expected_version: version as number,
    p_now: THEN,
  });
  if (r.error) throw new Error(`rsvp_set_deadline: ${r.error.message}`);
  return r.data as { version: number; responses_until: string | null };
}

/** "il 12 giugno" / "l'8 giugno": the article of the corrected copy depends on the day (8 and 11 take "l'"). */
const ART = "(?:il |l'|l&#x27;|l&#39;)"; // raw HTML escapes the apostrophe
const day = (iso: string): string => deadlineDayText(iso);
const entro = (iso: string): RegExp => new RegExp(`Rispondi entro ${ART}${day(iso)}\\.`);
const chiuse = (iso: string, tail: string): RegExp =>
  new RegExp(`Le risposte si sono chiuse ${ART}${day(iso)}\\. ${tail}`);

const answersOf = async (weddingId: string) =>
  (await serviceClient().from("rsvp_responses").select("*").eq("wedding_id", weddingId).order("id"))
    .data;
const auditCount = async (weddingId: string) =>
  (
    await serviceClient()
      .from("audit_log")
      .select("id", { count: "exact", head: true })
      .eq("wedding_id", weddingId)
      .eq("table_name", "rsvp_responses")
  ).count;

describe.skipIf(!APP_BUILT)("RSVP public page after the deadline (built app)", () => {
  let app: AppServer;
  const ips: string[] = [];
  const linkIds: string[] = [];
  const ip = () => {
    const v = fakeIp();
    ips.push(v);
    return v;
  };

  beforeAll(async () => {
    app = await startApp();
  }, 120_000);
  afterAll(() => {
    app?.stop();
    cleanupAttempts(ips, linkIds);
  });

  async function world() {
    const w = await newWedding();
    const group = await newGroup(w, "Famiglia Tarda");
    const alba = await newPerson(w, "Alba", group);
    const bruno = await newPerson(w, "Bruno", group, "child");
    const link: TestLink = await newLink(w, { groupId: group });
    linkIds.push(link.linkId);
    return { w, alba, bruno, link };
  }
  // React separates adjacent text with `<!-- -->` in the HTML: the plain text is what a reader sees
  const plain = (r: Awaited<ReturnType<typeof request>>) => ({
    ...r,
    text: r.text.replace(/<!-- -->/g, ""),
  });
  const open = async (link: TestLink, mine: string) =>
    plain(await request(app.base, `/rsvp/${link.token}`, { ip: mine }));
  const post = async (link: TestLink, mine: string, form: FormData) =>
    plain(
      await request(app.base, `/rsvp/${link.token}`, {
        method: "POST",
        ip: mine,
        body: form,
        headers: { origin: app.base },
      }),
    );

  it("open with a future deadline: 'Rispondi entro il ...' and the form; closed the day after: no form, banner first, read-only answers", async () => {
    const { w, alba, link } = await world();
    const mine = ip();
    await submitRpc(link.hash, [{ id: alba, status: "yes", diet: ["vegan"] }]);
    const set = await setDeadline(w, romeDay(5), null);
    expect(set.responses_until).toBe(romeDay(5));
    const live = await open(link, mine);
    expect(live.status).toBe(200);
    expect(live.text).toMatch(entro(romeDay(5)));
    expect(live.text).toContain("<form");
    expect(live.text).not.toContain("Le risposte si sono chiuse");

    await setDeadline(w, romeDay(-1), set.version);
    const before = fingerprint(w.weddingId);
    const closed = await open(link, mine);
    expect(closed.status).toBe(200);
    const html = closed.text;
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<details");
    expect(html).not.toContain("Modifica");
    expect(html).not.toContain("Rispondi entro");
    expect(html).toMatch(chiuse(romeDay(-1), "Per cambiare qualcosa scrivi a chi ti ha invitato\\."));
    expect(html).toMatch(/role="note"[^>]*data-testid="rsvp-closed-banner"|data-testid="rsvp-closed-banner"[^>]*role="note"/);
    // the banner is the first content: before the title
    expect(html.indexOf("rsvp-closed-banner")).toBeGreaterThan(-1);
    expect(html.indexOf("rsvp-closed-banner")).toBeLessThan(html.indexOf("<h1"));
    // the saved answers stay visible, the missing one says "Nessuna risposta" (never "In attesa")
    expect(html).toContain("Alba");
    expect(html).toContain("Nessuna risposta");
    expect(html).not.toContain("In attesa");
    // opening does not write (QA-11 holds for the closed view too)
    expect(fingerprint(w.weddingId)).toBe(before);
  });

  it("the closed page keeps the headers of the open one (same Referrer-Policy, no new header)", async () => {
    const { w, link } = await world();
    const mine = ip();
    const set = await setDeadline(w, romeDay(3), null);
    const live = await open(link, mine);
    await setDeadline(w, romeDay(-2), set.version);
    const closed = await open(link, mine);
    const a = stableHeaders(live.headers);
    const b = stableHeaders(closed.headers);
    delete a["content-length"];
    delete b["content-length"];
    delete a["etag"];
    delete b["etag"];
    delete a["x-nextjs-cache"];
    delete b["x-nextjs-cache"];
    expect(b).toEqual(a);
  });

  it("a late submit (no JS): the refusal banner is the first element, role=alert, nothing is written, the limiter is untouched (AC11, P4)", async () => {
    const { w, alba, bruno, link } = await world();
    const mine = ip();
    await submitRpc(link.hash, [{ id: alba, status: "no" }]);
    const page = await open(link, mine); // opened while still open: the guest has the form
    expect(page.text).toContain("<form");
    const form = new FormData();
    for (const [name, value] of hiddenFields(page.text)) form.append(name, value);
    form.set(`status:${alba}`, "yes");
    form.set(`status:${bruno}`, "yes");
    form.set(`note:${bruno}`, NOTE);
    form.append(`diet:${bruno}`, "vegan");
    await setDeadline(w, romeDay(-1), null); // the deadline passes while the form is open
    const rows = await answersOf(w.weddingId);
    const audit = await auditCount(w.weddingId);
    const attempts = linkAttempt(link.linkId);

    const late = await post(link, mine, form);
    expect(late.status).toBe(200);
    const html = late.text;
    expect(html).toMatch(
      chiuse(
        romeDay(-1),
        "Quello che hai appena scelto non è stato salvato\\. Per cambiare qualcosa scrivi a chi ti ha invitato\\.",
      ),
    );
    expect(html).toMatch(/role="alert"/);
    expect(html.indexOf("rsvp-closed-banner")).toBeLessThan(html.indexOf("<h1"));
    expect(html).not.toContain("<form");
    expect(html).not.toContain(NOTE); // what was typed is not echoed back
    // it shows what IS saved: Alba said no, Bruno has nothing
    expect(html).toContain("Nessuna risposta");

    expect(await answersOf(w.weddingId)).toEqual(rows);
    expect(await auditCount(w.weddingId)).toBe(audit);
    expect(linkAttempt(link.linkId)).toEqual(attempts);
    expect(app.output()).not.toContain(NOTE);
    expect(app.output()).not.toContain(link.token);
  });

  it("a malformed late submit is 'closed' too and consumes no limit (the check comes before the validation, P4)", async () => {
    const { w, alba, link } = await world();
    const mine = ip();
    const page = await open(link, mine);
    const form = new FormData();
    for (const [name, value] of hiddenFields(page.text)) form.append(name, value);
    form.set(`status:${alba}`, "perhaps"); // not a valid answer
    await setDeadline(w, romeDay(-1), null);
    const attempts = linkAttempt(link.linkId);
    const late = await post(link, mine, form);
    expect(late.status).toBe(200);
    expect(late.text).toContain("Quello che hai appena scelto non è stato salvato");
    expect(linkAttempt(link.linkId)).toEqual(attempts);
    // nothing was saved: only the answers of the spouses (yes, couple), which M2 creates with the wedding
    const rows = (await answersOf(w.weddingId)) ?? [];
    expect(rows).toHaveLength(SPOUSES);
    expect(rows.every((r) => r.status === "yes" && r.source === "couple")).toBe(true);
  });

  it("moving or removing the deadline reopens the same page; the old form works again (AC10, AC11)", async () => {
    const { w, alba, link } = await world();
    const mine = ip();
    const first = await setDeadline(w, romeDay(-1), null);
    expect((await open(link, mine)).text).not.toContain("<form");
    const second = await setDeadline(w, romeDay(4), first.version);
    const page = await open(link, mine);
    expect(page.text).toContain("<form");
    expect(page.text).toMatch(entro(romeDay(4)));
    const form = new FormData();
    for (const [name, value] of hiddenFields(page.text)) form.append(name, value);
    form.set(`status:${alba}`, "yes");
    const ok = await post(link, mine, form);
    expect(ok.status).toBe(200);
    expect(ok.text).not.toContain("Quello che hai appena scelto non è stato salvato");
    // Alba's answer plus the spouses' (M2)
    const saved = (await answersOf(w.weddingId)) ?? [];
    expect(saved.map((r) => r.status)).toEqual(Array(1 + SPOUSES).fill("yes"));
    expect(saved.find((r) => r.id === alba)).toMatchObject({ status: "yes", source: "guest" });

    await setDeadline(w, null, second.version);
    const gone = await open(link, mine);
    expect(gone.text).toContain("<form");
    expect(gone.text).not.toContain("Rispondi entro");
  });

  it("'today' is the last open day: the page still takes answers and says when it closes (BR6)", async () => {
    const { w, alba, link } = await world();
    const mine = ip();
    await setDeadline(w, romeDay(0), null);
    const page = await open(link, mine);
    expect(page.text).toMatch(entro(romeDay(0)));
    const form = new FormData();
    for (const [name, value] of hiddenFields(page.text)) form.append(name, value);
    form.set(`status:${alba}`, "yes");
    const ok = await post(link, mine, form);
    expect(ok.text).not.toContain("Quello che hai appena scelto non è stato salvato");
    const saved = (await answersOf(w.weddingId)) ?? [];
    expect(saved.map((r) => r.status)).toEqual(Array(1 + SPOUSES).fill("yes")); // Alba and the spouses (M2)
    expect(saved.find((r) => r.id === alba)).toMatchObject({ status: "yes", source: "guest" });
  });
});
