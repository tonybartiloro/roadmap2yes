import { z } from "zod";
import { MAX_COST_NAME_LENGTH, MAX_QUANTITY, normalizeCostName } from "@/domain/location-costs";
import {
  MAX_OPERATORS,
  ROLE_EMPTY_TEXT,
  ROLE_MAX_LENGTH,
  ROLE_TOO_LONG_TEXT,
} from "@/domain/other-costs";
import { MAX_CENTS } from "@/lib/money";

/** Shape of what the client sends (texts as in `location-costs/cost-form.ts`); the database checks stay the real guard. */
const uuid = z.string().uuid();
const cents = z.number().int().min(0).max(MAX_CENTS);

const name = z
  .string()
  .transform(normalizeCostName)
  .pipe(
    z
      .string()
      .min(1, "Scrivi il nome del costo")
      .refine((n) => [...n].length <= MAX_COST_NAME_LENGTH, {
        message: `Il nome è troppo lungo (massimo ${MAX_COST_NAME_LENGTH} caratteri).`,
      })
      .refine((n) => !n.includes("\u0000"), { message: "Il nome contiene caratteri non validi." }),
  );

const cost = z
  .object({
    name,
    categoryId: uuid,
    kind: z.enum(["per_person", "one_off", "per_unit"]),
    amountCents: cents,
    childAmountCents: cents.nullable(),
    quantity: z.number().int().min(0).max(MAX_QUANTITY).nullable(),
    included: z.boolean(),
  })
  .superRefine((c, ctx) => {
    if (c.kind !== "per_person" && c.childAmountCents !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["childAmountCents"],
        message: "Solo per «A persona».",
      });
    }
    if ((c.kind === "per_unit") !== (c.quantity !== null)) {
      ctx.addIssue({ code: "custom", path: ["quantity"], message: "Scrivi la quantità." });
    }
  });

/** A role: trimmed, 1..60 characters (the domain rule, mirror of the DB check); texts are the sheet's. */
const role = z
  .string()
  .transform((r) => r.trim())
  .pipe(
    z
      .string()
      .min(1, ROLE_EMPTY_TEXT)
      .max(ROLE_MAX_LENGTH, ROLE_TOO_LONG_TEXT)
      .refine((r) => !r.includes("\u0000"), { message: "Il ruolo contiene caratteri non validi." }),
  );

const idVersion = { id: uuid, version: z.number().int().min(1) };

export const schemas = {
  /** No `roles` (or none) = today's single insert; with roles, cost and operators are created together. */
  create: cost.and(z.object({ roles: z.array(role).max(MAX_OPERATORS).optional() })),
  addOperator: z.object({ costId: uuid, role }),
  updateOperator: z.object({ ...idVersion, role }),
  removeOperator: z.object(idVersion),
  restoreOperator: z.object(idVersion),
  update: cost.and(z.object(idVersion)),
  remove: z.object(idVersion),
  restore: z.object(idVersion),
  /** `expectedCents` is only checked against the server's amount, never written (BR4); no description. */
  bring: z.object({ costId: uuid, categoryId: uuid, expectedCents: cents }),
  updatePlanned: z.object({ itemId: uuid, version: z.number().int().min(1), plannedCents: cents }),
  categoryItems: z.object({ categoryId: uuid }),
};
