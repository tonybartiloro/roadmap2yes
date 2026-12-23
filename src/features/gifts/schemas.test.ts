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

describe("guests' choices schemas (AC1, AC9-AC11)", () => {
  const A = "00000000-0000-4000-8000-00000000000a";
  const B = "00000000-0000-4000-8000-00000000000b";

  it("AC1: the switch takes only a real boolean", () => {
    expect(schemas.setVisible.safeParse({ visible: true }).success).toBe(true);
    expect(schemas.setVisible.safeParse({ visible: "true" }).success).toBe(false);
    expect(schemas.setVisible.safeParse({}).success).toBe(false);
  });

  it("AC10: remove wants a uuid", () => {
    expect(schemas.removeReservation.safeParse({ id: A }).success).toBe(true);
    expect(schemas.removeReservation.safeParse({ id: "x" }).success).toBe(false);
  });

  it("AC9: restore wants the item and exactly one recipient, with our own message", () => {
    const ok = (v: unknown) => schemas.restoreReservation.safeParse(v).success;
    expect(ok({ itemId: A, groupId: B, guestId: null })).toBe(true);
    expect(ok({ itemId: A, groupId: null, guestId: B })).toBe(true);
    expect(ok({ itemId: A, groupId: null, guestId: null })).toBe(false);
    expect(ok({ itemId: A, groupId: B, guestId: B })).toBe(false);
    expect(ok({ itemId: "x", groupId: B, guestId: null })).toBe(false);
    // an invitation of a divided group is the third kind of recipient, alone as well
    expect(ok({ itemId: A, groupId: null, guestId: null, splitId: B })).toBe(true);
    expect(ok({ itemId: A, groupId: B, guestId: null, splitId: B })).toBe(false);
    expect(ok({ itemId: A, groupId: null, guestId: null, splitId: null })).toBe(false);
    const both = schemas.restoreReservation.safeParse({ itemId: A, groupId: B, guestId: B });
    expect(firstMessage(both)).toBe(MESSAGES.invalid);
  });
});
