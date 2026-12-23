import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { neutralHtml } from "@/features/rsvp/neutral-html";
import {
  APP_BUILT,
  cleanupAttempts,
  fakeIp,
  fingerprint,
  newWedding,
  request,
  revoke,
  startApp,
  stableHeaders,
  unknownToken,
  type AppServer,
} from "./support/rsvp";
import { linkFor, makeGroup, setCouple } from "./support/invites";
import { addPartnerB, type TestWedding } from "../support/supabase";
import { sql } from "./support/sql";

/**
 * FEAT-2026-026 T13 (AC8, AC19, BR1): the public page of a SENT invitation over HTTP, on the BUILT app and the real
 * database. Same headers as the page of today (noindex, no-store, same-origin referrer), a link preview and a title
 * with no name, no group name, nothing of the other recipients in the HTML, no resource of a third party, and opening
 * writes nothing. Needs `npm run build` (skipped, and reported as skipped, without it; CI sets HEADERS_REQUIRED=1).
 */
if (process.env["HEADERS_REQUIRED"] === "1" && !APP_BUILT) {
  throw new Error("HEADERS_REQUIRED=1 but there is no .next/BUILD_ID: run `npm run build`");
}

const NEUTRAL_BYTES = Buffer.from(neutralHtml());
const GROUP = "Gruppo Segreto Rossi";
const COUPLE_NAMES = ["Jolanda", "Tito"];

describe.skipIf(!APP_BUILT)("the page of a sent invitation (built app)", () => {
  let app: AppServer;
  let w: TestWedding;
  const ips: string[] = [];
  const linkIds: string[] = [];
  const ip = () => {
    const v = fakeIp();
    ips.push(v);
    return v;
  };
  const get = (token: string, query = "") =>
    request(app.base, `/rsvp/${token}${query}`, { ip: ip() });

  let sentA: { token: string; linkId: string };
  let sentB: { token: string; linkId: string };
  let notSent: { token: string; linkId: string };
  let revokedSent: { token: string; linkId: string };
  let partyOnly: { token: string; linkId: string };

  beforeAll(async () => {
    app = await startApp(Number(process.env["RSVP_QA_PORT"] ?? 3311));
    w = await newWedding();
    await addPartnerB(w); // the second partner's row exists only from here
    setCouple(w.weddingId);
    const g = await makeGroup(w, GROUP, ["Anna", "Luca", "Marta", "Sofia"]);
    const split = await w.founderClient.rpc("rsvp_set_split", {
      p_group_id: g.group,
      p_expected_version: 1,
      p_mode: "custom",
      p_splits: [
        { id: null, origin_guest_id: null, guest_ids: [g.ids["Anna"], g.ids["Luca"]] },
        { id: null, origin_guest_id: null, guest_ids: [g.ids["Marta"], g.ids["Sofia"]] },
      ] as never,
    });
    const [a, b] = (split.data as { splits: { id: string }[] }).splits;
    const make = async (target: Parameters<typeof linkFor>[1], send: boolean) => {
      const l = await linkFor(w, target);
      linkIds.push(l.linkId);
      if (send)
        expect(
          (await w.founderClient.rpc("rsvp_mark_shared", { p_link_id: l.linkId, p_invite: true }))
            .error,
        ).toBeNull();
      return { token: l.token, linkId: l.linkId };
    };
    sentA = await make({ splitId: a!.id }, true);
    sentB = await make({ splitId: b!.id }, true);
    const lone = await makeGroup(w, "Gruppo Non Mandato", ["Nina", "Paolo"]);
    notSent = await make({ groupId: lone.group }, false);
    const doomed = await makeGroup(w, "Gruppo Revocato", ["Leo"]);
    revokedSent = await make({ groupId: doomed.group }, true);
    await revoke(w, revokedSent.linkId);
    const party = await makeGroup(w, "Gruppo Solo Festa", ["Marco"]);
    sql(`update public.guests set party_only = true where id = '${party.ids["Marco"]}'`);
    partyOnly = await make({ groupId: party.group }, true);
  }, 120_000);

  afterAll(() => {
    app?.stop();
    cleanupAttempts(ips, linkIds);
  });

  it("a sent invitation: 200, today's headers, only its own people in the HTML, never the group's name", async () => {
    const r = await get(sentA.token);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("referrer-policy")).toBe("same-origin");
    expect(r.headers.get("x-robots-tag")).toMatch(/noindex/);
    expect(r.text).toContain('content="noindex, nofollow"');
    for (const name of ["Anna", "Luca", ...COUPLE_NAMES]) expect(r.text, name).toContain(name);
    for (const other of [
      "Marta",
      "Sofia",
      "Nina",
      "Paolo",
      "Leo",
      "Marco",
      GROUP,
      "Gruppo Non Mandato",
    ]) {
      expect(r.text, `the page of A mentions ${other}`).not.toContain(other);
    }
    const other = await get(sentB.token);
    expect(other.text).toContain("Marta");
    for (const name of ["Anna", "Luca", GROUP])
      expect(other.text, `the page of B mentions ${name}`).not.toContain(name);
  });

  it("the sent page and the page of today have the same headers, title and link preview, with no name in the <head>", async () => {
    const sent = await get(sentA.token);
    const today = await get(notSent.token);
    expect(stableHeaders(sent.headers)).toEqual(stableHeaders(today.headers));
    const head = (html: string) => /<head[\s\S]*?<\/head>/.exec(html)?.[0] ?? "";
    const title = (html: string) => /<title>([^<]*)<\/title>/.exec(head(html))?.[1];
    const meta = (html: string, property: string) =>
      new RegExp(`<meta[^>]+(?:property|name)="${property}"[^>]+content="([^"]*)"`).exec(
        head(html),
      )?.[1];
    expect(title(sent.text)).toBe(title(today.text));
    expect(meta(sent.text, "og:title")).toBe("Conferma la tua presenza");
    expect(meta(sent.text, "og:description")).toBe("Ci vuole un minuto");
    expect(head(sent.text)).not.toMatch(/og:image|twitter:image|rel="image_src"/);
    for (const name of ["Anna", "Luca", "Rossi", GROUP, ...COUPLE_NAMES]) {
      expect(head(sent.text), `<head> mentions ${name}`).not.toContain(name);
    }
  });

  it.each([
    ["?invito=party"],
    ["?invito=zzz"],
    ["?invito=wedding"],
    ["?esito=riprova"],
    ["?invito=party&x=1"],
  ])("%s: the same headers, 200, and no name of another recipient", async (query) => {
    const r = await get(sentA.token, query);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("x-robots-tag")).toMatch(/noindex/);
    for (const name of ["Marta", "Sofia", GROUP]) expect(r.text).not.toContain(name);
  });

  it("no resource of a third party: every src, href, action and CSS url is of the origin", async () => {
    for (const token of [sentA.token, notSent.token, partyOnly.token]) {
      const r = await get(token);
      const refs = [
        ...r.text.matchAll(/\b(?:src|href|action|poster|data)="(https?:\/\/[^"]+)"/g),
      ].map((m) => m[1]!);
      const css = [...r.text.matchAll(/url\(\s*["']?(https?:\/\/[^)"']+)/g)].map((m) => m[1]!);
      const imports = [...r.text.matchAll(/@import\s+(?:url\()?["']?(https?:\/\/[^)"';]+)/g)].map(
        (m) => m[1]!,
      );
      for (const ref of [...refs, ...css, ...imports]) {
        expect(new URL(ref).origin, `third-party resource: ${ref}`).toBe(new URL(app.base).origin);
      }
      const csp = r.headers.get("content-security-policy") ?? "";
      expect(csp).toContain("default-src 'self'");
      expect(csp).not.toMatch(/https?:\/\/(?!127\.0\.0\.1)[a-z0-9.-]+/i);
    }
  });

  it("a party-only invitation and a not-sent link also carry no group name, address or token hash", async () => {
    for (const token of [partyOnly.token, notSent.token]) {
      const r = await get(token);
      expect(r.status).toBe(200);
      for (const s of [
        "Gruppo Solo Festa",
        "Gruppo Non Mandato",
        "token_hash",
        "invite_at",
        "shared_at",
      ]) {
        expect(r.text, s).not.toContain(s);
      }
    }
  });

  it("a revoked invitation is exactly the neutral page of an unknown link, byte for byte", async () => {
    const revoked = await get(revokedSent.token);
    const unknown = await get(unknownToken());
    expect(revoked.status).toBe(404);
    expect(Buffer.compare(revoked.bytes, NEUTRAL_BYTES)).toBe(0);
    expect(Buffer.compare(revoked.bytes, unknown.bytes)).toBe(0);
    expect(stableHeaders(revoked.headers)).toEqual(stableHeaders(unknown.headers));
  });

  it("opening the invitation writes nothing: answers, links, guests and audit are as before", async () => {
    const before = fingerprint(w.weddingId);
    for (const token of [sentA.token, sentB.token, partyOnly.token, notSent.token])
      await get(token);
    await get(sentA.token, "?invito=party");
    expect(fingerprint(w.weddingId)).toBe(before);
  });

  it("the server's own output holds no token and no name", async () => {
    const out = app.output();
    for (const s of [sentA.token, sentB.token, notSent.token, "Anna", "Marta", "Luca", "Sofia"]) {
      expect(out, s).not.toContain(s);
    }
  });
});
