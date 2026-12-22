import { beforeAll, describe, expect, it } from "vitest";
import { EMAIL_KINDS } from "@/domain/email-texts";
import { EMAIL_TEXT_CASES } from "../fixtures/email-text-cases";
import { addPartnerB, createWedding, type TestPartnerB, type TestWedding } from "../support/supabase";

/**
 * FEAT-2026-020 T5 (B10, AC6): the database trigger `email_texts_0_check` gives the same answer as the
 * TypeScript rules, on the SAME hand-written case table, written directly through PostgREST as a partner.
 * One row per kind is created empty, then every case is an UPDATE of one field (the trigger cleans all three).
 */
describe("email text rules in the database (shared case table)", () => {
  let wedding: TestWedding;
  let partnerB: TestPartnerB;

  beforeAll(async () => {
    wedding = await createWedding();
    partnerB = await addPartnerB(wedding);
    for (const kind of EMAIL_KINDS) {
      const { error } = await wedding.founderClient
        .from("email_texts")
        .insert({ wedding_id: wedding.weddingId, kind });
      if (error) throw new Error(`seed ${kind}: ${error.message}`);
    }
  });

  it.each(EMAIL_TEXT_CASES.map((c, i) => [c.name, c, i] as const))("%s", async (_name, c, index) => {
    // Alternate the two partners: both must get the same answer.
    const client = index % 2 === 0 ? wedding.founderClient : partnerB.client;
    const previous = await client
      .from("email_texts")
      .select("subject, greeting, body")
      .eq("wedding_id", wedding.weddingId)
      .eq("kind", c.kind)
      .single();
    expect(previous.error).toBeNull();
    const { data, error } = await client
      .from("email_texts")
      .update({
        subject: c.field === "subject" ? c.input : null,
        greeting: c.field === "greeting" ? c.input : null,
        body: c.field === "body" ? c.input : null,
      })
      .eq("wedding_id", wedding.weddingId)
      .eq("kind", c.kind)
      .select("subject, greeting, body")
      .maybeSingle();

    if (c.transport) {
      // NUL and lone surrogates: refused before the trigger, with another error; nothing is stored.
      expect(error).not.toBeNull();
      expect(error?.message).not.toBe("invalid_text");
      expect(error?.code).not.toBe("P0001");
      // Nothing was stored: the row is still all null (every case starts by writing all three fields).
      const after = await client
        .from("email_texts")
        .select("subject, greeting, body")
        .eq("wedding_id", wedding.weddingId)
        .eq("kind", c.kind)
        .single();
      expect(after.data).toEqual(previous.data);
      return;
    }
    if ("reason" in c.expected) {
      expect(data).toBeNull();
      expect(error?.code).toBe("P0001");
      expect(error?.message).toBe("invalid_text");
      expect(error?.details).toBe(`${c.field}:${c.expected.reason}`);
      return;
    }
    expect(error).toBeNull();
    expect(data).toEqual({ subject: null, greeting: null, body: null, [c.field]: c.expected.value });
  });

  it("a refused write leaves the stored value as it was", async () => {
    const ok = await wedding.founderClient
      .from("email_texts")
      .update({ subject: "Prima", greeting: null, body: null })
      .eq("wedding_id", wedding.weddingId)
      .eq("kind", "digest");
    expect(ok.error).toBeNull();
    const refused = await wedding.founderClient
      .from("email_texts")
      .update({ subject: "http://x" })
      .eq("wedding_id", wedding.weddingId)
      .eq("kind", "digest");
    expect(refused.error?.details).toBe("subject:web_address");
    const read = await wedding.founderClient
      .from("email_texts")
      .select("subject")
      .eq("wedding_id", wedding.weddingId)
      .eq("kind", "digest")
      .single();
    expect(read.data?.subject).toBe("Prima");
  });
});
