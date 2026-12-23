import { randomUUID } from "node:crypto";
import { deriveRsvpToken, hashRsvpToken } from "@/features/rsvp/token";
import { serviceClient, type TestWedding } from "../../support/supabase";
import { newGroup, newPerson, RSVP_SECRET, type TestLink } from "./rsvp";
import { sql } from "./sql";

/**
 * Helpers of the QA tests of FEAT-2026-026 (invitation page, divided groups). All names are fake: the couple is
 * Jolanda and Tito, the guests Anna, Luca, Marta, Paolo, Sofia, Leo and Nina. Local stack only.
 */

export const COUPLE = ["Jolanda", "Tito"] as const;
export const NOW = "2027-01-10T10:00:00Z";

/** Both partners get a first name: the invitation needs one (BR4). */
export function setCouple(weddingId: string, names: readonly [string, string] = COUPLE): void {
  sql(
    `update public.wedding_partners set first_name = case slot when 'A' then '${names[0]}' else '${names[1]}' end where wedding_id = '${weddingId}'`,
  );
}

export type Kind = "adult" | "child" | "infant";

/** A group with the people in order (adult unless told); returns ids by first name. */
export async function makeGroup(
  w: TestWedding,
  name: string,
  people: ReadonlyArray<string | [string, Kind]>,
): Promise<{ group: string; ids: Record<string, string>; list: string[] }> {
  const group = await newGroup(w, name);
  const ids: Record<string, string> = {};
  const list: string[] = [];
  for (const p of people) {
    const [first, kind] = typeof p === "string" ? [p, "adult" as Kind] : p;
    ids[first] = await newPerson(w, first, group, kind);
    list.push(ids[first]);
  }
  return { group, ids, list };
}

/** A link for any target, made the way the app does (derived token, only the hash is stored). */
export async function linkFor(
  w: TestWedding,
  target: { groupId: string } | { guestId: string } | { splitId: string },
): Promise<TestLink> {
  const linkId = randomUUID();
  const token = deriveRsvpToken(RSVP_SECRET, linkId);
  const hash = hashRsvpToken(token);
  const key =
    "groupId" in target
      ? { group_id: target.groupId }
      : "guestId" in target
        ? { guest_id: target.guestId }
        : { split_id: target.splitId };
  const r = await w.founderClient.rpc("rsvp_create_links", {
    p_items: [{ link_id: linkId, token_hash: hash, ...key }] as never,
  });
  if (r.error) throw new Error(`rsvp_create_links: ${r.error.message}`);
  if (!(r.data as { created: string[] }).created.includes(linkId)) throw new Error("link skipped");
  return { linkId, token, hash };
}

/** The public page of a link, as the server reads it (`rsvp_page` with the secret key). */
export async function pageOf(hash: string, now: string = NOW): Promise<Record<string, unknown>> {
  const r = await serviceClient().rpc("rsvp_page", { p_token_hash: hash, p_now: now });
  if (r.error) throw new Error(`rsvp_page: ${r.error.message}`);
  return r.data as Record<string, unknown>;
}

/** First names as the page shows them: the order of the invitation when there is one, else the list's. */
export const namesOn = (page: Record<string, unknown>): string[] => {
  const people = (page["people"] as { id: string; first_name: string }[] | undefined) ?? [];
  const order = (page["invitation"] as { people: string[] } | null | undefined)?.people;
  return order
    ? order.map((id) => people.find((p) => p.id === id)?.first_name ?? "?")
    : people.map((p) => p.first_name);
};

/** What `private.rsvp_cover` says now: `link_id:guest_id` pairs, sorted. */
export function coverNow(weddingId: string): string[] {
  const out = sql(
    `select link_id || ':' || guest_id from private.rsvp_cover('${weddingId}', null, '${NOW}') order by 1`,
  );
  return out === "" ? [] : out.split("\n");
}

/** Links (shared or not, working or not) with the people they cover in the given group, by the database. */
export function linksCovering(weddingId: string, groupId: string): Map<string, Set<string>> {
  const out = sql(
    `select c.link_id || ':' || c.guest_id from private.rsvp_cover('${weddingId}', null, '${NOW}') c
     join public.guests g on g.id = c.guest_id where g.group_id = '${groupId}'`,
  );
  const map = new Map<string, Set<string>>();
  for (const row of out === "" ? [] : out.split("\n")) {
    const [link, guest] = row.split(":") as [string, string];
    (map.get(link) ?? map.set(link, new Set()).get(link)!).add(guest);
  }
  return map;
}

/** Targets of the live people of a group that no unrevoked link serves (what "ne servono N nuovi" counts). */
export function targetsWithoutLink(weddingId: string, groupId: string): number {
  return Number(
    sql(
      `select count(*) from (
         select distinct t.group_id, t.guest_id, t.split_id from private.rsvp_targets('${weddingId}') t
         join public.guests g on g.id = t.person_id
         where g.group_id = '${groupId}' and (t.group_id is not null or t.guest_id is not null or t.split_id is not null)
       ) x
       where not exists (select 1 from public.rsvp_links l
         where l.revoked_at is null and l.wedding_id = '${weddingId}'
           and (l.group_id = x.group_id or l.guest_id = x.guest_id or l.split_id = x.split_id))`,
    ),
  );
}

/** Marks a link shared in the database (the app does it through the RPC; this is the backdated way). */
export function markSharedSql(linkId: string, invite = false): void {
  sql(
    `update public.rsvp_links set shared_at = '2027-01-05T10:00:00Z'${
      invite
        ? ", invite_at = '2027-01-05T10:00:00Z', invite_marks = array['2027-01-05T10:00:00Z'::timestamptz]"
        : ""
    } where id = '${linkId}'`,
  );
}
