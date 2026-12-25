import "server-only";
import { photoTrafficTake } from "./public-rpc";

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
