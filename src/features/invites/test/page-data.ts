import { isMusicId, type PaletteNumber } from "@/domain/invites";
import { todayInRome } from "@/lib/dates/plain-date";
import type { RsvpPageData, RsvpPerson } from "@/features/rsvp/public-rpc";
import type { PageData } from "./ticket";

/**
 * The guest page of a test, from the ticket alone (FEAT-2026-030): the same shape the database gives the real page.
 * Nobody has answered and there is no gift list here. Only types come from `public-rpc`: nothing here reaches it.
 * What the database adds for the wedding page is `live.ts` (FEAT-2026-039).
 */

/** Shaped like the ids of the database, so the form and its parser treat them the same way. */
const personId = (index: number) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;

export function testPageData(data: PageData, now: Date): RsvpPageData {
  const people: RsvpPerson[] = data.people.map((p, index) => ({
    id: personId(index),
    first_name: p.firstName,
    last_name: null,
    category: p.category,
    status: null,
    diet: [],
    diet_note: null,
    answered_at: null,
    ...(data.event === "party" ? { party_only: true } : {}),
  }));
  const part = {
    style: data.style,
    palette: data.palette as PaletteNumber,
    phrase: data.phrase,
    time: data.time,
    ...(isMusicId(data.music) ? { music: data.music } : {}),
  };
  const on = data.responsesUntil;
  return {
    couple: [data.couple[0] ?? null, data.couple[1] ?? null],
    date: data.date,
    location: data.location?.name ? { name: data.location.name, comune: data.location.comune } : null,
    // the last open day is included, as in the database
    deadline: on ? { on, closed: todayInRome(now) > on } : null,
    people,
    gifts: null,
    invitation: {
      // the names in the ticket are already in the order the couple chose
      first: 1,
      people: people.map((p) => p.id),
      wedding: data.event === "wedding" ? part : null,
      party: data.event === "party" ? part : null,
    },
  };
}
