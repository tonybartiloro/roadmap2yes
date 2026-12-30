import { z } from "zod";
import { validateEmail, validatePhone } from "@/domain/guests/validation";
import { normaliseSite } from "@/domain/suppliers";
import { isPlainDate } from "@/lib/dates/plain-date";
import { MAX_CENTS } from "@/lib/money";
import { depositsOverPrice, PAYMENTS_OVER_PRICE, SUPPLIER_LIMITS } from "./model";

/**
 * Shape of what the client sends to the server actions, the "Annulla" data included. The rules the database does not
 * check (deposits and balance within the price, the safe site) are checked again here.
 */
const uuid = z.string().uuid();
const version = z.number().int().min(1);
const cents = z.number().int().min(0).max(MAX_CENTS);
const positive = cents.min(1);
const plainDate = z.string().refine(isPlainDate, "data non valida");

const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((v) => v.trim() !== "")
    .nullable();

const contacts = z.object({
  name: z
    .string()
    .max(SUPPLIER_LIMITS.name)
    .refine((v) => v.trim() !== ""),
  contactName: text(SUPPLIER_LIMITS.contactName),
  phone: text(20).refine((v) => v === null || (v === v.trim() && validatePhone(v) === null)),
  email: text(254).refine((v) => v === null || (v === v.trim() && validateEmail(v) === null)),
  site: text(SUPPLIER_LIMITS.site).refine((v) => v === null || normaliseSite(v) === v),
  notes: text(SUPPLIER_LIMITS.notes),
});

const source = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("location"), locationOptionId: uuid }),
  z.object({ kind: z.literal("cost"), otherCostId: uuid }),
]);

const item = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("new"),
    categoryId: uuid,
    agreedCents: cents.nullable(),
    source: source.nullable(),
    expectedCents: cents.nullable(),
  }),
  z.object({
    mode: z.literal("agree"),
    itemId: uuid,
    itemVersion: version,
    agreedCents: cents,
    fromSupplierId: uuid.optional(),
  }),
  z.object({
    mode: z.literal("link"),
    itemId: uuid,
    itemVersion: version,
    fromSupplierId: uuid.optional(),
  }),
]);

const deposit = z
  .object({
    amountCents: positive,
    dueDate: plainDate.nullable(),
    paid: z.boolean(),
    paidOn: plainDate.nullable(),
  })
  .refine((d) => (d.paid ? d.paidOn !== null && d.dueDate === null : d.paidOn === null));
const balance = z.object({ amountCents: positive, dueDate: plainDate.nullable() });

const saveSupplier = z
  .object({
    supplier: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("new"), requestKey: uuid, contacts }),
      z.object({ kind: z.literal("existing"), id: uuid, version }),
    ]),
    item: item.nullable(),
    deposits: z.array(deposit).max(SUPPLIER_LIMITS.deposits),
    balance: balance.nullable(),
  })
  .superRefine((input, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    const { item: wanted } = input;
    const price = wanted && wanted.mode !== "link" ? wanted.agreedCents : null;
    // Without a price only a source with a complete estimate keeps an item (P3).
    if (
      wanted?.mode === "new" &&
      price === null &&
      (!wanted.source || wanted.expectedCents === null)
    ) {
      fail("voce senza prezzo");
    }
    const deposited = input.deposits.reduce((sum, d) => sum + d.amountCents, 0);
    const rest = input.balance?.amountCents ?? 0;
    if (price === null) {
      if (deposited + rest > 0) fail("pagamenti senza prezzo");
    } else if (deposited > price) fail(depositsOverPrice(input.deposits.length));
    else if (deposited + rest > price) fail(PAYMENTS_OVER_PRICE);
  });

export const schemas = {
  saveSupplier,
  updateSupplier: z.object({ supplierId: uuid, version, contacts }),
  deleteSupplier: z.object({ supplierId: uuid, version }),
  restoreSupplier: z.object({ requestKey: uuid, contacts, itemIds: z.array(uuid).max(1000) }),
};
