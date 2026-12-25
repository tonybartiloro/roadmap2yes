import { validateEmail, validatePhone } from "@/domain/guests/validation";
import { normaliseSite } from "@/domain/suppliers";
import { isPlainDate, type PlainDate } from "@/lib/dates/plain-date";
import { MONEY_ERROR_MESSAGE, parseEuroToCents, type Cents } from "@/lib/money";
import type {
  BalanceInput,
  DepositInput,
  ParseSupplierForm,
  SupplierContacts,
  SupplierErrorCode,
  SupplierFormContext,
  SupplierFormErrors,
  SupplierFormValues,
  SupplierItemInput,
} from "./types";

/** Form parsing and words of the suppliers. Pure: the sheets and the server share it. */

/** Limits that mirror the table checks. */
export const SUPPLIER_LIMITS = { name: 120, contactName: 80, site: 2000, notes: 1000 } as const;

export const PRICE_FOR_DEPOSIT = "Scrivete il prezzo concordato per salvare l'acconto.";
export const PRICE_REQUIRED = "Scrivete il prezzo concordato.";
export const DEPOSIT_OVER_PRICE = "L'acconto supera il prezzo concordato.";
export const PAYMENTS_OVER_PRICE = "Acconto e saldo superano il prezzo concordato.";
export const SITE_ERROR = "Controllate il sito: serve un indirizzo web, come https://esempio.it";

export const SUPPLIER_GENERIC_ERROR = "Non sono riuscito a salvare. Riprova tra un attimo.";

export const SUPPLIER_MESSAGES: Readonly<Record<SupplierErrorCode, string>> = {
  supplier_gone: "Questo fornitore non c'è più.",
  supplier_changed: "Questo fornitore è stato modificato nel frattempo: controllate e riprovate.",
  too_many_suppliers: "Hai raggiunto i 100 fornitori.",
  item_changed: "Questa voce è cambiata in Soldi: controllate e riprovate.",
  item_has_payments: "Questa voce ha già dei pagamenti: contano quelli.",
  invalid_item: SUPPLIER_GENERIC_ERROR,
  invalid_payments: SUPPLIER_GENERIC_ERROR,
  already_linked: "È già in Soldi.",
  amount_changed: "La stima è cambiata: controllate e salvate di nuovo.",
  cost_not_countable: "Questo costo non è più contato nella stima.",
  location_not_chosen: "La location scelta è cambiata.",
  category_deleted: "Questa categoria non c'è più: sceglietene un'altra.",
  invalid: SUPPLIER_GENERIC_ERROR,
  forbidden: "Non hai il permesso di farlo.",
  session: "La sessione è scaduta. Entra di nuovo: non hai perso nulla.",
  unreachable: "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.",
  unknown: SUPPLIER_GENERIC_ERROR,
};

type ContactValues = Pick<
  SupplierFormValues,
  "name" | "phone" | "email" | "contactName" | "site" | "notes"
>;

const orNull = (value: string): string | null => value.trim() || null;

/** The contacts as typed (the whole of "Modifica il fornitore"). */
export function parseSupplierContacts(
  values: ContactValues,
):
  | { readonly ok: true; readonly contacts: SupplierContacts }
  | { readonly ok: false; readonly errors: SupplierFormErrors } {
  const errors: SupplierFormErrors = {};
  const name = values.name.trim();
  if (name === "") errors.name = "Scrivete il nome.";
  else if (name.length > SUPPLIER_LIMITS.name) {
    errors.name = `Il nome può avere al massimo ${SUPPLIER_LIMITS.name} caratteri.`;
  }
  const phone = validatePhone(values.phone);
  if (phone) errors.phone = phone;
  const email = validateEmail(values.email);
  if (email) errors.email = email;
  if (values.contactName.trim().length > SUPPLIER_LIMITS.contactName) {
    errors.contactName = `Al massimo ${SUPPLIER_LIMITS.contactName} caratteri.`;
  }
  const site = orNull(values.site) === null ? null : normaliseSite(values.site);
  if (orNull(values.site) !== null && site === null) errors.site = SITE_ERROR;
  if (values.notes.trim().length > SUPPLIER_LIMITS.notes) {
    errors.notes = `Le note possono avere al massimo ${SUPPLIER_LIMITS.notes} caratteri.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    contacts: {
      name,
      contactName: orNull(values.contactName),
      phone: orNull(values.phone),
      email: orNull(values.email),
      site,
      notes: orNull(values.notes),
    },
  };
}

/** What the money block of the sheet writes, from the state of the item already there. */
function moneyMode(context: SupplierFormContext, values: SupplierFormValues, priced: boolean) {
  const { item, existing } = context;
  if (!item) return "new" as const;
  if (item.status === "cancelled")
    return values.agreeAgain ? ("agree" as const) : ("link" as const);
  if (item.status === "agreed") return "link" as const;
  // "Aggiungi il prezzo" asks only the price of an item with payments; from elsewhere its money stays as it is.
  if (item.hasPayments && !existing) return "link" as const;
  return priced || existing ? ("agree" as const) : ("link" as const);
}

export const parseSupplierForm: ParseSupplierForm = (values, context) => {
  const errors: SupplierFormErrors = {};

  let contacts: SupplierContacts | null = null;
  if (!context.existing) {
    const parsed = parseSupplierContacts(values);
    if (parsed.ok) contacts = parsed.contacts;
    else Object.assign(errors, parsed.errors);
  }

  const amount = (field: "price" | "depositAmount" | "balanceAmount"): Cents | null => {
    if (values[field].trim() === "") return null;
    const parsed = parseEuroToCents(values[field]);
    if (parsed.ok) return parsed.cents;
    errors[field] = MONEY_ERROR_MESSAGE;
    return null;
  };
  const date = (field: "depositDue" | "depositPaidOn" | "balanceDue"): PlainDate | null => {
    const value = values[field].trim();
    if (value === "") return null;
    if (isPlainDate(value)) return value;
    errors[field] = "Controllate la data.";
    return null;
  };

  const priced = values.price.trim() !== "";
  const mode = moneyMode(context, values, priced);
  const price = mode === "link" ? null : amount("price");
  let item: SupplierItemInput | null = null;
  let deposit: DepositInput | null = null;
  let balance: BalanceInput | null = null;

  const hasPayments = context.item?.hasPayments === true;
  const depositTyped = !hasPayments && values.depositAmount.trim() !== "";
  const balanceTyped = !hasPayments && values.balanceAmount.trim() !== "";
  // A payment typed without a price is never dropped in silence: the price is asked for.
  const priceMissing = depositTyped ? PRICE_FOR_DEPOSIT : balanceTyped ? PRICE_REQUIRED : null;

  if (mode === "link") {
    const there = context.item!;
    if (there.status === "planned" && !priced && priceMissing) errors.price = priceMissing;
    item = { mode, itemId: there.id, itemVersion: there.version };
  } else {
    if (!priced) {
      if (priceMissing) errors.price = priceMissing;
      else if (mode === "agree" || context.existing) errors.price = PRICE_REQUIRED;
      else if (context.source && context.estimateCents !== null) {
        if (!values.categoryId) errors.categoryId = "Scegliete una categoria.";
        item = {
          mode: "new",
          categoryId: values.categoryId,
          agreedCents: null,
          source: context.source,
          expectedCents: context.estimateCents,
        };
      }
      // Else contacts only: no price, and nothing to keep linked.
    } else {
      if (!context.item && !values.categoryId) errors.categoryId = "Scegliete una categoria.";
      if (price !== null) {
        item = context.item
          ? {
              mode: "agree",
              itemId: context.item.id,
              itemVersion: context.item.version,
              agreedCents: price,
            }
          : {
              mode: "new",
              categoryId: values.categoryId,
              agreedCents: price,
              source: context.source,
              expectedCents: context.estimateCents,
            };
      }
      if (!hasPayments) {
        const paidNow = amount("depositAmount") ?? 0;
        const rest = amount("balanceAmount") ?? 0;
        if (price !== null && paidNow > price) errors.depositAmount = DEPOSIT_OVER_PRICE;
        else if (price !== null && paidNow + rest > price)
          errors.balanceAmount = PAYMENTS_OVER_PRICE;
        if (paidNow > 0) {
          const paid = values.depositPaid;
          deposit = {
            amountCents: paidNow,
            paid,
            paidOn: paid ? (date("depositPaidOn") ?? context.today) : null,
            dueDate: paid ? null : date("depositDue"),
          };
        }
        if (rest > 0) balance = { amountCents: rest, dueDate: date("balanceDue") };
      }
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    input: {
      supplier: context.existing
        ? { kind: "existing", id: context.existing.id, version: context.existing.version }
        : { kind: "new", requestKey: context.requestKey, contacts: contacts! },
      item,
      deposit,
      balance,
    },
  };
};
