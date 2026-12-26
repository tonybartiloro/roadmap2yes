import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { momentsFor } from "@/domain/programme";
import { EXPECTED, WRITTEN } from "@/domain/programme/cases";
import {
  addMoment,
  deleteMoment,
  loadProgramme,
  loadProgrammeEntry,
  restoreMoment,
  setVisible,
  updateMoment,
  type Db,
} from "@/features/programme/data";
import type { MomentInput, ProgrammeData } from "@/features/programme/types";
import {
  addPartnerB,
  createWedding,
  serviceClient,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";

/**
 * FEAT-2026-037 T4: reads and writes of the programme against the real database, with the users' own clients
 * (RLS and the guard decide). The only fake: a proxy for a database without the programme yet, and for a
 * partner who may only read (the roles of the real stack give read and write together).
 */
const moment = (starts: string, title: string, more: Partial<MomentInput> = {}): MomentInput => ({
  starts,
  title,
  audience: "wedding",
  place: null,
  note: null,
  ...more,
});

function oldSchema(real: Db): Db {
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "from") {
        return (table: string) => {
          if (!table.startsWith("programme_")) return target.from(table as "weddings");
          const chain: Record<string, unknown> = {};
          const failed = { data: null, count: null, error: { code: "PGRST205", message: "-" } };
          for (const step of ["select", "is", "order", "maybeSingle"]) chain[step] = () => chain;
          chain["then"] = (ok: (v: unknown) => unknown) => Promise.resolve(failed).then(ok);
          return chain;
        };
      }
      const value = Reflect.get(target, prop) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

const readOnly = (real: Db): Db =>
  new Proxy(real, {
    get(target, prop) {
      if (prop === "rpc") return () => Promise.resolve({ data: false, error: null });
      const value = Reflect.get(target, prop) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

describe("programme of the day", () => {
  let wedding: TestWedding;
  let partner: TestPartnerB;
  let other: TestWedding;
  let a: Db;
  let b: Db;

  const read = async (db: Db = a): Promise<ProgrammeData> => {
    const load = await loadProgramme(db);
    if (load.status !== "ready") throw new Error(`load: ${load.status}`);
    return load;
  };
  const add = async (input: MomentInput) => {
    const added = await addMoment(a, input);
    if (!added.ok) throw new Error(`add: ${added.code}`);
    return added.data;
  };

  beforeAll(async () => {
    wedding = await createWedding("sposo");
    partner = await addPartnerB(wedding);
    other = await createWedding("sposa");
    a = wedding.founderClient as unknown as Db;
    b = partner.client as unknown as Db;
  }, 90_000);

  it("starts empty and hidden", async () => {
    expect(await read()).toMatchObject({
      moments: [],
      visible: false,
      canWrite: true,
      partyGuests: false,
      day: null,
      place: null,
      times: { ceremony: null, party: null },
    });
    expect(await loadProgrammeEntry(a)).toEqual({ count: 0, visible: false, canWrite: true });
  });

  it("adds, orders with the small hours last, changes, deletes and restores (AC1, AC2)", async () => {
    const late = await add(moment("00:30", "Spaghettata", { audience: "all" }));
    const first = await add(moment("16:30", "Cerimonia", { place: "Chiesa Finta", note: "a\nb" }));
    await add(moment("06:00", "Colazione"));
    expect((await read()).moments.map((m) => m.title)).toEqual([
      "Colazione",
      "Cerimonia",
      "Spaghettata",
    ]);
    expect((await read()).moments[1]).toEqual({
      id: first.id,
      version: 1,
      starts: "16:30",
      title: "Cerimonia",
      audience: "wedding",
      place: "Chiesa Finta",
      note: "a\nb",
    });

    const changed = await updateMoment(a, wedding.founder.id, {
      ...moment("17:00", "Cerimonia civile"),
      ...first,
    });
    expect(changed).toEqual({ ok: true, data: { version: 2 } });
    const gone = await deleteMoment(a, wedding.founder.id, late);
    expect(gone.ok).toBe(true);
    expect((await read()).moments).toHaveLength(2);
    if (!gone.ok) return;
    const back = await restoreMoment(a, wedding.founder.id, {
      id: late.id,
      version: gone.data.version,
    });
    expect(back.ok).toBe(true);
    expect((await read()).moments).toHaveLength(3);
  });

  it("two partners on one moment never overwrite each other (BR9)", async () => {
    const seen = await add(moment("19:00", "Aperitivo"));
    await updateMoment(a, wedding.founder.id, {
      ...moment("19:00", "Aperitivo in giardino"),
      ...seen,
    });

    const stale = await updateMoment(b, partner.user.id, { ...moment("20:00", "Cena"), ...seen });
    expect(stale).toMatchObject({
      ok: false,
      code: "conflict",
      conflict: { current: { title: "Aperitivo in giardino", starts: "19:00", version: 2 } },
    });
    expect((await read()).moments.map((m) => m.title)).not.toContain("Cena");

    const removed = await deleteMoment(a, wedding.founder.id, { id: seen.id, version: 2 });
    expect(removed.ok).toBe(true);
    const onDeleted = await updateMoment(b, partner.user.id, {
      ...moment("20:00", "Cena"),
      ...seen,
    });
    expect(onDeleted).toMatchObject({ ok: false, code: "conflict", conflict: { current: null } });
  });

  it("shows and hides the programme; both partners see it", async () => {
    expect(await setVisible(b, true)).toEqual({ ok: true, data: { visible: true } });
    expect((await read()).visible).toBe(true);
    expect(await loadProgrammeEntry(b)).toEqual({ count: 3, visible: true, canWrite: true });
    await setVisible(a, false);
    expect((await read(b)).visible).toBe(false);
  });

  it("reads the invitation's times and whether somebody comes only to the party", async () => {
    const saved = await wedding.founderClient.rpc("invite_settings_save", {
      p_expected_version: 0,
      p_fields: { ceremony_time: "16:30", party_time: "21:00" },
    });
    expect(saved.error).toBeNull();
    const guest = await serviceClient()
      .from("guests")
      .insert({ wedding_id: wedding.weddingId, first_name: "Piero", party_only: true });
    expect(guest.error).toBeNull();
    expect(await read()).toMatchObject({
      partyGuests: true,
      times: { ceremony: "16:30", party: "21:00" },
    });
  });

  it("another wedding sees and changes nothing", async () => {
    const theirs = other.founderClient as unknown as Db;
    expect((await read(theirs)).moments).toEqual([]);
    const target = (await read()).moments[0]!;
    const attempt = await updateMoment(theirs, other.founder.id, {
      ...moment("10:00", "Rubato"),
      id: target.id,
      version: target.version,
    });
    expect(attempt.ok).toBe(false);
    expect((await read()).moments[0]).toEqual(target);
  });

  it("a partner who may only read gets no write (AC1)", async () => {
    expect((await read(readOnly(b))).canWrite).toBe(false);
    expect((await loadProgrammeEntry(readOnly(b)))?.canWrite).toBe(false);
  });

  it("the 41st moment is refused with its own text (BR7)", async () => {
    const live = (await read()).moments.length;
    for (let i = live; i < 40; i += 1) await add(moment("12:00", `Momento ${i}`));
    expect(await addMoment(a, moment("13:00", "Di troppo"))).toEqual({
      ok: false,
      code: "too_many_moments",
      message: "Avete raggiunto i 40 momenti.",
    });
  });

  it("the shared cases: the database filters and orders as the domain does (AC2, AC7)", async () => {
    const couple = await createWedding("sposo");
    const db = couple.founderClient as unknown as Db;
    for (const written of WRITTEN) {
      const added = await addMoment(db, moment(written.starts, written.title, written));
      expect(added.ok).toBe(true);
    }
    await setVisible(db, true);
    const load = await loadProgramme(db);
    if (load.status !== "ready") throw new Error(load.status);
    expect(load.moments.map((m) => m.title)).toEqual(EXPECTED.ordered);

    for (const view of ["everything", "party"] as const) {
      expect(momentsFor(load.moments, view).map((m) => m.title)).toEqual(EXPECTED[view]);

      // one person alone, with their own link, who said yes
      const guest = await serviceClient()
        .from("guests")
        .insert({ wedding_id: couple.weddingId, first_name: view, party_only: view === "party" })
        .select("id")
        .single();
      expect(guest.error).toBeNull();
      const hash = `\\x${randomBytes(32).toString("hex")}`;
      const link = await couple.founderClient.rpc("rsvp_create_links", {
        p_items: [{ link_id: randomUUID(), guest_id: guest.data!.id, token_hash: hash }],
      });
      expect(link.error).toBeNull();
      const yes = await couple.founderClient.rpc("rsvp_set_response", {
        p_guest_id: guest.data!.id,
        p_status: "yes",
        p_diet: [],
        p_diet_note: null as unknown as string,
        p_expected: null as unknown as string,
      });
      expect(yes.error).toBeNull();

      const page = await serviceClient().rpc("rsvp_programme", { p_token_hash: hash });
      const answer = page.data as { programme: { moments: { title: string }[] } };
      expect(answer.programme.moments.map((m) => m.title)).toEqual(EXPECTED[view]);
    }
  });

  it("without the tables: the page says so and Inviti has no box", async () => {
    expect(await loadProgramme(oldSchema(a))).toEqual({ status: "off" });
    expect(await loadProgrammeEntry(oldSchema(a))).toBeNull();
  });
});
