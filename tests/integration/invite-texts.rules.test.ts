import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_PALETTE, DEFAULT_STYLE, PARTY_STYLES, WEDDING_STYLES } from "@/domain/invites";
import type { Json } from "@/lib/supabase/database.types";
import { INVITE_TEXT_CASES } from "../fixtures/invite-text-cases";
import { createWedding, type TestWedding } from "../support/supabase";

/**
 * FEAT-2026-026 T2 (AC3, BR5): the database gives the same answer as src/domain/invites on the SAME hand-written
 * case table, through the couple's RPC. Then the ids and the defaults of the styles, which live on both sides too.
 */
let wedding: TestWedding;

beforeAll(async () => {
  wedding = await createWedding();
});

const stored = async (field: string) => {
  const { data, error } = await wedding.founderClient
    .from("invite_texts")
    .select("value, version")
    .eq("wedding_id", wedding.weddingId)
    .eq("event", "party")
    .eq("field", field)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
};

describe("texts of an invitation in the database (shared case table)", () => {
  it.each(INVITE_TEXT_CASES.map((c) => [c.name, c] as const))("%s", async (_name, c) => {
    const before = await stored(c.field);
    const { data, error } = await wedding.founderClient.rpc("invite_text_save", {
      p_event: "party",
      p_field: c.field,
      p_expected_version: before?.version ?? 0,
      p_value: c.input,
    });
    if (c.transport || "reason" in c.expected) {
      expect(data).toBeNull();
      if ("reason" in c.expected && !c.transport) {
        expect(error).toMatchObject({
          code: "P0001",
          message: "invalid_text",
          details: `${c.field}:${c.expected.reason}`,
        });
      } else {
        expect(error).not.toBeNull();
        expect(error?.message).not.toBe("invalid_text");
      }
      expect(await stored(c.field)).toEqual(before);
      return;
    }
    expect(error).toBeNull();
    expect(data).toMatchObject({ value: c.expected.value });
    expect((await stored(c.field))?.value ?? null).toBe(c.expected.value);
  });
});

describe("styles on both sides", () => {
  let version = 0;
  const save = async (fields: Json) => {
    const { data, error } = await wedding.founderClient.rpc("invite_settings_save", {
      p_expected_version: version,
      p_fields: fields,
    });
    if (error) throw new Error(`${error.message} ${error.details}`);
    version = (data as { version: number }).version;
    return data;
  };

  it("the defaults are the same", async () => {
    expect(await save({})).toMatchObject({
      wedding_style: DEFAULT_STYLE.wedding,
      wedding_palette: DEFAULT_PALETTE,
      party_style: DEFAULT_STYLE.party,
      party_palette: DEFAULT_PALETTE,
      version: 0,
    });
  });

  it.each(WEDDING_STYLES)("the wedding style %s is accepted", async (style) => {
    expect(await save({ wedding_style: style })).toMatchObject({ wedding_style: style });
  });

  it.each(PARTY_STYLES)("the party style %s is accepted", async (style) => {
    expect(await save({ party_style: style })).toMatchObject({ party_style: style });
  });
});
