import { describe, expect, it } from "vitest";
import { changedPart, SEEN_SHAPE, seenMark, type SeenWords } from "./seen";

const WORDS: SeenWords = { subject: null, email: "Ciao {nomi}", responsesUntil: "2027-05-01" };
const TO = "anna@example.test";
const seen = seenMark(WORDS, TO);

describe("the mark of what was on screen", () => {
  it.each([
    ["subject", { ...WORDS, subject: "Altro" }, TO],
    ["email", { ...WORDS, email: "Ciao {nomi}!" }, TO],
    ["deadline", { ...WORDS, responsesUntil: null }, TO],
    ["address", WORDS, "ana@example.test"],
  ] as [string, SeenWords, string][])("%s", (part, words, to) => {
    expect(changedPart(seen, seenMark(words, to))).toBe(part);
  });

  it("nothing changed: empty is the default, the case and the spaces of an address do not count", () => {
    expect(changedPart(seen, seenMark({ ...WORDS, subject: "" }, " ANNA@example.test "))).toBeNull();
  });

  it("carries no word and no address, and passes the check of the request", () => {
    expect(seen).toMatch(SEEN_SHAPE);
    expect(seen).not.toMatch(/anna|example|ciao|2027/i);
  });
});
