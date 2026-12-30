import type { ItemStatus } from "@/domain/budget";
import type { VersionedResult } from "@/features/budget/types";
import type { PlainDate } from "@/lib/dates/plain-date";
import type { Cents } from "@/lib/money";

/**
 * Shared shapes of Fornitori (FEAT-2026-034): what the pages read and the contract of the writes. Plain JSON only.
 * Writes are server actions of `./actions`, except `updateItemSupplierAction` of `@/features/budget/actions`.
 */

// ---------------------------------------------------------------------------------------------
// Reads (./reads)
// ---------------------------------------------------------------------------------------------

/** `off`: the schema has no suppliers yet, everything about them is hidden. `error`: no figures, no names. */
export type SupplierRead<T> =
  | { readonly status: "ready"; readonly data: T }
  | { readonly status: "off" }
  | { readonly status: "error" };

/** Supplier id -> name, the shape of `BudgetInput.supplierNames`. */
export type SupplierNames = Readonly<Record<string, string>>;

/** Optional texts are `null`, never blank. */
export interface SupplierContacts {
  readonly name: string;
  readonly contactName: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly site: string | null;
  readonly notes: string | null;
}

export interface SupplierView extends SupplierContacts {
  readonly id: string;
  readonly version: number;
  readonly createdAt: string;
}

/** A live Soldi item that has a supplier. */
export interface SupplierLink {
  readonly itemId: string;
  readonly supplierId: string;
  readonly locationOptionId: string | null;
  readonly otherCostId: string | null;
}

export interface SupplierLinks {
  /** `budget/write`: without it, nothing offers to add or assign a supplier. */
  readonly canWrite: boolean;
  readonly links: readonly SupplierLink[];
}

// ---------------------------------------------------------------------------------------------
// The sheet (SupplierSheet)
// ---------------------------------------------------------------------------------------------

/** What the sheet is opened from. The sheet finds names, amounts and states in the page's data. */
export type SupplierStart =
  | { readonly kind: "blank"; readonly categoryId: string | null }
  | { readonly kind: "location"; readonly locationOptionId: string }
  | { readonly kind: "cost"; readonly otherCostId: string }
  /** From "Voci senza fornitore". */
  | { readonly kind: "item"; readonly itemId: string }
  /** "Aggiungi il prezzo": `itemId` is the supplier's "Previsto" item, `null` when it has none. */
  | { readonly kind: "price"; readonly supplierId: string; readonly itemId: string | null };

export type SupplierSource =
  | { readonly kind: "location"; readonly locationOptionId: string }
  | { readonly kind: "cost"; readonly otherCostId: string };

/** One deposit as typed. `key` only tells the rows apart on screen. */
export interface DepositValues {
  readonly key: number;
  amount: string;
  due: string;
  paid: boolean;
  paidOn: string;
}

/** The fields as typed; also the keys of the errors shown beside them. */
export interface SupplierFormValues {
  name: string;
  price: string;
  categoryId: string;
  /** Never empty while the fields are shown. */
  deposits: readonly DepositValues[];
  balanceAmount: string;
  balanceDue: string;
  phone: string;
  email: string;
  contactName: string;
  site: string;
  notes: string;
  /** "La concordiamo di nuovo", for a cancelled item. */
  agreeAgain: boolean;
}

export type DepositErrors = Partial<Record<"amount" | "due" | "paidOn", string>>;

export type SupplierFormErrors = Partial<
  Record<Exclude<keyof SupplierFormValues, "deposits">, string>
> & {
  /** By position, as `SupplierFormValues.deposits`. */
  deposits?: readonly DepositErrors[];
};

export interface SupplierFormContext {
  /** Made once when the sheet opens and kept until it closes. */
  readonly requestKey: string;
  /** Set for "Aggiungi il prezzo": the contacts are not asked. */
  readonly existing: { readonly id: string; readonly version: number } | null;
  /** The Soldi item already there; `null` = a new one. */
  readonly item: {
    readonly id: string;
    readonly version: number;
    readonly status: ItemStatus;
    readonly hasPayments: boolean;
  } | null;
  readonly source: SupplierSource | null;
  /** What the source goes to Soldi with when there is no price yet; `null` = nothing, or no source. */
  readonly plannedCents: Cents | null;
  readonly today: PlainDate;
}

/** `parseSupplierForm` of `./model`. */
export type ParseSupplierForm = (
  values: SupplierFormValues,
  context: SupplierFormContext,
) =>
  | { readonly ok: true; readonly input: SaveSupplierInput }
  | { readonly ok: false; readonly errors: SupplierFormErrors };

// ---------------------------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------------------------

/**
 * Description and previsto of a new item are decided by the server (source or category name; without
 * a price the source's total, with one its estimate when complete, else the price). `expectedCents`
 * is the total the sheet showed: without a price, a different one now gives `amount_changed`.
 */
export type SupplierItemInput =
  | {
      readonly mode: "new";
      readonly categoryId: string;
      readonly agreedCents: Cents | null;
      readonly source: SupplierSource | null;
      readonly expectedCents: Cents | null;
    }
  | {
      readonly mode: "agree";
      readonly itemId: string;
      readonly itemVersion: number;
      readonly agreedCents: Cents;
      /** The supplier this save takes the item from: without it, another one's item is `item_changed`. */
      readonly fromSupplierId?: string;
    }
  | {
      readonly mode: "link";
      readonly itemId: string;
      readonly itemVersion: number;
      /** As for `agree`. */
      readonly fromSupplierId?: string;
    };

export interface DepositInput {
  readonly amountCents: Cents;
  readonly dueDate: PlainDate | null;
  readonly paid: boolean;
  /** Only with `paid`; then `dueDate` is `null`. */
  readonly paidOn: PlainDate | null;
}

export interface BalanceInput {
  readonly amountCents: Cents;
  readonly dueDate: PlainDate | null;
}

export interface SaveSupplierInput {
  readonly supplier:
    | { readonly kind: "new"; readonly requestKey: string; readonly contacts: SupplierContacts }
    | { readonly kind: "existing"; readonly id: string; readonly version: number };
  /** `null` = contacts only. */
  readonly item: SupplierItemInput | null;
  /** Empty, and no balance, unless the item is `new` with a price, or `agree`. */
  readonly deposits: readonly DepositInput[];
  readonly balance: BalanceInput | null;
}

export interface UpdateSupplierInput {
  readonly supplierId: string;
  readonly version: number;
  readonly contacts: SupplierContacts;
}

export interface DeleteSupplierInput {
  readonly supplierId: string;
  readonly version: number;
}

/** What "Annulla" needs, kept by the page. */
export interface DeletedSupplier {
  readonly requestKey: string;
  readonly contacts: SupplierContacts;
  readonly itemIds: readonly string[];
}

export interface AssignSupplierInput {
  readonly itemId: string;
  readonly version: number;
  /** `null` = "Nessun fornitore". */
  readonly supplierId: string | null;
}

export type SupplierErrorCode =
  | "supplier_gone"
  | "supplier_changed"
  | "too_many_suppliers"
  | "item_changed"
  | "item_has_payments"
  | "invalid_item"
  | "invalid_payments"
  /** The source already has a Soldi item: "È già in Soldi", reload it and keep what was typed. */
  | "already_linked"
  | "amount_changed"
  | "cost_not_countable"
  | "location_not_chosen"
  | "category_deleted"
  | "invalid"
  | "forbidden"
  | "session"
  | "unreachable"
  | "unknown";

export type SupplierResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly code: SupplierErrorCode; readonly message: string };

/** `repeated`: the same sheet was already saved, "Era già salvato: controllate le cifre." (`itemId` is then `null`). */
export type SaveSupplierAction = (input: SaveSupplierInput) => Promise<
  SupplierResult<{
    readonly supplierId: string;
    readonly itemId: string | null;
    readonly repeated: boolean;
  }>
>;
/** A newer version gives `conflict` (the usual dialog); `current` has the keys of `SupplierContacts`. */
export type UpdateSupplierAction = (input: UpdateSupplierInput) => Promise<VersionedResult>;
export type DeleteSupplierAction = (
  input: DeleteSupplierInput,
) => Promise<SupplierResult<DeletedSupplier>>;
/** `relinked`: how many of `itemIds` are the supplier's again; the others have another one by now. */
export type RestoreSupplierAction = (
  input: DeletedSupplier,
) => Promise<SupplierResult<{ readonly supplierId: string; readonly relinked: number }>>;
/** `updateItemSupplierAction`: `current.supplierId` of a conflict is shown with the supplier's name, never the id. */
export type UpdateItemSupplierAction = (input: AssignSupplierInput) => Promise<VersionedResult>;
