/** The choices of the card, remembered by this browser only (R3-8): no column, nothing shared. */
import type { InviteEvent } from "@/domain/invites";
import { LINE_MAX, TITLE_MAX, type Format } from "./layout";

export type Choices = Readonly<{
  format: Format;
  event: InviteEvent;
  light: boolean;
  /** Empty = the proposed text. One for the wedding and one for the party. */
  title: Readonly<Record<InviteEvent, string>>;
  line: Readonly<Record<InviteEvent, string>>;
}>;

export const FIRST_CHOICES: Choices = {
  format: "four",
  event: "wedding",
  light: false,
  title: { wedding: "", party: "" },
  line: { wedding: "", party: "" },
};

const key = (weddingId: string) => `r2y-cartoncino:${weddingId}`;

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.slice(0, max) : "";

export function readChoices(weddingId: string): Choices {
  try {
    const saved = JSON.parse(
      localStorage.getItem(key(weddingId)) ?? "null",
    ) as Partial<Choices> | null;
    if (!saved) return FIRST_CHOICES;
    return {
      format: saved.format === "one" ? "one" : "four",
      event: saved.event === "party" ? "party" : "wedding",
      light: saved.light === true,
      title: {
        wedding: text(saved.title?.wedding, TITLE_MAX),
        party: text(saved.title?.party, TITLE_MAX),
      },
      line: {
        wedding: text(saved.line?.wedding, LINE_MAX),
        party: text(saved.line?.party, LINE_MAX),
      },
    };
  } catch {
    // private browsing, or something else wrote there: start again
    return FIRST_CHOICES;
  }
}

export function saveChoices(weddingId: string, choices: Choices): void {
  try {
    localStorage.setItem(key(weddingId), JSON.stringify(choices));
  } catch {
    // no storage: the card is made all the same
  }
}
