import { beforeAll, describe, expect, it } from "vitest";
import { loadDayData } from "@/features/day/page/data";
import {
  addPartnerB,
  createUser,
  createWedding,
  signInAs,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";

/**
 * The page of the wedding day (FEAT-2026-039) reads with the user's own client: each partner gets their own
 * wedding, who has no wedding gets nothing, and no private field leaves the loader.
 */
describe("the day page's reads", () => {
  let wedding: TestWedding;
  let other: TestWedding;
  let partnerB: TestPartnerB;
  const now = new Date();

  beforeAll(async () => {
    wedding = await createWedding();
    partnerB = await addPartnerB(wedding);
    other = await createWedding("sposa");
    const db = wedding.founderClient;
    const { data } = await db.from("weddings").select("id").single();
    const guest = await db.from("guests").insert({
      wedding_id: data!.id,
      first_name: "Ospite",
      last_name: "Riservato",
      email: "riservato@example.test",
      notes: "NOTA-RISERVATA",
    });
    expect(guest.error).toBeNull();
    const supplier = await db.rpc("save_supplier", {
      p_supplier: {
        wedding_id: data!.id,
        request_key: crypto.randomUUID(),
        name: "Petali",
        phone: "333 000 0001",
        email: "petali@example.test",
        notes: "NOTA-FORNITORE",
      },
      p_item: null,
      p_payments: [],
    } as never);
    expect(supplier.error).toBeNull();
  });

  it("gives both partners the same names and numbers, and nothing private", async () => {
    for (const client of [wedding.founderClient, partnerB.client]) {
      const day = await loadDayData(client, now);
      expect(day!.complete).toBe(true);
      expect(day!.suppliers).toMatchObject({
        status: "ok",
        data: [{ name: "Petali", phone: "333 000 0001" }],
      });
      expect(day!.guests.status).toBe("ok");
      expect(JSON.stringify(day)).toContain("Ospite Riservato");
      expect(JSON.stringify(day)).not.toMatch(/example\.test|NOTA-/);
    }
  });

  it("never gives another wedding anything", async () => {
    const day = await loadDayData(other.founderClient, now);
    expect(JSON.stringify(day)).not.toMatch(/Riservato|Petali/);
  });

  it("gives nothing to who has no wedding", async () => {
    const stray = await signInAs(await createUser());
    expect(await loadDayData(stray, now)).toBeNull();
  });
});
