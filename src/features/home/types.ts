import type { HomePhotos } from "@/features/photos/home/data";
import type { Countdown, NextSteps, OpenDecision } from "@/domain/home";
import type { UpcomingPayment } from "@/domain/budget";
import type { NewsItem } from "@/domain/news";
import type { PlainDate } from "@/lib/dates/plain-date";

/**
 * Serializable shapes of the Home. Every block of the page is a `Section`: if one read fails the
 * others still render and the failed one shows a card with "Riprova" (design §4, AC39).
 */
export type Section<T> = { readonly ok: true; readonly data: T } | { readonly ok: false };

export type Slot = "A" | "B";

export interface Person {
  readonly userId: string | null;
  readonly slot: Slot;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly label: string | null;
}

/** `user_wedding_state` of the viewer, as it is AFTER this visit was registered. */
export interface VisitState {
  /** Start of the previous session: "Novità" are the changes after it. `null` = first visit. */
  readonly previousSeenAt: string | null;
  readonly welcomeDismissedAt: string | null;
}

export interface ReferenceData {
  readonly value: Countdown;
  /** Who set a manual reference ("scelto da Marco"). */
  readonly setBy: string | null;
  /** Candidate location linked to the reference date (AC60). */
  readonly locationName: string | null;
  /** The reference is a period ("Tra maggio e giugno 2028"): the countdown is to its first day. */
  readonly period?: { readonly from: PlainDate; readonly to: PlainDate } | null;
}

export interface StepsData {
  readonly openDecisions: readonly OpenDecision[];
  /** Open tasks of the viewer and the shared ones. */
  readonly mine: NextSteps;
  /** Same, with the partner's tasks too (the "Mostra anche i compiti di {partner}" switch). */
  readonly all: NextSteps;
  /** Partner-only open tasks exist: the switch is worth showing. */
  readonly hasPartnerTasks: boolean;
  /** When the primary step is empty: "Il prossimo passo è «…», tra 6 settimane." */
  readonly quiet: string;
  /** Every live task of the wedding, both partners: the "Attività" ring and "Avete fatto tutto". */
  readonly progress: TaskProgress;
  /** Ids of the live tasks the app has closed by itself (FEAT-2026-036), both partners'. */
  readonly closedByApp: readonly string[];
}

export interface TaskProgress {
  readonly done: number;
  readonly total: number;
  /** Still to do and past their date. */
  readonly overdue: number;
}

/**
 * What the viewer may see and do on the Home (`has_permission`). Only what is shown depends on it
 * (RLS decides the data): a failed check reads as "may read" and "may not write".
 */
export interface HomeAccess {
  readonly readTasks: boolean;
  readonly writeTasks: boolean;
  readonly readBudget: boolean;
  readonly readGuests: boolean;
  readonly readGifts: boolean;
  readonly invite: boolean;
}

export interface PaymentsData {
  readonly upcoming: readonly UpcomingPayment[];
  /** Every dated payment still to make, for after the wedding. */
  readonly open: readonly UpcomingPayment[];
  /** No budget total yet: the empty state offers to set one. */
  readonly budgetDefined: boolean;
  /** Paid and still to pay in Soldi: "Vi restano" counts them when they exceed the estimate. */
  readonly committed: { readonly paid: number; readonly remaining: number };
}

export interface HomeData {
  readonly userId: string;
  readonly mySlot: Slot | null;
  readonly myName: string;
  readonly partnerName: string;
  /** "Jolanda & Tito"; one name if the other is missing, `null` with none. */
  readonly coupleName: string | null;
  /** First and second partner by slot, as the invitation preview names them. */
  readonly inviteNames: { readonly first: string | null; readonly second: string | null };
  /** The partner has an account of their own (no "Invita …" row then). */
  readonly partnerJoined: boolean;
  readonly access: HomeAccess;
  readonly today: PlainDate;
  readonly visit: VisitState;
  readonly reference: Section<ReferenceData>;
  readonly steps: Section<StepsData>;
  readonly payments: Section<PaymentsData>;
  /** `null` = first visit (no "Novità": the welcome card or nothing). */
  readonly news: Section<readonly NewsItem[] | null>;
  /** The guests' photos; `null` or absent = nothing to say. */
  readonly photos?: HomePhotos | null;
}

export type ActionResult = { ok: true } | { ok: false; code: string; message: string };
