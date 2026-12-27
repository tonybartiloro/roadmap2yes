"use server";

import { headers } from "next/headers";
import { alertAfterAnswer } from "@/features/alerts/run";
import { clientIp } from "@/features/auth/limiter-keys";
import { getNow } from "@/lib/clock";
import { rsvpLoadProgramme, rsvpSubmit } from "./public-rpc";
import { parseAnswers } from "./public/answers";
import { minimalPeople, type Person, type RsvpFormState } from "./public/state";
import { isRsvpTokenShape } from "./token";

function closedState(r: { deadlineOn: string; people: Person[] }): RsvpFormState {
  return { status: "closed", people: minimalPeople(r.people), deadlineOn: r.deadlineOn };
}

/**
 * Guest answer (T7, ADR-0003). Bound to the token in the page (`submitRsvp.bind(null, token)`), so
 * the browser never chooses which link it writes to. `now` comes from the server clock, the IP from
 * the proxy-trusted headers. It returns closed states only: nothing from Postgres, and nothing about
 * the token, the answers or the ids is ever logged. Any link problem is `unavailable`, the same for
 * every cause (AC6); a server action cannot change the HTTP status.
 */
export async function submitRsvp(
  token: string,
  _previous: RsvpFormState,
  formData: FormData,
): Promise<RsvpFormState> {
  // A server action is a public endpoint: the arguments come from the request whatever the types
  // say, so check them at runtime (REV-116). Only the bound `token` counts, never a form field.
  if (typeof token !== "string" || !isRsvpTokenShape(token) || !(formData instanceof FormData)) {
    return { status: "unavailable" };
  }

  const parsed = parseAnswers(formData);
  const ip = clientIp(await headers());
  const now = await getNow();
  if (!parsed.ok || parsed.chosen === 0) {
    // Malformed or zero choices (AC4): nothing is written. The DB decides "closed" first, also for
    // an empty payload (P4); an empty list is otherwise rejected before the limiter or any write, so
    // asking costs nothing, and a late guest always sees the closed page.
    const probe = await rsvpSubmit({ token, ip, answers: [], now });
    if (probe.state === "closed") return closedState(probe);
    if (probe.state === "neutral") return { status: "unavailable" };
    return { status: "error", kind: parsed.ok ? "none" : "invalid", values: parsed.values };
  }

  const result = await rsvpSubmit({ token, ip, answers: parsed.answers, now });
  switch (result.state) {
    case "ok": {
      // The couple's phones (FEAT-2026-039): after this answer is sent, never waited for.
      alertAfterAnswer(token, now);
      // The answers are saved whatever happens here (AC8); the page is not read again, so it comes along.
      const programme = await rsvpLoadProgramme({ token, people: result.people, now });
      return {
        status: "saved",
        people: result.people,
        changed: result.changedMeanwhile,
        ...(programme === undefined ? {} : { programme }),
      };
    }
    case "neutral":
      return { status: "unavailable" };
    case "closed":
      return closedState(result);
    case "blocked":
      return { status: "error", kind: "blocked", values: parsed.values };
    case "invalid":
      return { status: "error", kind: "invalid", values: parsed.values };
    case "retry":
      return { status: "error", kind: "save", values: parsed.values };
  }
}
