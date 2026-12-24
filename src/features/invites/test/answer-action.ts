"use server";

import { refresh } from "next/cache";
import { parseAnswers } from "@/features/rsvp/public/answers";
import type { RsvpFormState } from "@/features/rsvp/public/state";
import { getNow } from "@/lib/clock";
import { testPageData } from "./page-data";
import { readPageTicket } from "./ticket";

/**
 * The answer of a test page (FEAT-2026-030, AC13/AC14): it looks like the real one and saves NOTHING. It must not
 * import Supabase nor `public-rpc` (a test reads its imports). The ticket is checked again: a server action is a
 * public endpoint.
 */
export async function answerTest(
  ticket: string,
  _previous: RsvpFormState,
  formData: FormData,
): Promise<RsvpFormState> {
  if (typeof ticket !== "string" || !(formData instanceof FormData)) return { status: "unavailable" };

  const now = await getNow();
  const read = readPageTicket(ticket, now);
  if (!read.ok) {
    // Expired while the page was open: the page is drawn again and says so.
    if (read.why === "expired") refresh();
    return { status: "unavailable" };
  }

  const page = testPageData(read.data, now);
  if (page.deadline?.closed) return { status: "closed", people: page.people, deadlineOn: page.deadline.on };

  const parsed = parseAnswers(formData);
  if (!parsed.ok || parsed.chosen === 0) {
    return { status: "error", kind: parsed.ok ? "none" : "invalid", values: parsed.values };
  }
  const answers = new Map(parsed.answers.map((a) => [a.id, a]));
  const people = page.people.map((person) => {
    const answer = answers.get(person.id);
    return answer?.status
      ? { ...person, status: answer.status, diet: answer.diet, diet_note: answer.diet_note }
      : person;
  });
  return { status: "saved", people, changed: [] };
}
