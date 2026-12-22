import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_TEXTS } from "@/domain/email-texts";
import { loadEmailTexts, saveEmailText, type Db } from "@/features/email-texts/data";
import type { SaveInput, SaveResult } from "@/features/email-texts/types";
import { addPartnerB, createUser, createWedding, serviceClient, signInAs, type TestPartnerB, type TestWedding } from "../support/supabase";

/**
 * FEAT-2026-020 T9 against the real database: the page's data and the save/restore/undo/conflict rules,
 * with two real partners of one wedding. Every test uses a kind or a wedding of its own where it matters.
 */
const text = (over: Partial<SaveInput> = {}): SaveInput => ({
  kind: "invite", version: null, subject: "Oggetto mio", greeting: "Ehi {nome}", body: "Testo mio", ...over,
});
const restoreInput = (kind: SaveInput["kind"], version: number): SaveInput => ({
  kind, version, subject: null, greeting: "", body: "",
});
const versionOf = (r: SaveResult): number => {
  if (!r.ok || r.data.version === null) throw new Error(`not saved: ${JSON.stringify(r)}`);
  return r.data.version;
};
const rowOf = async (db: Db, weddingId: string, kind: string) =>
  (await db.from("email_texts").select("subject, greeting, body, version, updated_by, updated_at").eq("wedding_id", weddingId).eq("kind", kind).single()).data;

describe("email texts: data, save, restore, undo, conflicts", () => {
  let w: TestWedding;
  let b: TestPartnerB;
  let a: Db;
  let bDb: Db;

  beforeAll(async () => {
    w = await createWedding();
    b = await addPartnerB(w);
    a = w.founderClient;
    bDb = b.client;
  });

  it("a wedding with nothing saved: four defaults, no version, both partners allowed", async () => {
    const fresh = await createWedding();
    const snap = await loadEmailTexts(fresh.founderClient, fresh.founder.id);
    expect(snap).toMatchObject({ ready: true, allowed: true, partnerJoined: false });
    expect(snap.items.map((i) => [i.kind, i.version, i.modified, i.updatedBy])).toEqual([
      ["invite", null, false, null], ["reminder", null, false, null], ["digest", null, false, null], ["recovery", null, false, null],
    ]);
    expect(snap.items[0]!.texts.subject).toBe(DEFAULT_TEXTS.invite.subject);
  });

  it("someone who is not in a wedding is told 'not allowed', not an error", async () => {
    const outsider = await signInAs(await createUser());
    expect(await loadEmailTexts(outsider, "nobody")).toMatchObject({ ready: true, allowed: false });
  });

  it("first save writes; the other partner sees it as theirs-to-me and 'modified'; a default field is stored as null", async () => {
    const r = await saveEmailText(a, w.founder.id, text({ kind: "digest", subject: "Settimana nostra", greeting: DEFAULT_TEXTS.digest.greeting, body: "" }));
    expect(r).toMatchObject({ ok: true, data: { version: 1, written: true } });
    expect(await rowOf(a, w.weddingId, "digest")).toMatchObject({ subject: "Settimana nostra", greeting: null, body: null });
    const snapB = await loadEmailTexts(bDb, b.user.id);
    expect(snapB).toMatchObject({ partnerJoined: true });
    expect(snapB.items[2]).toMatchObject({ kind: "digest", version: 1, modified: true, updatedBy: "partner", texts: { subject: "Settimana nostra" } });
    expect((await loadEmailTexts(a, w.founder.id)).items[2]!.updatedBy).toBe("me");
  });

  it("two first saves in sequence: the second is a conflict and nothing is overwritten", async () => {
    const first = await saveEmailText(a, w.founder.id, text({ kind: "reminder", subject: null, body: "Dal primo" }));
    expect(first).toMatchObject({ ok: true, data: { written: true } });
    const second = await saveEmailText(bDb, b.user.id, text({ kind: "reminder", subject: null, body: "Dal secondo" }));
    expect(second).toMatchObject({ ok: false, code: "conflict", conflict: { current: { body: "Dal primo", version: 1 } } });
    expect(await rowOf(a, w.weddingId, "reminder")).toMatchObject({ body: "Dal primo", version: 1 });
  });

  it("two first saves in parallel: exactly one writes, the other is a conflict", async () => {
    const wedding = await createWedding();
    const partner = await addPartnerB(wedding);
    const [x, y] = await Promise.all([
      saveEmailText(wedding.founderClient, wedding.founder.id, text({ body: "Uno" })),
      saveEmailText(partner.client, partner.user.id, text({ body: "Due" })),
    ]);
    const results = [x, y];
    expect(results.filter((r) => r.ok && r.data.written)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.code === "conflict")).toHaveLength(1);
    const stored = await rowOf(wedding.founderClient, wedding.weddingId, "invite");
    expect(stored?.version).toBe(1);
    expect(["Uno", "Due"]).toContain(stored?.body);
  });

  it("different emails never clash", async () => {
    const x = await saveEmailText(a, w.founder.id, text({ kind: "recovery", subject: "Accesso nostro", greeting: "Ciao,", body: "" }));
    const y = await saveEmailText(bDb, b.user.id, text({ kind: "invite", subject: "Invito nostro", greeting: "", body: "" }));
    expect(x).toMatchObject({ ok: true, data: { written: true } });
    expect(y).toMatchObject({ ok: true, data: { written: true } });
  });

  it("a save with no difference writes nothing: version, date and author stay", async () => {
    const before = await rowOf(a, w.weddingId, "digest");
    const same = await saveEmailText(bDb, b.user.id, text({ kind: "digest", version: 1, subject: " Settimana nostra ", greeting: "", body: "" }));
    expect(same).toMatchObject({ ok: true, data: { version: 1, written: false } });
    expect(await rowOf(a, w.weddingId, "digest")).toEqual(before);
    // A STALE version with the very same texts is also "saved", not a conflict: move the row to version 3 first.
    const v2 = await saveEmailText(a, w.founder.id, text({ kind: "digest", version: 1, subject: "Altro", greeting: "", body: "" }));
    const v3 = await saveEmailText(a, w.founder.id, text({ kind: "digest", version: versionOf(v2), subject: "Settimana nostra", greeting: "", body: "" }));
    expect(versionOf(v3)).toBe(3);
    expect(await saveEmailText(bDb, b.user.id, text({ kind: "digest", version: 1, subject: "Settimana nostra", greeting: "", body: "" }))).toMatchObject({ ok: true, data: { version: 3, written: false } });
  });

  it("restore, the other writes, Undo is a conflict; Undo without a newer write puts the texts back", async () => {
    const kind = "invite";
    const current = await loadEmailTexts(a, w.founder.id);
    const item = current.items[0]!;
    const before = item.texts;
    const restored = await saveEmailText(a, w.founder.id, restoreInput(kind, item.version!));
    expect(restored).toMatchObject({ ok: true, data: { written: true } });
    expect(await rowOf(a, w.weddingId, kind)).toMatchObject({ subject: null, greeting: null, body: null });

    // The other partner writes meanwhile.
    const seen = versionOf(restored);
    expect(await saveEmailText(bDb, b.user.id, text({ kind, version: seen, subject: "Dell'altro", greeting: "", body: "" }))).toMatchObject({ ok: true, data: { written: true } });

    // Undo = the texts of before, with the version the restore returned.
    const undo = await saveEmailText(a, w.founder.id, { kind, version: seen, subject: before.subject, greeting: before.greeting, body: before.body });
    expect(undo).toMatchObject({ ok: false, code: "conflict", conflict: { current: { subject: "Dell'altro" } } });
    expect(await rowOf(a, w.weddingId, kind)).toMatchObject({ subject: "Dell'altro" });

    // Without a write in between, Undo works.
    const base = (await rowOf(a, w.weddingId, kind))!;
    const mine = await saveEmailText(a, w.founder.id, { kind, version: base.version, subject: "Mio", greeting: "", body: "" });
    const restoredAgain = await saveEmailText(a, w.founder.id, restoreInput(kind, versionOf(mine)));
    expect(restoredAgain).toMatchObject({ ok: true, data: { written: true } });
    const undone = await saveEmailText(a, w.founder.id, { kind, version: versionOf(restoredAgain), subject: "Mio", greeting: "", body: "" });
    expect(undone).toMatchObject({ ok: true, data: { written: true } });
    expect(await rowOf(a, w.weddingId, kind)).toMatchObject({ subject: "Mio" });
  });

  it("a restore the other already did writes nothing, so Undo must not be offered (written: false)", async () => {
    const kind = "recovery";
    const row = (await rowOf(a, w.weddingId, kind))!;
    const done = await saveEmailText(bDb, b.user.id, restoreInput(kind, row.version));
    expect(done).toMatchObject({ ok: true, data: { written: true } });
    // The other partner still looks at the old version and restores too.
    const second = await saveEmailText(a, w.founder.id, restoreInput(kind, row.version));
    expect(second).toMatchObject({ ok: true, data: { written: false, version: row.version + 1 } });
  });

  it("'Salva comunque' after a conflict writes with the version the other left", async () => {
    const kind = "reminder";
    expect(await saveEmailText(a, w.founder.id, text({ kind, version: 1, subject: null, body: "Dal primo, ritoccato" }))).toMatchObject({ ok: true, data: { version: 2 } });
    const stale = await saveEmailText(bDb, b.user.id, text({ kind, version: 1, subject: null, body: "Mio forzato" }));
    expect(stale).toMatchObject({ ok: false, code: "conflict" });
    const current = (stale as unknown as { conflict: { current: { version: number } } }).conflict.current.version;
    const forced = await saveEmailText(bDb, b.user.id, text({ kind, version: current, subject: null, body: "Mio forzato" }));
    expect(forced).toMatchObject({ ok: true, data: { written: true } });
    expect(await rowOf(a, w.weddingId, kind)).toMatchObject({ body: "Mio forzato" });
  });

  it("invalid input is refused with the reason and nothing is written", async () => {
    const before = await rowOf(a, w.weddingId, "digest");
    const r = await saveEmailText(a, w.founder.id, text({ kind: "digest", version: before!.version, subject: "{link}", greeting: "x".repeat(81), body: "ok" }));
    expect(r).toMatchObject({ ok: false, code: "invalid", invalid: [
      { field: "subject", reason: "unknown_placeholder", token: "{link}" },
      { field: "greeting", reason: "too_long" },
    ] });
    expect(await rowOf(a, w.weddingId, "digest")).toEqual(before);
  });

  it.each(["family", "planner"] as const)("a %s member is refused, also with an all-default payload (permission first)", async (role) => {
    const user = await createUser();
    const { error } = await serviceClient().from("memberships").insert({ wedding_id: w.weddingId, user_id: user.id, role });
    expect(error).toBeNull();
    const client = await signInAs(user);
    const before = await rowOf(a, w.weddingId, "digest");
    const defaults = { kind: "recovery" as const, version: null, subject: null, greeting: "", body: "" };
    for (const input of [defaults, text({ kind: "digest", version: before!.version, subject: "Intruso" })]) {
      const r = await saveEmailText(client, user.id, input);
      expect(r).toMatchObject({ ok: false, code: "forbidden", message: "Non hai il permesso di cambiare questi testi." });
    }
    expect(await rowOf(a, w.weddingId, "digest")).toEqual(before);
    expect(await loadEmailTexts(client, user.id)).toMatchObject({ ready: true, allowed: false });
  });

  it("an old schema (the table is missing) gives ready: false with the defaults", async () => {
    const stub = {
      from: () => ({ select: () => Promise.resolve({ data: null, error: { code: "PGRST205", message: "no table" } }) }),
    } as unknown as Db;
    const snap = await loadEmailTexts(stub, "u");
    expect(snap.ready).toBe(false);
    expect(snap.items).toHaveLength(4);
    expect(snap.items.every((i) => i.version === null && !i.modified)).toBe(true);
  });
});
