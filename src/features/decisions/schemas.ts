import { z } from "zod";
import {
  MAX_AMOUNT_CENTS,
  normalizeCostName,
  validateCostItems,
  type CostItem,
} from "@/domain/location-costs";
import { isPlainDate } from "@/lib/dates/plain-date";
import { NOTE_MAX, REASON_MAX } from "./model";

/**
 * Shape of what the client sends to the server actions. The database checks stay the real
 * guard (RLS, constraints, RPC rules); this only rejects garbage early with a clean error.
 */
const uuid = z.string().uuid();
const version = z.number().int().min(1);
const plainDate = z.string().refine(isPlainDate, "data non valida");

const cents = z.number().int().min(0).max(MAX_AMOUNT_CENTS);

/**
 * The same rules as the DB check `cost_items_ok` (one table of cases, QA-10): the domain validator
 * decides. Names are trimmed first (the stored form is already trimmed); the output is the parsed
 * list in the key order of `CostItem`.
 */
const costItemsSchema = z.unknown().transform((value, ctx): CostItem[] => {
  const prepared = Array.isArray(value)
    ? value.map((raw) =>
        raw && typeof raw === "object" && typeof (raw as { name?: unknown }).name === "string"
          ? { ...raw, name: normalizeCostName((raw as { name: string }).name) }
          : raw,
      )
    : value;
  const result = validateCostItems(prepared);
  if (!result.ok) {
    ctx.addIssue({ code: "custom", message: `costi non validi: ${result.issue}` });
    return z.NEVER;
  }
  return result.items;
});

export const optionInputSchema = z.object({
  title: z.string().trim().max(120),
  comune: z.string().trim().max(80).nullable(),
  link: z
    .string()
    .max(600)
    .regex(/^https?:\/\/[^\s]+$/i)
    .nullable(),
  notes: z.string().trim().max(2000).nullable(),
  pros: z.array(z.string().trim().min(1).max(500)).max(20),
  cons: z.array(z.string().trim().min(1).max(500)).max(20),
  pricePerPerson: z.object({
    adultCents: cents.nullable(),
    childCents: cents.nullable(),
    infantCents: cents.nullable(),
  }),
  // Optional: an old client sends none and the party price columns stay as they are (BR8).
  partyPricePerPerson: z
    .object({
      adultCents: cents.nullable(),
      childCents: cents.nullable(),
      infantCents: cents.nullable(),
    })
    .optional(),
  // Optional: an old client sends none and the column stays as it is (AC15).
  operatorPriceCents: cents.nullable().optional(),
  costItems: costItemsSchema,
});

export const scenarioInputSchema = z.object({
  kind: z.enum(["fixed", "period"]),
  dateFrom: plainDate,
  dateTo: plainDate.nullable(),
  locationOptionId: uuid.nullable(),
});

export const schemas = {
  choose: z.object({
    decisionId: uuid,
    optionId: uuid,
    expectedVersion: version,
    exactDate: plainDate.nullable().optional(),
  }),
  reopen: z.object({
    decisionId: uuid,
    reason: z.string().max(REASON_MAX),
    expectedVersion: version,
  }),
  note: z.object({ decisionId: uuid, note: z.string().max(NOTE_MAX) }),
  reference: z.object({ optionId: uuid.nullable() }),
  addOption: z.object({
    decisionId: uuid,
    option: optionInputSchema,
    scenario: scenarioInputSchema.nullable().optional(),
  }),
  updateOption: z.object({
    optionId: uuid,
    version,
    option: optionInputSchema,
    // BR2 handshake: true when the sheet has seen a `per_unit` cost (start list or conflict row).
    unitCostsSeen: z.boolean().default(false),
    // R-17: true when the sheet has seen a cost that counts the party-only people (writer level 3).
    partyCostsSeen: z.boolean().default(false),
  }),
  updateScenario: z.object({
    scenarioId: uuid,
    version,
    scenario: scenarioInputSchema,
    locationOnly: z.boolean().optional(),
  }),
  versioned: z.object({ optionId: uuid, version }),
  reaction: z.object({ optionId: uuid, reaction: z.enum(["prefer", "doubt"]).nullable() }),
};
