import { z } from "zod";

/** Shape of what the client sends; the database checks stay the real guard. */
const people = z.number().int().min(0).max(9999);

export const schemas = {
  setEstimate: z.object({
    source: z.enum(["guest_list", "rsvp_yes", "manual"]),
    manual: z.object({ adults: people, children: people, infants: people }).optional(),
    manualParty: z.object({ adults: people, children: people, infants: people }).optional(),
  }),
};
