import { z } from "zod";
import { MAX_CENTS } from "@/lib/money";

/** Shape of what the client sends; the database checks stay the real guard. */
const uuid = z.string().uuid();
const people = z.number().int().min(0).max(9999);

export const schemas = {
  setEstimate: z.object({
    source: z.enum(["guest_list", "rsvp_yes", "manual"]),
    manual: z.object({ adults: people, children: people, infants: people }).optional(),
    manualParty: z.object({ adults: people, children: people, infants: people }).optional(),
  }),
  bring: z.object({
    optionId: uuid,
    categoryId: uuid.nullable().optional(),
    description: z.string().trim().min(1).max(200),
    plannedCents: z.number().int().min(0).max(MAX_CENTS),
  }),
  updatePlanned: z.object({
    itemId: uuid,
    version: z.number().int().min(1),
    plannedCents: z.number().int().min(0).max(MAX_CENTS),
  }),
};
