import { singleLine } from "./escape";

// Controls and direction marks: in a name they can only hide or reverse what the reader sees.
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]+/g;

/** Text typed by people, as one clean line: safe in a header, a subject or a sender name. */
export function headerText(value: string): string {
  return singleLine(value.replace(INVISIBLE, " "));
}

/** `"Name" <address>`: quotes and angle brackets are not allowed in the name. */
export function formatFrom(name: string | null, address: string): string {
  const clean = (name ?? "").replace(/["\\<>\r\n]/g, "").trim() || "roadmap2yes";
  return `"${clean}" <${address}>`;
}

/** The same address with another name (the couple's, for the guests). Without a usable name `from` is unchanged. */
export function withFromName(from: string, name: string | undefined): string {
  const clean = headerText(name ?? "").replace(/["\\<>]/g, "").trim();
  if (clean === "") return from;
  const address = /<([^<>\s]+)>\s*$/.exec(from)?.[1] ?? from.trim();
  return formatFrom(clean, address);
}
