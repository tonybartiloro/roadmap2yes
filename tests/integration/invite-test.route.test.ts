import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TestEmailReply, TestScreen } from "@/features/invites/test/contract";
import type { Json } from "@/lib/supabase/database.types";
import { linkFor, makeGroup, NOW, setCouple } from "../acceptance/support/invites";
import { newWedding } from "../acceptance/support/rsvp";
import { sql } from "../acceptance/support/sql";
import { makeInviteGif } from "../support/invite-gif";
import { stackEnv, type TestWedding } from "../support/supabase";

/**
 * FEAT-2026-030 T4 (AC13, AC15): a test by email against the local database and the local Mailpit. It makes its own
 * wedding, resets nothing and removes only its own rows. Fake names only.
 */
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date(NOW) }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: () => undefined,
}));

import { POST } from "@/app/api/inviti/prova/route";
import { prepareTestAction } from "@/features/invites/test/actions";

const MAILPIT = process.env["MAILPIT_API_URL"] ?? "http://127.0.0.1:54426";
const SITE = "https://r2y.example.test";
const EVENT = "wedding";

let w: TestWedding;
let guestIds: string[];
let to: string;

beforeAll(async () => {
  const env = stackEnv(); // refuses anything that is not the local stack
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", env.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", env.publishableKey);
  vi.stubEnv("SUPABASE_SECRET_KEY", env.secretKey);
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE);
  vi.stubEnv("EMAIL_TRANSPORT", "smtp");
  vi.stubEnv("SMTP_HOST", "127.0.0.1");
  vi.stubEnv("SMTP_PORT", process.env["SMTP_PORT"] ?? "54425");
  w = await newWedding({ date: "2098-06-12" });
  setCouple(w.weddingId);
  state.client = w.founderClient;
  to = `prova.${w.weddingId.slice(0, 8)}@example.test`;

  // something in every table a test must not touch
  const made = await makeGroup(w, "Gruppo Prova", ["Anna", "Luca"]);
  guestIds = made.list;
  sql(`update public.guests set email = 'anna.${w.weddingId.slice(0, 8)}@example.test' where id = '${guestIds[0]}'`);
  const { linkId } = await linkFor(w, { groupId: made.group });
  const card = await w.founderClient.rpc("invite_prepare", { p_link_id: linkId, p_now: NOW });
  const sent = await w.founderClient.rpc("invite_mark_sent", {
    p_link_id: linkId,
    p_channel: "message",
    p_drawn: { wedding: { ...(card.data as { wedding: object }).wedding, phrase: "Con gioia {vi} invitiamo" }, party: null } as Json,
    p_message: "Ciao {nomi}!\n{link}",
    p_now: NOW,
  });
  if (card.error || sent.error) throw new Error(`no sent invitation: ${card.error?.message ?? sent.error?.message}`);
  sql(`insert into public.invite_texts (wedding_id, event, field, value) values ('${w.weddingId}', '${EVENT}', 'phrase', 'Vi aspettiamo')`);
  sql(`insert into private.invite_email_slots (send_id, wedding_id, service, at) values (gen_random_uuid(), '${w.weddingId}', 'smtp', now())`);
}, 60_000);

afterAll(() => {
  vi.unstubAllEnvs();
  if (!w) return;
  for (const table of ["private.email_service_tests", "private.invite_email_slots", "public.invite_texts", "public.sent_invites", "public.rsvp_links"]) {
    sql(`delete from ${table} where wedding_id = '${w.weddingId}'`);
  }
});

const TABLES = [
  "public.guests",
  "public.guest_groups",
  "public.rsvp_links",
  "public.rsvp_link_people",
  "public.rsvp_responses",
  "public.rsvp_settings",
  "public.sent_invites",
  "public.sent_invite_people",
  "public.sent_save_the_dates",
  "private.invite_email_slots",
  "public.invite_texts",
  "public.invite_settings",
  "public.tasks",
];

const fingerprint = () =>
  Object.fromEntries(
    TABLES.map((table) => [
      table,
      sql(`select coalesce(string_agg(t::text, '|' order by t::text), '') from ${table} t where wedding_id = '${w.weddingId}'`),
    ]),
  );

const screenFor = (ids: string[]): TestScreen => ({
  event: EVENT,
  style: "ceralacca",
  palette: 1,
  time: "17:30",
  music: null,
  first: 1,
  texts: { phrase: "Testo non salvato", chat: null, subject: null, email: null },
  guestIds: ids,
});

async function test(): Promise<TestEmailReply> {
  const prepared = await prepareTestAction(screenFor(guestIds));
  if (!prepared.ok || !prepared.test.email.ok) throw new Error(JSON.stringify(prepared));
  const body = new FormData();
  body.set("ticket", prepared.test.email.ticket);
  body.set("to", to);
  body.set("gif", new Blob([makeInviteGif()]), "invito.gif");
  const headers = { host: "r2y.example.test", origin: SITE };
  const response = await POST(new Request(`${SITE}/api/inviti/prova`, { method: "POST", body, headers }));
  return (await response.json()) as TestEmailReply;
}

const counted = () => Number(sql(`select count(*) from private.email_service_tests where wedding_id = '${w.weddingId}'`));

describe("a test by email", () => {
  it("five leave and the sixth is refused; nothing of the guests changes", async () => {
    const before = fingerprint();
    expect(before["public.guests"]).not.toBe("");
    for (const table of ["public.rsvp_links", "public.sent_invites", "private.invite_email_slots", "public.invite_texts"]) {
      expect(before[table]).not.toBe("");
    }

    for (let i = 0; i < 5; i += 1) expect(await test()).toEqual({ kind: "sent" });
    expect(await test()).toEqual({ kind: "refused", why: "limit" });
    expect(counted()).toBe(5);

    const found = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json()) as {
      messages: { Subject: string; To: { Address: string }[]; Cc: unknown[] | null; Bcc: unknown[] | null }[];
    };
    expect(found.messages).toHaveLength(5);
    for (const message of found.messages) {
      expect(message.Subject).toMatch(/^\[Prova\] /);
      expect(message.To.map((a) => a.Address)).toEqual([to]);
      expect([...(message.Cc ?? []), ...(message.Bcc ?? [])]).toEqual([]);
    }

    expect(fingerprint()).toEqual(before);
  }, 60_000);
});

describe("another wedding's guests (REV-2)", () => {
  it("are refused, alone or among one's own: no name of theirs gets into a test", async () => {
    const other = await newWedding({ date: "2098-06-12" });
    setCouple(other.weddingId);
    const theirs = (await makeGroup(other, "Gruppo Altrui", ["Marta", "Sofia"])).list;
    state.client = w.founderClient;
    for (const ids of [theirs, [...guestIds, theirs[0]!]]) {
      expect(await prepareTestAction(screenFor(ids))).toEqual({ ok: false, why: "changed" });
    }
    // the same ids are good for who owns them: it is the wedding that refuses
    state.client = other.founderClient;
    expect((await prepareTestAction(screenFor(theirs))).ok).toBe(true);
    state.client = w.founderClient;
  }, 60_000);
});
