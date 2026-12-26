import "server-only";
import { photoGuestTake, photoTrafficTake } from "./public-rpc";

/**
 * Our own count of what passes through our functions (plan P3): the relay 5 GB, everything 8 GB, in 30 rolling
 * days. The bytes are taken BEFORE they are sent; false = over budget, do not send.
 */
export function takeTraffic(
  purpose: "relay" | "preview" | "original",
  bytes: number,
  now: Date,
): Promise<boolean> {
  return photoTrafficTake(purpose, bytes, now);
}

/**
 * The same for what a guest causes, also counted on the file and the phone (`photo_guest_take`): `file` = this
 * file had its share, `phone` = this phone had its share, `budget` = the month's. null = no answer.
 */
export function takeGuestTraffic(
  id: string,
  what: "relay" | "s" | "m" | "view",
  bytes: number,
  now: Date,
) {
  return photoGuestTake(id, what, bytes, now);
}
