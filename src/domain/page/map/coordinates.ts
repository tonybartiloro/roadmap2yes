/**
 * A point typed or pasted by the couple: "43.80, 11.29", "43,80 11,29" or a long Google Maps link.
 * Only the text is read: nothing is ever asked to Google, so a short link cannot be followed.
 */
import { MAX_LATITUDE, type MapPoint } from "./frame";

export type PastedPoint =
  | { status: "ok"; point: MapPoint; outsideItaly: boolean }
  /** maps.app.goo.gl and friends: the point is not in the text. */
  | { status: "short_link" }
  /** A link without a point, numbers out of range, or an address. */
  | { status: "unreadable" };

const DECIMAL = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
const POINT_PAIR = new RegExp(String.raw`^\s*${DECIMAL}\s*(?:[,;]\s*|\s+)${DECIMAL}\s*$`);
/** Italian decimals: a comma inside each number, so the two must be apart. */
const COMMA_PAIR = /^\s*(-?\d{1,3},\d+)(?:\s*;\s*|,?\s+)(-?\d{1,3},\d+)\s*$/;

/** Ordered: the marker of the place beats the centre of the view. */
const IN_LINK = [
  new RegExp(String.raw`!3d${DECIMAL}!4d${DECIMAL}`),
  new RegExp(String.raw`[?&](?:q|query|ll|destination)=(?:loc:)?${DECIMAL},\+?${DECIMAL}(?:&|$)`),
  new RegExp(String.raw`/(?:search|place|dir)/${DECIMAL},\+?${DECIMAL}(?:[/?]|$)`),
  new RegExp(String.raw`@${DECIMAL},${DECIMAL}[,/]`),
];

const GOOGLE_HOST = /^(?:(?:www|maps)\.)?google(?:\.[a-z]{2,3}){1,2}$/;
const SHORT_HOSTS = new Set(["maps.app.goo.gl", "goo.gl", "g.co", "share.google", "g.page"]);

/** A rough box: outside it the two numbers may be swapped. */
export const inItaly = ({ lat, lon }: MapPoint) =>
  lat >= 35.4 && lat <= 47.1 && lon >= 6.6 && lon <= 18.6;

function found(lat: string, lon: string): PastedPoint {
  const point = { lat: Number(lat.replace(",", ".")), lon: Number(lon.replace(",", ".")) };
  if (!(Math.abs(point.lat) <= MAX_LATITUDE && Math.abs(point.lon) <= 180)) {
    return { status: "unreadable" };
  }
  // six decimals, as the database keeps them
  point.lat = Math.round(point.lat * 1e6) / 1e6;
  point.lon = Math.round(point.lon * 1e6) / 1e6;
  return { status: "ok", point, outsideItaly: !inItaly(point) };
}

function fromLink(text: string): PastedPoint {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { status: "unreadable" };
  }
  if (SHORT_HOSTS.has(url.hostname)) return { status: "short_link" };
  if (!GOOGLE_HOST.test(url.hostname)) return { status: "unreadable" };
  let rest: string;
  try {
    rest = decodeURIComponent(url.pathname + url.search);
  } catch {
    return { status: "unreadable" };
  }
  for (const pattern of IN_LINK) {
    const match = pattern.exec(rest);
    if (match) return found(match[1]!, match[2]!);
  }
  return { status: "unreadable" };
}

export function parsePoint(input: string): PastedPoint {
  const text = input.trim();
  if (text.length === 0 || text.length > 2000) return { status: "unreadable" };
  const pair = POINT_PAIR.exec(text) ?? COMMA_PAIR.exec(text);
  // "43,80" alone is one Italian number, not two
  if (pair && !/^-?\d+,\d+$/.test(text)) return found(pair[1]!, pair[2]!);
  if (/^(?:https?:\/\/|(?:www\.|maps\.)?google\.|maps\.app\.goo\.gl\/|goo\.gl\/)/i.test(text)) {
    return fromLink(text);
  }
  return { status: "unreadable" };
}
