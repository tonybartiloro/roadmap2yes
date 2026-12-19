import type { GiftReservation } from "@/domain/gifts";

/** Who a choice belongs to; without `guests/read` the name is hidden (P3). */
export const recipientOf = (r: GiftReservation): string => r.label?.trim() || "un invitato";
