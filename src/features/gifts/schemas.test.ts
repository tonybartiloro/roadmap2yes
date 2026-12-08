import { describe, expect, it } from "vitest";
import { giftSchemas, MESSAGES } from "./schemas";
import type { PlainDate } from "@/lib/dates/plain-date";

const schemas = giftSchemas("2027-03-10" as PlainDate);

function firstMessage(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.success ? null : (result.error?.issues[0]?.message ?? null);
}

describe("DESV-4 length messages, not the empty or http ones", () => {
  it("giver over 120, what over 80", () => {
    const base = { itemId: null, receivedOn: "2027-03-01", amountCents: 100 };
    const giver = schemas.addReceived.safeParse({ ...base, giver: "a".repeat(121), what: "x" });
    expect(firstMessage(giver)).toBe(MESSAGES.giverLong);
    const what = schemas.addReceived.safeParse({ ...base, giver: "Anna", what: "x".repeat(81) });
    expect(firstMessage(what)).toBe(MESSAGES.whatLong);
    expect(MESSAGES.whatLong).toBe("Il testo può avere al massimo 80 caratteri.");
  });

  it("link over 2000 says so; a short bad link still asks for http", () => {
    const long = schemas.addItem.safeParse({
      kind: "item",
      name: "Piatti",
      url: `https://a.it/${"x".repeat(2000)}`,
    });
    expect(firstMessage(long)).toBe("Il link può avere al massimo 2.000 caratteri.");
    const bad = schemas.addItem.safeParse({ kind: "item", name: "Piatti", url: "ftp://a" });
    expect(firstMessage(bad)).toBe(MESSAGES.url);
  });
});
