import { Camera, Flower2, MapPin, Music, Utensils, Wallet } from "lucide-react";

const USUAL = [
  [/location/i, MapPin],
  [/foto|video/i, Camera],
  [/catering|banchetto|torta/i, Utensils],
  [/fior|allestiment/i, Flower2],
  [/music/i, Music],
] as const;

/** A picture for the usual categories; the others get the wallet. */
export function categoryIcon(name: string) {
  return USUAL.find(([words]) => words.test(name))?.[1] ?? Wallet;
}
