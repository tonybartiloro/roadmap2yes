import type { CostItem, PartyPrices, PerPersonPrices } from "@/domain/location-costs";
import type {
  BudgetLink,
  EstimateContext,
  LiveCategory,
  OperatorsSummaryData,
} from "@/features/location-costs/types";
import type { PlainDate } from "@/lib/dates/plain-date";
import type { SupplierLinks } from "@/features/suppliers/types";

/**
 * View models of the Scelte screens (T12). Everything here is plain JSON (no `Date`, no class),
 * so the server components can hand it to the client components as props.
 */

export type DecisionStatus = "open" | "taken";
export type OptionStatus = "candidate" | "chosen" | "discarded";
export type ReactionKind = "prefer" | "doubt";

/** "Aperta" / "Presa" / "Da rivedere" (open again after having been taken). */
export type DecisionState = "open" | "taken" | "review";

export interface ScenarioView {
  id: string;
  kind: "fixed" | "period";
  dateFrom: PlainDate;
  dateTo: PlainDate | null;
  locationOptionId: string | null;
  locationName: string | null;
  version: number;
}

export interface ReactionView {
  userId: string;
  name: string;
  reaction: ReactionKind;
  mine: boolean;
}

export interface OptionView {
  id: string;
  title: string;
  comune: string | null;
  link: string | null;
  notes: string | null;
  pros: string[];
  cons: string[];
  /** The three per-person prices (location only; all `null` elsewhere). */
  pricePerPerson: PerPersonPrices;
  /**
   * The party price per person (people invited only to the party); all `null` below `partyReady`.
   * Absent = all `null`.
   */
  partyPricePerPerson?: PartyPrices;
  /** The per-operator price (cents); `null`/absent = not filled in (or below `operatorsReady`). */
  operatorPriceCents?: number | null;
  /**
   * The other costs. On the old schema (`writesReady = false`) a stored `cost_cents` shows up here
   * as one virtual one-off "Costo indicativo" with the same total (BR7), read-only.
   */
  costItems: CostItem[];
  status: OptionStatus;
  version: number;
  /** Only for `date` decisions. */
  scenario: ScenarioView | null;
  reactions: ReactionView[];
}

export type DecisionEventKind =
  | "option_added"
  | "option_updated"
  | "option_removed"
  | "chosen"
  | "reopened"
  | "note"
  | "reference_set"
  | "reference_auto";

export interface EventView {
  id: number;
  kind: DecisionEventKind;
  at: string;
  /** Already resolved with `displayName`; "Il sistema" for automatic events. */
  actorName: string;
  optionId: string | null;
  optionTitle: string | null;
  reason: string | null;
  payload: Record<string, unknown>;
}

export interface ReferenceView {
  optionId: string;
  date: PlainDate;
  isPeriod: boolean;
  status: "provisional" | "definitive";
  source: "chosen" | "manual" | "automatic";
  /** Who set it by hand (only for a manual reference set through "Imposta come riferimento"). */
  setByName: string | null;
}

export interface LocationChoice {
  id: string;
  title: string;
}

/** What the location page needs besides the options (T7): plain JSON, totals are computed where shown. */
export interface LocationCostsView {
  /** People setting, counts, band and `writesReady` (false = old schema: costs read-only). */
  context: EstimateContext;
  /** Live Budget items that come from a location of this wedding. */
  links: BudgetLink[];
  /** Live categories in order, for "Porta nel Budget". */
  categories: LiveCategory[];
  /** Who set the number of people last ("Cambiato da {nome}", D3); `null` = nobody or unknown. */
  estimateWriterName?: string | null;
  /** The counted operators for "· 5 operatori"; absent = none (below `operatorsReady` or 0). Only with N > 0. */
  operators?: OperatorsSummaryData;
  /** For the link to Fornitori; `null` = not there or not readable, nothing is shown. */
  suppliers?: SupplierLinks | null;
}

export interface DecisionDetailView {
  id: string;
  weddingId: string;
  key: string;
  type: string;
  question: string;
  status: DecisionStatus;
  state: DecisionState;
  version: number;
  chosenOptionId: string | null;
  chosenAt: string | null;
  chosenByName: string | null;
  /** Not deleted, candidates first. */
  options: OptionView[];
  events: EventView[];
  /** Date decision only. */
  reference: ReferenceView | null;
  manualReferenceId: string | null;
  /** Scenario option id to "{N} scadenze cambiano" if it became the reference. */
  changedCounts: Record<string, number>;
  /** Candidate locations a date can be linked to (AC60). */
  locationChoices: LocationChoice[];
  /** Only for the `location` decision; `null` for every other. */
  locationCosts: LocationCostsView | null;
  partnerName: string;
  meName: string;
}

export interface DecisionListItem {
  id: string;
  key: string;
  type: string;
  question: string;
  state: DecisionState;
  optionCount: number;
  /** Title of the chosen option, or the chosen date. */
  chosenText: string | null;
  /** Town of the chosen option. */
  comune?: string;
  /** The chosen date, else (date decision still open) the reference one. */
  date?: { kind: "fixed" | "period"; dateFrom: PlainDate; dateTo: PlainDate | null };
  /** Who chose, and when: only for a taken decision. */
  chosenByName?: string;
  chosenAt?: string;
}

export type ActionFailure = { ok: false; code: string; message: string };
export type ActionResult<T = undefined> = { ok: true; data: T } | ActionFailure;

/** A write of a versioned row that met a newer version (AC40). */
export interface ConflictInfo {
  /** Current row of the other partner, as stored. */
  current: Record<string, unknown> | null;
  changedByName: string | null;
  changedAt: string | null;
}
export type VersionedResult =
  | { ok: true; data: { version: number } }
  | ActionFailure
  | { ok: false; code: "conflict"; message: string; conflict: ConflictInfo };

/** Values of the add/edit option form, already parsed. */
export interface OptionInput {
  title: string;
  comune: string | null;
  link: string | null;
  notes: string | null;
  pros: string[];
  cons: string[];
  /**
   * Prices and costs of a location. Key order matters for the conflict dialog (it compares with
   * `JSON.stringify`): build them as `PerPersonPrices` / `CostItem` declare their keys.
   */
  pricePerPerson: PerPersonPrices;
  /** Omitted = the party price columns are left alone (dates, other callers); sent only with `partyReady`. */
  partyPricePerPerson?: PartyPrices;
  /** Omitted = the column is left alone (old client, dates); sent only with `operatorsReady`. `null` clears it. */
  operatorPriceCents?: number | null;
  costItems: CostItem[];
}

export interface ScenarioInput {
  kind: "fixed" | "period";
  dateFrom: PlainDate;
  dateTo: PlainDate | null;
  locationOptionId: string | null;
}
