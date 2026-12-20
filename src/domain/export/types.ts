import type { PlainDate } from "@/lib/dates/plain-date";
import type { GuestCategory, GuestSide } from "@/domain/guests/types";
import type { BudgetCategory, BudgetItem, BudgetVersion, Payment } from "@/domain/budget/types";

type Row = Readonly<Record<string, unknown>>;

export interface ExportTask {
  readonly id: string;
  readonly title: string;
  readonly notes?: string | null;
  readonly category?: string | null;
  readonly dueDate: PlainDate | null;
  readonly status: "todo" | "done";
  /** Display name of the assignee, or "Entrambi". */
  readonly assigneeLabel?: string | null;
  readonly source?: "template" | "user";
  readonly deleted?: boolean;
}

export interface ExportDateScenario {
  readonly id: string;
  readonly optionId: string;
  readonly kind: "fixed" | "period";
  readonly dateFrom: PlainDate;
  readonly dateTo: PlainDate | null;
  /** The location option this date is linked to (Q7, AC60). */
  readonly locationOptionId: string | null;
}

/** Price per person of a location, in cents; `null` = not set. */
export interface ExportPricePerPerson {
  readonly adultCents: number | null;
  readonly childCents: number | null;
  readonly infantCents: number | null;
}

export interface ExportOption {
  readonly id: string;
  readonly title: string;
  readonly deleted?: boolean;
  readonly status?: string;
  /** Locations only; all-null on the old schema (build.ts fills the key). */
  readonly pricePerPerson?: ExportPricePerPerson;
  /** Cost items as stored (never computed totals); `[]` on the old schema. build.ts adds `quantity` (integer or null) to each. A per_person item may also carry `alsoParty: true` (the cost counts for party-only guests too); the key is copied as stored, so it is absent when off. CSVs never carry it. */
  readonly costItems?: readonly unknown[];
  /** Price per person for guests who come to the party only; all-null below the party migration. */
  readonly partyPricePerPerson?: ExportPricePerPerson;
  /** Price of one operator of the location, in cents; `null` = not set (0 is a real price). Locations only. */
  readonly operatorPriceCents?: number | null;
}

/** An operator of a vendor cost (deleted ones included). Never carries `seq`. */
export interface ExportOperator {
  readonly id: string;
  readonly role: string;
  readonly otherCostId: string;
  readonly deletedAt: string | null;
}

/** The saved people estimate of the wedding (source and manual counts), never a computed total. */
export interface ExportLocationEstimate {
  readonly source: string;
  readonly manualAdults: number | null;
  readonly manualChildren: number | null;
  readonly manualInfants: number | null;
  /** Manual party headcount (guests at the party only); `null` = not set or below the migration. */
  readonly manualPartyAdults?: number | null;
  readonly manualPartyChildren?: number | null;
  readonly manualPartyInfants?: number | null;
}

/** A budget item, with the location it was created from when there is one. */
export type ExportBudgetItem = BudgetItem & {
  readonly locationOptionId?: string | null;
  readonly otherCostId?: string | null;
};

/** A guest as the export carries it (deleted ones included, marked). Side is the stored letter. */
export interface ExportGuest {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string | null;
  readonly category: GuestCategory;
  readonly side: GuestSide | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly notes: string | null;
  readonly groupId: string | null;
  readonly tableId: string | null;
  /** Seat number at the table, or `null` (AC14); `null` on the old schema. */
  readonly seat: number | null;
  /** "Testimone" mark; `false` on the old schema. */
  readonly witness: boolean;
  /** `A` or `B` for a spouse, `null` for everyone else (and on the old schema). */
  readonly spouse: "A" | "B" | null;
  /** "Solo al party" (never seated); `false` for spouses and on the old schema (FEAT-2026-012). */
  readonly partyOnly: boolean;
  readonly deleted: boolean;
  readonly deletedAt: string | null;
}

export interface ExportGuestGroup {
  readonly id: string;
  readonly name: string;
  readonly deleted: boolean;
  readonly deletedAt: string | null;
}

export interface ExportGuestTable {
  readonly id: string;
  readonly name: string;
  readonly capacity: number | null;
  /** `round`, `rect` or `rect_v` (AC14); `round` on the old schema. */
  readonly shape: "round" | "rect" | "rect_v";
  /** Position on the room grid, `null` = not placed. */
  readonly posX: number | null;
  readonly posY: number | null;
  /** True only for the spouses' table. */
  readonly spouses: boolean;
  /** "Fai sedere i testimoni qui". */
  readonly seatWitnesses: boolean;
  readonly deleted: boolean;
  readonly deletedAt: string | null;
}

/** The answer of one guest (RSVP). Never carries a token or a hash. */
export interface ExportRsvpResponse {
  readonly guestId: string;
  readonly status: string;
  readonly diet: readonly string[];
  readonly dietNote: string | null;
  readonly source: string;
  readonly answeredAt: string;
}

/** A personal link of a group or a guest: state only (the token is never stored nor exported). */
export interface ExportRsvpLink {
  readonly id: string;
  readonly groupId: string | null;
  readonly guestId: string | null;
  readonly createdAt: string;
  readonly revokedAt: string | null;
  readonly sharedAt: string | null;
}

/** A gift list entry as the export carries it (deleted ones included, marked). */
export interface ExportGiftItem {
  readonly id: string;
  readonly kind: "item" | "fund";
  readonly name: string;
  readonly url: string | null;
  readonly amountCents: number | null;
  readonly notes: string | null;
  readonly promised: boolean;
  readonly promisedBy: string | null;
  readonly deleted: boolean;
  readonly deletedAt: string | null;
}

/** A guest's choice on the gift list: a Regalo ("reservation") or a Quota ("participation"). */
export interface ExportGiftReservation {
  readonly id: string;
  readonly itemId: string;
  readonly type: "reservation" | "participation";
  /** The recipient, as in Invitati: a group XOR a person. */
  readonly groupId: string | null;
  readonly guestId: string | null;
  readonly createdAt: string;
}

/** The switch "Mostra la lista agli invitati". */
export interface ExportGiftSettings {
  readonly visibleToGuests: boolean;
}

/** An estimated vendor cost as the export carries it (deleted ones included, marked). No totals. */
export interface ExportOtherCost {
  readonly id: string;
  readonly name: string;
  readonly categoryId: string;
  readonly kind: "per_person" | "one_off" | "per_unit";
  readonly amountCents: number;
  readonly childAmountCents: number | null;
  readonly quantity: number | null;
  /** Counted in the total (true) or "Solo se lo vuoi" (false). */
  readonly included: boolean;
  readonly deleted: boolean;
  readonly deletedAt: string | null;
}

/** A received gift as the export carries it (deleted ones included, marked). */
export interface ExportGiftReceived {
  readonly id: string;
  readonly itemId: string | null;
  readonly giver: string;
  readonly what: string | null;
  readonly amountCents: number | null;
  readonly receivedOn: string;
  readonly thankedOn: string | null;
  readonly notes: string | null;
  readonly deleted: boolean;
  readonly deletedAt: string | null;
}

/**
 * Everything the export needs, already read through RLS by the client (plan §10). Rows that are
 * exported as they are (`Row`) are sanitised: secrets and birth dates never get out.
 */
export interface ExportInput {
  readonly wedding: Row;
  readonly partners: readonly Row[];
  readonly decisions: readonly Row[];
  readonly decisionOptions: readonly ExportOption[];
  readonly decisionEvents: readonly Row[];
  readonly dateScenarios: readonly ExportDateScenario[];
  readonly tasks: readonly ExportTask[];
  readonly budgetVersions: readonly BudgetVersion[];
  readonly budgetCategories: readonly BudgetCategory[];
  readonly budgetItems: readonly ExportBudgetItem[];
  readonly payments: readonly Payment[];
  /** Empty when the guests tables do not exist yet (code deployed before the migration). */
  readonly guests: readonly ExportGuest[];
  readonly guestGroups: readonly ExportGuestGroup[];
  readonly guestTables: readonly ExportGuestTable[];
  /** Empty or absent when the RSVP tables do not exist yet. */
  readonly rsvpResponses?: readonly ExportRsvpResponse[];
  readonly rsvpLinks?: readonly ExportRsvpLink[];
  /** The deadline of the answers (AC15); absent when the table does not exist yet. */
  readonly rsvpSettings?: ExportRsvpSettings;
  /** Empty or absent when the gifts tables do not exist yet (or `gifts/read` is denied). */
  readonly giftItems?: readonly ExportGiftItem[];
  readonly giftsReceived?: readonly ExportGiftReceived[];
  /** Empty or absent below the gift-reservations migration. */
  readonly giftReservations?: readonly ExportGiftReservation[];
  /** Absent below the migration: exported as `false`. */
  readonly giftSettings?: ExportGiftSettings;
  /** Empty or absent when the `other_costs` table does not exist yet. */
  readonly otherCosts?: readonly ExportOtherCost[];
  /** Empty or absent when the `other_cost_operators` table does not exist yet. */
  readonly operators?: readonly ExportOperator[];
  /** `null`/absent when no estimate was saved or the table does not exist yet. */
  readonly locationEstimate?: ExportLocationEstimate | null;
}

/** Not personal data: the last day guests can answer, `null` = none. */
export interface ExportRsvpSettings {
  readonly responsesUntil: PlainDate | null;
}
