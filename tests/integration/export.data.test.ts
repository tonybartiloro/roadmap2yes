import { beforeAll, describe, expect, it } from "vitest";
import {
  ExportLoadError,
  gatherExportInput,
  gatherGifts,
  loadLastExport,
  prepareExport,
} from "@/features/export/data";
import { addDays, todayInRome } from "@/lib/dates/plain-date";
import { SPOUSES } from "../acceptance/support/sql";
import {
  addPartnerB,
  createWedding,
  serviceClient,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";

/**
 * T15 Esportazione: everything of the wedding is read with the user's session (RLS), the files are
 * built by the pure `buildExport`, `record_export()` stamps the date, and no secret gets out (AC42).
 */
const NOW = new Date("2026-11-24T10:00:00Z");
const TOKEN_HEX = "ab".repeat(32);

describe("Esportazione (T15) on the local stack", () => {
  let wedding: TestWedding;
  let other: TestWedding;
  let inviting: TestWedding;
  let partnerB: TestPartnerB;
  let locationOptionId: string;

  beforeAll(async () => {
    wedding = await createWedding();
    partnerB = await addPartnerB(wedding);
    other = await createWedding("sposa");
    const a = wedding.founderClient;
    const id = wedding.weddingId;

    await a
      .from("wedding_partners")
      .update({ first_name: "Tito" })
      .eq("user_id", wedding.founder.id);
    const done = await a.rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    if (done.error) throw new Error(`complete_onboarding: ${done.error.message}`);

    // A location candidate linked to the date scenario (Q7).
    const decisions = await a.from("decisions").select("id, key").eq("key", "location").single();
    if (decisions.error) throw new Error(`decisions: ${decisions.error.message}`);
    const option = await a
      .from("decision_options")
      .insert({ wedding_id: id, decision_id: decisions.data.id, title: "Villa dei Cedri" })
      .select("id")
      .single();
    if (option.error) throw new Error(`decision_options: ${option.error.message}`);
    locationOptionId = option.data.id;
    const linked = await a
      .from("date_scenarios")
      .update({ location_option_id: locationOptionId })
      .eq("wedding_id", id);
    if (linked.error) throw new Error(`date_scenarios: ${linked.error.message}`);

    const tasks = await a.from("tasks").insert([
      { wedding_id: id, title: "Chiamare il comune", due_date: "2026-12-01", assignee: "A" },
      { wedding_id: id, title: "Compito eliminato", assignee: "both" },
    ]);
    if (tasks.error) throw new Error(`tasks: ${tasks.error.message}`);
    const removed = await a
      .from("tasks")
      .update({ deleted_at: NOW.toISOString() })
      .eq("wedding_id", id)
      .eq("title", "Compito eliminato");
    if (removed.error) throw new Error(`tasks delete: ${removed.error.message}`);

    await a
      .from("budget_versions")
      .insert({ wedding_id: id, total_cents: 2000000, reason: "Inizio" });
    const category = await a
      .from("budget_categories")
      .insert({ wedding_id: id, name: "Catering" })
      .select("id")
      .single();
    if (category.error) throw new Error(`budget_categories: ${category.error.message}`);
    const item = await a
      .from("budget_items")
      .insert({
        wedding_id: id,
        category_id: category.data.id,
        description: "Banchetto",
        status: "agreed",
        planned_cents: 900000,
        agreed_cents: 950000,
      })
      .select("id")
      .single();
    if (item.error) throw new Error(`budget_items: ${item.error.message}`);
    const payment = await a.from("payments").insert({
      wedding_id: id,
      item_id: item.data.id,
      kind: "deposit",
      amount_cents: 150000,
      due_date: "2026-12-01",
      paid: false,
    });
    if (payment.error) throw new Error(`payments: ${payment.error.message}`);

    // Another wedding with its own data: it must never show up.
    await other.founderClient
      .from("tasks")
      .insert({ wedding_id: other.weddingId, title: "SEGRETO-ALTRO-MATRIMONIO" });

    // A wedding with a PENDING email invitation: its row carries a token hash that must never leave.
    inviting = await createWedding();
    const inviteeEmail = "invitata-via-email@example.test";
    const partner = await inviting.founderClient.rpc("upsert_partner_b", { p_email: inviteeEmail });
    if (partner.error) throw new Error(`upsert_partner_b: ${partner.error.message}`);
    const invite = await inviting.founderClient.rpc("create_invitation", {
      p_email: inviteeEmail,
      p_method: "email",
      p_token_hash: `\\x${TOKEN_HEX}`,
    });
    if (invite.error) throw new Error(`create_invitation: ${invite.error.message}`);
  });

  it("gathers every part of the wedding, deleted rows included", async () => {
    const input = await gatherExportInput(wedding.founderClient);
    expect(input.partners).toHaveLength(2);
    expect(input.tasks.map((t) => t.title).sort()).toContain("Chiamare il comune");
    expect(input.tasks.find((t) => t.title === "Compito eliminato")?.deleted).toBe(true);
    expect(input.tasks.find((t) => t.title === "Chiamare il comune")?.assigneeLabel).toBe("Tito");
    expect(input.decisions.length).toBeGreaterThan(0);
    expect(input.decisionEvents.length).toBeGreaterThan(0);
    expect(input.budgetVersions).toHaveLength(1);
    expect(input.budgetCategories.some((c) => c.name === "Catering")).toBe(true);
    expect(input.budgetItems).toHaveLength(1);
    expect(input.payments).toHaveLength(1);
    expect(input.dateScenarios[0]?.locationOptionId).toBe(locationOptionId);
  });

  it("builds the four files with the date in the name and the linked location", async () => {
    const result = await prepareExport(wedding.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    const { bundle } = result;
    expect(bundle.fileNames).toEqual({
      json: "roadmap2yes-2026-11-24.json",
      giftsCsv: "roadmap2yes-regali-2026-11-24.csv",
      tasksCsv: "roadmap2yes-compiti-2026-11-24.csv",
      budgetCsv: "roadmap2yes-budget-2026-11-24.csv",
      guestsCsv: "roadmap2yes-invitati-2026-11-24.csv",
    });
    const doc = JSON.parse(bundle.json) as {
      schemaVersion: number;
      dateScenarios: { locationOption: { title: string } | null }[];
    };
    expect(doc.schemaVersion).toBe(1);
    expect(doc.dateScenarios[0]?.locationOption?.title).toBe("Villa dei Cedri");
    expect(bundle.tasksCsv).toContain("Chiamare il comune");
    expect(bundle.tasksCsv).not.toContain("Compito eliminato");
    expect(bundle.budgetCsv).toContain("Banchetto");
  });

  it("contains no secret and nothing from another wedding", async () => {
    const result = await prepareExport(wedding.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    const all = [result.bundle.json, result.bundle.tasksCsv, result.bundle.budgetCsv].join("\n");
    expect(all).not.toContain("token_hash");
    expect(all).not.toContain("SEGRETO-ALTRO-MATRIMONIO");
    expect(all).not.toContain(other.weddingId);
  });

  it("carries no account user id anywhere: authors are partner slot and name", async () => {
    const result = await prepareExport(wedding.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    const all = [result.bundle.json, result.bundle.tasksCsv, result.bundle.budgetCsv].join("\n");
    for (const id of [wedding.founder.id, partnerB.user.id]) expect(all).not.toContain(id);
    expect(all).not.toContain("actor_id");
    const doc = JSON.parse(result.bundle.json) as {
      decisionEvents: { actor: { slot: string; name: string } | null }[];
    };
    expect(doc.decisionEvents.some((e) => e.actor?.slot === "A" && e.actor.name === "Tito")).toBe(
      true,
    );
  });

  it("never carries the token hash of a pending email invitation", async () => {
    // Not vacuous: the secret really is stored for this wedding.
    const stored = await serviceClient()
      .from("invitations")
      .select("token_hash")
      .eq("wedding_id", inviting.weddingId)
      .not("token_hash", "is", null);
    expect(stored.data).toHaveLength(1);

    const result = await prepareExport(inviting.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    const all = [result.bundle.json, result.bundle.tasksCsv, result.bundle.budgetCsv].join("\n");
    expect(all).not.toContain("token_hash");
    expect(all).not.toContain(TOKEN_HEX);
    // The API itself refuses to hand out the secret column.
    const direct = await inviting.founderClient.from("invitations").select("token_hash");
    expect(direct.error).not.toBeNull();
  });

  it("records the export for the person who asked, and only for them", async () => {
    // record_export() stamps with the database clock (now()), so "today" is the real Rome day.
    const mine = await loadLastExport(
      wedding.founderClient,
      wedding.founder.id,
      todayInRome(new Date()),
    );
    expect(mine.days).toBe(0);
    const state = await serviceClient()
      .from("user_wedding_state")
      .select("user_id, last_export_at")
      .eq("wedding_id", wedding.weddingId);
    const stampedFor = state.data?.filter((r) => r.last_export_at).map((r) => r.user_id);
    expect(stampedFor).toEqual([wedding.founder.id]);
  });

  it("lets partner B export the same wedding", async () => {
    const result = await prepareExport(partnerB.client, NOW);
    if (!result.ok) throw new Error(result.message);
    expect(result.bundle.tasksCsv).toContain("Chiamare il comune");
    // The stamp is the real database now(); look at it from exactly one Rome day later.
    const tomorrow = addDays(todayInRome(new Date()), 1);
    const last = await loadLastExport(partnerB.client, partnerB.user.id, tomorrow);
    expect(last.label).toBe("ultimo export: 1 giorno fa");
  });
});

/**
 * T14 (FEAT-2026-003, AC12, AC21, AC22): guests, groups and tables in the full export. Own wedding,
 * so the counts above are not touched. Every name here is invented.
 */
describe("Esportazione degli invitati (T14) on the local stack", () => {
  const COUNT = 1200; // over the API's 1000-row cap: nothing may be cut
  let w: TestWedding;
  let strangers: TestWedding;

  beforeAll(async () => {
    w = await createWedding();
    strangers = await createWedding("sposa");
    const db = w.founderClient;
    const rows = Array.from({ length: COUNT }, (_, i) => ({
      wedding_id: w.weddingId,
      first_name: `Prova${i + 1}`,
      last_name: `Esempio${i + 1}`,
      category: "adult",
      phone: `+39 000 ${String(i + 1).padStart(6, "0")}`,
      // one of the 1200 comes only to the party (counts stay the same)
      party_only: i === 0,
    }));
    for (let at = 0; at < rows.length; at += 500) {
      const inserted = await db.from("guests").insert(rows.slice(at, at + 500));
      if (inserted.error) throw new Error(`guests: ${inserted.error.message}`);
    }
    // a soft-deleted guest, group and table, and one live of each
    const groups = await db.from("guest_groups").insert([
      { wedding_id: w.weddingId, name: "Gruppo vivo" },
      { wedding_id: w.weddingId, name: "Gruppo eliminato" },
    ]);
    if (groups.error) throw new Error(`groups: ${groups.error.message}`);
    const tables = await db.from("guest_tables").insert([
      { wedding_id: w.weddingId, name: "Tavolo vivo", capacity: 8 },
      { wedding_id: w.weddingId, name: "Tavolo eliminato" },
    ]);
    if (tables.error) throw new Error(`tables: ${tables.error.message}`);
    const person = await db
      .from("guests")
      .insert({ wedding_id: w.weddingId, first_name: "Eliminato", last_name: "Finto" });
    if (person.error) throw new Error(`deleted guest: ${person.error.message}`);
    // The soft delete is not a column the user inserts: set it with the service client (a test setup).
    const when = { deleted_at: NOW.toISOString() };
    const admin = serviceClient();
    const marked = await Promise.all([
      admin
        .from("guest_groups")
        .update(when)
        .eq("wedding_id", w.weddingId)
        .eq("name", "Gruppo eliminato"),
      admin
        .from("guest_tables")
        .update(when)
        .eq("wedding_id", w.weddingId)
        .eq("name", "Tavolo eliminato"),
      admin.from("guests").update(when).eq("wedding_id", w.weddingId).eq("first_name", "Eliminato"),
    ]);
    for (const result of marked)
      if (result.error) throw new Error(`soft delete: ${result.error.message}`);
    await strangers.founderClient
      .from("guests")
      .insert({ wedding_id: strangers.weddingId, first_name: "Altrui", last_name: "Estraneo" });
  });

  it("reads all 1200 live guests plus the deleted one and the spouses, with no duplicates", async () => {
    const input = await gatherExportInput(w.founderClient);
    // a new wedding has its spouses (M2) besides the 1200 and the deleted one
    expect(input.guests).toHaveLength(COUNT + 1 + SPOUSES);
    expect(new Set(input.guests.map((g) => g.id)).size).toBe(COUNT + 1 + SPOUSES);
    expect(input.guests.filter((g) => g.deleted)).toHaveLength(1);
    expect(input.guests.filter((g) => !g.deleted && g.spouse === null)).toHaveLength(COUNT);
    expect(input.guestGroups.map((g) => [g.name, g.deleted]).sort()).toEqual([
      ["Gruppo eliminato", true],
      ["Gruppo vivo", false],
    ]);
    expect(input.guestTables.map((t) => [t.name, t.deleted]).sort()).toEqual([
      ["Tavolo degli sposi", false],
      ["Tavolo eliminato", true],
      ["Tavolo vivo", false],
    ]);
  });

  it("AC14: the new keys come from the database, the spouses sit at the spouses' table", async () => {
    const input = await gatherExportInput(w.founderClient);
    const table = input.guestTables.find((t) => t.spouses);
    expect(table).toMatchObject({
      name: "Tavolo degli sposi",
      shape: "rect",
      capacity: null,
      posX: null,
      posY: null,
      seatWitnesses: false,
    });
    expect(input.guestTables.filter((t) => t.spouses)).toHaveLength(1);
    const spouses = input.guests.filter((g) => g.spouse !== null);
    expect(spouses.map((g) => [g.spouse, g.seat, g.tableId]).sort()).toEqual([
      ["A", 1, table?.id],
      ["B", 2, table?.id],
    ]);
    expect(input.guests.filter((g) => g.spouse === null).every((g) => g.seat === null)).toBe(true);
    expect(input.guests.every((g) => g.witness === false)).toBe(true);
    // AC9: `party_only` is read from the database: only the seeded guest is true, spouses are false
    expect(input.guests.filter((g) => g.partyOnly).map((g) => g.firstName)).toEqual(["Prova1"]);
    expect(input.guests.filter((g) => g.spouse !== null).every((g) => !g.partyOnly)).toBe(true);
  });

  it("the JSON marks the deleted ones and the CSV has the 1200 live guests only", async () => {
    const result = await prepareExport(w.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    const doc = JSON.parse(result.bundle.json) as {
      guests: { firstName: string; deleted: boolean }[];
      guestGroups: unknown[];
      guestTables: unknown[];
    };
    expect(doc.guests).toHaveLength(COUNT + 1 + SPOUSES); // the JSON is complete: spouses are in
    expect(doc.guests.find((g) => g.firstName === "Eliminato")?.deleted).toBe(true);
    expect(doc.guestGroups).toHaveLength(2);
    expect(doc.guestTables).toHaveLength(3); // two of the test and the spouses' table
    const lines = result.bundle.guestsCsv.split("\r\n");
    // unchanged: header + 1200 + trailing newline; the spouses are not in the CSV (AC14)
    expect(lines).toHaveLength(COUNT + 2);
    expect(result.bundle.guestsCsv).not.toContain("Partner");
    expect(result.bundle.guestsCsv).not.toContain("Eliminato");
    expect(result.bundle.fileNames.guestsCsv).toBe("roadmap2yes-invitati-2026-11-24.csv");
  });

  it("never carries another wedding's guests", async () => {
    const result = await prepareExport(w.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    expect(result.bundle.json).not.toContain("Estraneo");
    expect(result.bundle.guestsCsv).not.toContain("Estraneo");
  });
});

/** FEAT-2026-006 T6 (AC16, BR7): location costs in the JSON, with a fallback on the old schema. */
describe("Esportazione dei costi delle location (FEAT-2026-006 T6) on the local stack", () => {
  const costItems = [
    {
      id: "00000000-0000-4000-8000-0000000000c1",
      name: "Menu",
      kind: "per_person",
      amountCents: 9000,
      childAmountCents: 4500,
      included: true,
    },
    {
      id: "00000000-0000-4000-8000-0000000000c2",
      name: "Fuochi",
      kind: "one_off",
      amountCents: 50000,
      childAmountCents: null,
      included: false,
    },
    {
      id: "00000000-0000-4000-8000-0000000000c3",
      name: "Sedie",
      kind: "per_unit",
      amountCents: 500,
      childAmountCents: null,
      quantity: 120,
      included: true,
    },
  ];
  /** What the export writes: `quantity` on every item, null for the old kinds (AC9). */
  const exported = costItems.map((c) => ({ quantity: null, ...c }));
  let w: TestWedding;
  let kept: string;
  let gone: string;
  let itemId: string;

  beforeAll(async () => {
    w = await createWedding();
    const a = w.founderClient;
    const done = await a.rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    if (done.error) throw new Error(`complete_onboarding: ${done.error.message}`);
    const d = await a.from("decisions").select("id").eq("key", "location").single();
    if (d.error) throw new Error(`decisions: ${d.error.message}`);
    const options = await a
      .from("decision_options")
      .insert([
        { wedding_id: w.weddingId, decision_id: d.data.id, title: "Villa viva" },
        { wedding_id: w.weddingId, decision_id: d.data.id, title: "Villa eliminata" },
      ])
      .select("id, title");
    if (options.error) throw new Error(`options: ${options.error.message}`);
    kept = options.data.find((o) => o.title === "Villa viva")!.id;
    gone = options.data.find((o) => o.title === "Villa eliminata")!.id;
    const admin = serviceClient();
    const priced = await admin
      .from("decision_options")
      .update({
        price_adult_cents: 9000,
        price_child_cents: 4500,
        party_price_adult_cents: 4000,
        party_price_child_cents: 2000,
        cost_items: costItems,
        cost_items_writer: 2, // the BR2 guard: this sheet carries a per_unit
        cost_cents: 123400,
      })
      .in("id", [kept, gone]);
    if (priced.error) throw new Error(`prices: ${priced.error.message}`);
    const removed = await admin
      .from("decision_options")
      .update({ deleted_at: NOW.toISOString() })
      .eq("id", gone);
    if (removed.error) throw new Error(`delete: ${removed.error.message}`);
    // a budget item can only be linked to a chosen location (set up with the service client)
    const chosen = await admin.from("decision_options").update({ status: "chosen" }).eq("id", kept);
    if (chosen.error) throw new Error(`chosen: ${chosen.error.message}`);
    const category = await a
      .from("budget_categories")
      .insert({ wedding_id: w.weddingId, name: "Location" })
      .select("id")
      .single();
    if (category.error) throw new Error(`category: ${category.error.message}`);
    const item = await a
      .from("budget_items")
      .insert({
        wedding_id: w.weddingId,
        category_id: category.data.id,
        description: "Villa",
        planned_cents: 100,
        location_option_id: kept,
      })
      .select("id")
      .single();
    if (item.error) throw new Error(`item: ${item.error.message}`);
    itemId = item.data.id;
  });

  it("is null for the estimate while none is saved, then carries source and manual counts", async () => {
    const before = await prepareExport(w.founderClient, NOW);
    if (!before.ok) throw new Error(before.message);
    expect(JSON.parse(before.bundle.json).locationEstimate).toBeNull();
    const saved = await serviceClient()
      .from("location_estimates")
      .insert({
        wedding_id: w.weddingId,
        source: "manual",
        manual_adults: 80,
        manual_children: 5,
        manual_party_adults: 30,
        manual_party_infants: 1,
      });
    if (saved.error) throw new Error(`estimate: ${saved.error.message}`);
    const after = await prepareExport(w.founderClient, NOW);
    if (!after.ok) throw new Error(after.message);
    expect(JSON.parse(after.bundle.json).locationEstimate).toEqual({
      source: "manual",
      manualAdults: 80,
      manualChildren: 5,
      manualInfants: null,
      manualPartyAdults: 30,
      manualPartyChildren: null,
      manualPartyInfants: 1,
    });
  });

  it("exports prices, cost items as stored and the budget link; deleted locations keep them", async () => {
    const result = await prepareExport(w.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    const doc = JSON.parse(result.bundle.json) as {
      schemaVersion: number;
      decisionOptions: {
        id: string;
        deleted: boolean;
        costCents: number | null;
        pricePerPerson: {
          adultCents: number | null;
          childCents: number | null;
          infantCents: number | null;
        };
        partyPricePerPerson: {
          adultCents: number | null;
          childCents: number | null;
          infantCents: number | null;
        };
        costItems: unknown[];
      }[];
      budget: { items: { id: string; locationOptionId: string | null }[] };
    };
    expect(doc.schemaVersion).toBe(1);
    for (const [id, deleted] of [
      [kept, false],
      [gone, true],
    ] as const) {
      const o = doc.decisionOptions.find((x) => x.id === id)!;
      expect(o.deleted).toBe(deleted);
      expect(o.pricePerPerson).toEqual({ adultCents: 9000, childCents: 4500, infantCents: null });
      expect(o.partyPricePerPerson).toEqual({
        adultCents: 4000,
        childCents: 2000,
        infantCents: null,
      });
      expect(o.costItems).toEqual(exported);
      expect(o.costCents).toBe(123400); // historical value, untouched
    }
    expect(doc.budget.items.find((i) => i.id === itemId)?.locationOptionId).toBe(kept);
  });

  type Reads = { options: boolean; links: boolean; estimate: boolean };
  const ALL: Reads = { options: true, links: true, estimate: true };

  /** The founder's client where only the chosen NEW reads fail with `code`. */
  function failing(reads: Reads, code: string): typeof w.founderClient {
    const real = w.founderClient;
    return new Proxy(real, {
      get(target, prop, receiver) {
        if (prop !== "from") return Reflect.get(target, prop, receiver);
        return (table: string) => {
          const builder = target.from(table as "decision_options");
          if (table === "location_estimates" && reads.estimate) {
            const fail = { data: null, error: { message: "gone", code } };
            const chain: Record<string, unknown> = {};
            chain.select = () => chain;
            chain.limit = () => chain;
            chain.maybeSingle = () => Promise.resolve(fail);
            return chain;
          }
          return new Proxy(builder, {
            get(b, p, r) {
              if (p !== "select") return Reflect.get(b, p, r);
              return (cols: string) => {
                const asked =
                  (reads.options && cols.includes("price_adult_cents")) ||
                  (reads.links && table === "budget_items" && cols.includes("location_option_id"));
                if (!asked) return b.select(cols);
                const fail = { data: null, error: { message: "gone", code } };
                const chain: Record<string, unknown> = {};
                chain.order = () => chain;
                chain.range = () => Promise.resolve(fail);
                return chain;
              };
            },
          });
        };
      },
    });
  }

  type Doc = {
    locationEstimate: unknown;
    decisionOptions: { id: string; pricePerPerson: unknown; costItems: unknown[] }[];
    budget: { items: { id: string; locationOptionId: string | null }[] };
  };
  async function exportDoc(db: typeof w.founderClient): Promise<Doc> {
    const result = await prepareExport(db, NOW);
    if (!result.ok) throw new Error(result.message);
    return JSON.parse(result.bundle.json) as Doc;
  }

  it("works on the old schema: missing table and columns give null and [] without an error", async () => {
    const doc = await exportDoc(failing(ALL, "42703"));
    expect(doc.locationEstimate).toBeNull();
    expect(doc.decisionOptions.length).toBeGreaterThanOrEqual(2);
    expect(doc.decisionOptions[0]?.costItems).toEqual([]);
    expect(doc.decisionOptions[0]?.pricePerPerson).toEqual({
      adultCents: null,
      childCents: null,
      infantCents: null,
    });
    expect(doc.budget.items[0]?.locationOptionId).toBeNull();
  });

  it("AC18: without the party columns the party values are null and the rest is exported", async () => {
    const real = w.founderClient;
    const db = new Proxy(real, {
      get(target, prop, receiver) {
        if (prop !== "from") return Reflect.get(target, prop, receiver);
        return (table: string) => {
          const builder = target.from(table as "decision_options");
          return new Proxy(builder, {
            get(b, p, r) {
              if (p !== "select") return Reflect.get(b, p, r);
              return (cols: string) => {
                if (!cols.includes("party_")) return b.select(cols);
                const fail = { data: null, error: { message: "gone", code: "42703" } };
                const chain: Record<string, unknown> = {};
                chain.order = () => chain;
                chain.range = () => Promise.resolve(fail);
                chain.limit = () => chain;
                chain.maybeSingle = () => Promise.resolve(fail);
                return chain;
              };
            },
          });
        };
      },
    });
    const doc = await exportDoc(db);
    const o = doc.decisionOptions.find((x) => x.id === kept) as unknown as {
      pricePerPerson: unknown;
      partyPricePerPerson: unknown;
    };
    expect(o.partyPricePerPerson).toEqual({ adultCents: null, childCents: null, infantCents: null });
    expect(o.pricePerPerson).toEqual({ adultCents: 9000, childCents: 4500, infantCents: null });
    expect(doc.locationEstimate).toMatchObject({
      source: "manual",
      manualAdults: 80,
      manualPartyAdults: null,
      manualPartyChildren: null,
      manualPartyInfants: null,
    });
  });

  it("each new read falls back on its own, the others keep their data", async () => {
    const onlyOptions = await exportDoc(
      failing({ ...ALL, links: false, estimate: false }, "42703"),
    );
    expect(onlyOptions.decisionOptions.find((o) => o.id === kept)?.costItems).toEqual([]);
    expect(onlyOptions.budget.items.find((i) => i.id === itemId)?.locationOptionId).toBe(kept);
    expect(onlyOptions.locationEstimate).not.toBeNull();

    const onlyLinks = await exportDoc(
      failing({ ...ALL, options: false, estimate: false }, "42703"),
    );
    expect(onlyLinks.budget.items.find((i) => i.id === itemId)?.locationOptionId).toBeNull();
    expect(onlyLinks.decisionOptions.find((o) => o.id === kept)?.costItems).toEqual(exported);
    expect(onlyLinks.locationEstimate).not.toBeNull();

    const onlyEstimate = await exportDoc(
      failing({ ...ALL, options: false, links: false }, "42P01"),
    );
    expect(onlyEstimate.locationEstimate).toBeNull();
    expect(onlyEstimate.decisionOptions.find((o) => o.id === kept)?.costItems).toEqual(exported);
    expect(onlyEstimate.budget.items.find((i) => i.id === itemId)?.locationOptionId).toBe(kept);
  });

  it("any other failure of a new read is a load error with no cause (42501)", async () => {
    for (const reads of [
      { options: true, links: false, estimate: false },
      { options: false, links: true, estimate: false },
      { options: false, links: false, estimate: true },
    ]) {
      const db = failing(reads, "42501");
      const error = await gatherExportInput(db).then(
        () => null,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(ExportLoadError);
      expect((error as ExportLoadError).cause).toBeUndefined();
      const result = await prepareExport(db, NOW);
      expect(result.ok).toBe(false);
    }
  });

  it("copies the stored cost items, even ones the app would not parse, adding only quantity", async () => {
    const stored = [{ id: "x", name: "Vecchio", kind: "boh", amountCents: 1 }];
    const db = {
      from: (table: string) => {
        const chain: Record<string, unknown> = {};
        if (table !== "decision_options") return w.founderClient.from(table as "weddings");
        const real = w.founderClient.from("decision_options");
        return new Proxy(real, {
          get(b, p, r) {
            if (p !== "select") return Reflect.get(b, p, r);
            return (cols: string) => {
              if (!cols.includes("cost_items")) return b.select(cols);
              chain.order = () => chain;
              chain.range = () =>
                Promise.resolve({
                  data: [
                    {
                      id: kept,
                      price_adult_cents: null,
                      price_child_cents: null,
                      price_infant_cents: null,
                      cost_items: stored,
                    },
                  ],
                  error: null,
                });
              return chain;
            };
          },
        });
      },
      rpc: w.founderClient.rpc.bind(w.founderClient),
    } as unknown as typeof w.founderClient;
    const doc = await exportDoc(db);
    expect(doc.decisionOptions.find((o) => o.id === kept)?.costItems).toEqual(
      stored.map((s) => ({ ...s, quantity: null })),
    );
  });

  it("carries alsoParty only where it is set, and leaves the CSVs unchanged (AC9)", async () => {
    const before = await prepareExport(w.founderClient, NOW);
    if (!before.ok) throw new Error(before.message);
    expect(before.bundle.json).not.toContain("alsoParty");
    const withKey = costItems.map((c, i) => (i === 0 ? { ...c, alsoParty: true } : c));
    const set = await serviceClient()
      .from("decision_options")
      .update({ cost_items: withKey, cost_items_writer: 3 })
      .eq("id", kept);
    if (set.error) throw new Error(`alsoParty: ${set.error.message}`);
    const after = await prepareExport(w.founderClient, NOW);
    if (!after.ok) throw new Error(after.message);
    const doc = JSON.parse(after.bundle.json) as {
      schemaVersion: number;
      decisionOptions: { id: string; costItems: Record<string, unknown>[] }[];
    };
    expect(doc.schemaVersion).toBe(1);
    const items = doc.decisionOptions.find((o) => o.id === kept)!.costItems;
    expect(items[0]?.alsoParty).toBe(true);
    expect(items.slice(1).some((c) => "alsoParty" in c)).toBe(false);
    const other = doc.decisionOptions.find((o) => o.id === gone)!.costItems;
    expect(other.some((c) => "alsoParty" in c)).toBe(false);
    for (const k of ["tasksCsv", "budgetCsv", "guestsCsv", "giftsCsv"] as const) {
      expect(after.bundle[k]).toBe(before.bundle[k]);
    }
  });
});

describe("Esportazione dei regali (FEAT-2026-009 T6) on the local stack", () => {
  let w: TestWedding;
  let itemId: string;
  const LIVE = 1000;
  const DELETED = 50;

  beforeAll(async () => {
    w = await createWedding();
    const admin = serviceClient();
    const item = await admin
      .from("gift_items")
      .insert({ wedding_id: w.weddingId, kind: "item", name: "Frullatore", amount_cents: 9000 })
      .select("id")
      .single();
    if (item.error) throw new Error(`gift_items: ${item.error.message}`);
    itemId = item.data.id;
    const rows = Array.from({ length: LIVE + DELETED }, (_, n) => ({
      wedding_id: w.weddingId,
      item_id: n === 0 ? itemId : null,
      what: n === 0 ? null : `Cosa ${n}`,
      giver: `Ospite ${n}`,
      amount_cents: n === 0 ? null : 100 + n,
      received_on: "2026-11-01",
      deleted_at: n >= LIVE ? NOW.toISOString() : null,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const r = await admin.from("gifts_received").insert(rows.slice(i, i + 500));
      if (r.error) throw new Error(`gifts_received: ${r.error.message}`);
    }
  });

  it("AC13: exports every row beyond 1000, deleted ones marked, same as the CSV", async () => {
    const result = await prepareExport(w.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    const doc = JSON.parse(result.bundle.json) as {
      schemaVersion: number;
      giftItems: { id: string; name: string; deleted: boolean }[];
      giftsReceived: { id: string; deleted: boolean; deletedAt: string | null }[];
    };
    expect(doc.schemaVersion).toBe(1);
    expect(doc.giftItems).toHaveLength(1);
    expect(doc.giftItems[0]).toMatchObject({ id: itemId, name: "Frullatore", deleted: false });
    expect(doc.giftsReceived).toHaveLength(LIVE + DELETED);
    expect(new Set(doc.giftsReceived.map((r) => r.id)).size).toBe(LIVE + DELETED);
    expect(doc.giftsReceived.filter((r) => r.deleted)).toHaveLength(DELETED);
    expect(doc.giftsReceived.filter((r) => r.deleted).every((r) => r.deletedAt !== null)).toBe(
      true,
    );
    const csvRows = result.bundle.giftsCsv.replace("﻿", "").split("\r\n").filter(Boolean);
    expect(csvRows).toHaveLength(1 + LIVE); // header + live only
    expect(csvRows.some((l) => l.includes("Frullatore"))).toBe(true);
    expect(result.bundle.giftsCsv).not.toContain(`Ospite ${LIVE + 1};`);
  }, 60_000);

  it("AC13: a wedding with no gifts has empty arrays and a header-only CSV", async () => {
    const empty = await createWedding();
    const result = await prepareExport(empty.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    const doc = JSON.parse(result.bundle.json) as {
      giftItems: unknown[];
      giftsReceived: unknown[];
    };
    expect(doc.giftItems).toEqual([]);
    expect(doc.giftsReceived).toEqual([]);
    expect(result.bundle.giftsCsv.split("\r\n").filter(Boolean)).toHaveLength(1);
  });

  it("AC13: tables missing (old schema) give empty arrays, not an error", async () => {
    const missing = { code: "42P01", message: "relation does not exist" };
    const real = w.founderClient;
    const db = {
      from: (table: string) =>
        table === "gift_items" || table === "gifts_received"
          ? {
              select: () => ({
                order: () => ({
                  order: () => ({
                    range: () => Promise.resolve({ data: null, error: missing }),
                  }),
                  range: () => Promise.resolve({ data: null, error: missing }),
                }),
              }),
            }
          : real.from(table as never),
      rpc: real.rpc.bind(real),
    } as unknown as typeof real;
    const result = await prepareExport(db, NOW);
    if (!result.ok) throw new Error(result.message);
    const doc = JSON.parse(result.bundle.json) as {
      giftItems: unknown[];
      giftsReceived: unknown[];
    };
    expect(doc.giftItems).toEqual([]);
    expect(doc.giftsReceived).toEqual([]);
  });
});

describe("Esportazione delle prenotazioni dei regali (FEAT-2026-016 T7) on the local stack", () => {
  type Doc = {
    schemaVersion: number;
    giftReservations: Record<string, unknown>[];
    giftSettings: { visibleToGuests: boolean };
  };

  it("AC13: carries choices (Regalo and Quota) and the switch; CSV same without them", async () => {
    const w = await createWedding();
    const admin = serviceClient();
    const mk = async (kind: "item" | "fund", name: string) => {
      const r = await admin
        .from("gift_items")
        .insert({ wedding_id: w.weddingId, kind, name })
        .select("id")
        .single();
      if (r.error) throw new Error(`gift_items: ${r.error.message}`);
      return r.data.id;
    };
    const item = await mk("item", "Frullatore");
    const fund = await mk("fund", "Viaggio");
    const group = await admin
      .from("guest_groups")
      .insert({ wedding_id: w.weddingId, name: "Famiglia Rossi" })
      .select("id")
      .single();
    if (group.error) throw new Error(`guest_groups: ${group.error.message}`);
    const guest = await admin
      .from("guests")
      .insert({ wedding_id: w.weddingId, first_name: "Anna", category: "adult" })
      .select("id")
      .single();
    if (guest.error) throw new Error(`guests: ${guest.error.message}`);
    const before = await prepareExport(w.founderClient, NOW);
    if (!before.ok) throw new Error(before.message);
    const beforeDoc = JSON.parse(before.bundle.json) as Doc;
    expect(beforeDoc.giftReservations).toEqual([]);
    // No gift_settings row = the list is visible (it starts ON).
    expect(beforeDoc.giftSettings).toEqual({ visibleToGuests: true });

    const ins = await admin.from("gift_reservations").insert([
      { wedding_id: w.weddingId, item_id: item, kind: "item", group_id: group.data.id },
      { wedding_id: w.weddingId, item_id: fund, kind: "fund", guest_id: guest.data.id },
    ]);
    if (ins.error) throw new Error(`gift_reservations: ${ins.error.message}`);
    const set = await admin
      .from("gift_settings")
      .insert({ wedding_id: w.weddingId, visible: false });
    if (set.error) throw new Error(`gift_settings: ${set.error.message}`);

    const result = await prepareExport(w.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    const doc = JSON.parse(result.bundle.json) as Doc;
    expect(doc.schemaVersion).toBe(1);
    expect(doc.giftSettings).toEqual({ visibleToGuests: false });
    expect(doc.giftReservations).toHaveLength(2);
    expect(doc.giftReservations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          itemId: item,
          type: "reservation",
          groupId: group.data.id,
          guestId: null,
        }),
        expect.objectContaining({
          itemId: fund,
          type: "participation",
          groupId: null,
          guestId: guest.data.id,
        }),
      ]),
    );
    expect(Object.keys(doc.giftReservations[0] ?? {}).sort()).toEqual(
      ["createdAt", "groupId", "guestId", "id", "itemId", "type"].sort(),
    );
    // CSV files do not depend on the choices.
    expect(result.bundle.giftsCsv).toBe(before.bundle.giftsCsv);
    expect(result.bundle.tasksCsv).toBe(before.bundle.tasksCsv);
    expect(result.bundle.budgetCsv).toBe(before.bundle.budgetCsv);
  });

  it("AC13: tables missing (old schema) give [] and false, not an error", async () => {
    const w = await createWedding();
    const missing = { code: "42P01", message: "relation does not exist" };
    const real = w.founderClient;
    const failing = {
      select: () => ({
        order: () => ({ range: () => Promise.resolve({ data: null, error: missing }) }),
        limit: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: missing }) }),
      }),
    };
    const db = {
      from: (table: string) =>
        table === "gift_reservations" || table === "gift_settings"
          ? failing
          : real.from(table as never),
      rpc: real.rpc.bind(real),
    } as unknown as typeof real;
    const result = await prepareExport(db, NOW);
    if (!result.ok) throw new Error(result.message);
    const doc = JSON.parse(result.bundle.json) as Doc;
    expect(doc.giftReservations).toEqual([]);
    expect(doc.giftSettings).toEqual({ visibleToGuests: false });
  });
});

describe("Esportazione dei costi stimati (FEAT-2026-013 T6) on the local stack", () => {
  it("AC15: every cost, deleted ones marked; old schema gives []", async () => {
    const w = await createWedding();
    const admin = serviceClient();
    const cat = await admin
      .from("budget_categories")
      .insert({ wedding_id: w.weddingId, name: "Catering" })
      .select("id")
      .single();
    if (cat.error) throw new Error(`budget_categories: ${cat.error.message}`);
    const ins = await admin
      .from("other_costs")
      .insert([
        {
          wedding_id: w.weddingId,
          category_id: cat.data.id,
          name: "Torta",
          kind: "per_person",
          amount_cents: 500,
          child_amount_cents: 300,
          included: true,
        },
        {
          wedding_id: w.weddingId,
          category_id: cat.data.id,
          name: "Fiori",
          kind: "per_unit",
          amount_cents: 2000,
          quantity: 4,
          included: false,
          deleted_at: NOW.toISOString(),
        },
      ])
      .select("id");
    if (ins.error) throw new Error(`other_costs: ${ins.error.message}`);

    const result = await prepareExport(w.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    const doc = JSON.parse(result.bundle.json) as {
      schemaVersion: number;
      otherCosts: {
        name: string;
        categoryId: string;
        kind: string;
        amountCents: number;
        childAmountCents: number | null;
        quantity: number | null;
        included: boolean;
        deleted: boolean;
        deletedAt: string | null;
      }[];
    };
    expect(doc.schemaVersion).toBe(1);
    expect(doc.otherCosts).toHaveLength(2);
    const torta = doc.otherCosts.find((c) => c.name === "Torta");
    expect(torta).toMatchObject({
      categoryId: cat.data.id,
      kind: "per_person",
      amountCents: 500,
      childAmountCents: 300,
      quantity: null,
      included: true,
      deleted: false,
      deletedAt: null,
    });
    const fiori = doc.otherCosts.find((c) => c.name === "Fiori");
    expect(fiori).toMatchObject({ quantity: 4, included: false, deleted: true });
    expect(fiori?.deletedAt).not.toBeNull();

    const missing = { code: "42P01", message: "relation does not exist" };
    const real = w.founderClient;
    const db = {
      from: (table: string) =>
        table === "other_costs"
          ? {
              select: () => ({
                order: () => ({ range: () => Promise.resolve({ data: null, error: missing }) }),
              }),
            }
          : real.from(table as never),
      rpc: real.rpc.bind(real),
    } as unknown as typeof real;
    const old = await prepareExport(db, NOW);
    if (!old.ok) throw new Error(old.message);
    expect((JSON.parse(old.bundle.json) as { otherCosts: unknown[] }).otherCosts).toEqual([]);

    // Any other error (including 42501) fails the export: costs are never dropped silently.
    for (const code of ["42501", "XX000"]) {
      const broken = { code, message: "boom" };
      const failing = {
        from: (table: string) =>
          table === "other_costs"
            ? {
                select: () => ({
                  order: () => ({ range: () => Promise.resolve({ data: null, error: broken }) }),
                }),
              }
            : real.from(table as never),
        rpc: real.rpc.bind(real),
      } as unknown as typeof real;
      expect((await prepareExport(failing, NOW)).ok).toBe(false);
    }
  });

  it("AC15: budget.items[].otherCostId carries the link; null on a schema without the column", async () => {
    const w = await createWedding();
    const admin = serviceClient();
    const cat = await admin
      .from("budget_categories")
      .insert({ wedding_id: w.weddingId, name: "Catering" })
      .select("id")
      .single();
    if (cat.error) throw new Error(`budget_categories: ${cat.error.message}`);
    const cost = await admin
      .from("other_costs")
      .insert({
        wedding_id: w.weddingId,
        category_id: cat.data.id,
        name: "Torta",
        kind: "per_unit",
        amount_cents: 500,
        quantity: 1,
        included: true,
      })
      .select("id")
      .single();
    if (cost.error) throw new Error(`other_costs: ${cost.error.message}`);
    // the guard checks the budget permission of the caller: insert as the founder
    const item = await w.founderClient
      .from("budget_items")
      .insert({
        wedding_id: w.weddingId,
        category_id: cat.data.id,
        description: "Torta nuziale",
        planned_cents: 500,
        other_cost_id: cost.data.id,
      })
      .select("id")
      .single();
    if (item.error) throw new Error(`budget_items: ${item.error.message}`);

    type Doc = { budget: { items: { id: string; otherCostId: string | null }[] } };
    const result = await prepareExport(w.founderClient, NOW);
    if (!result.ok) throw new Error(result.message);
    const doc = JSON.parse(result.bundle.json) as Doc;
    expect(doc.budget.items.find((i) => i.id === item.data.id)?.otherCostId).toBe(cost.data.id);

    // Column missing: only that read fails; the export works and the item has otherCostId null.
    const real = w.founderClient;
    const old = new Proxy(real, {
      get(target, prop, receiver) {
        if (prop !== "from") return Reflect.get(target, prop, receiver);
        return (table: string) => {
          const builder = target.from(table as "budget_items");
          return new Proxy(builder, {
            get(b, p, r) {
              if (p !== "select") return Reflect.get(b, p, r);
              return (cols: string) => {
                if (table !== "budget_items" || !cols.includes("other_cost_id")) {
                  return b.select(cols);
                }
                const fail = { data: null, error: { message: "gone", code: "42703" } };
                const chain: Record<string, unknown> = {};
                chain.order = () => chain;
                chain.range = () => Promise.resolve(fail);
                return chain;
              };
            },
          });
        };
      },
    });
    const oldResult = await prepareExport(old, NOW);
    if (!oldResult.ok) throw new Error(oldResult.message);
    const oldDoc = JSON.parse(oldResult.bundle.json) as Doc;
    expect(oldDoc.budget.items.find((i) => i.id === item.data.id)?.otherCostId).toBeNull();
  });
});

describe("Esportazione degli operatori (FEAT-2026-015 T7) on the local stack", () => {
  it("AC15: operators in typed order with the deleted one, operator price 0 vs null; old schema is empty", async () => {
    const w = await createWedding();
    const admin = serviceClient();
    const a = w.founderClient;
    const done = await a.rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    if (done.error) throw new Error(`complete_onboarding: ${done.error.message}`);
    const d = await a.from("decisions").select("id").eq("key", "location").single();
    if (d.error) throw new Error(`decisions: ${d.error.message}`);
    const options = await a
      .from("decision_options")
      .insert([
        { wedding_id: w.weddingId, decision_id: d.data.id, title: "Villa zero" },
        { wedding_id: w.weddingId, decision_id: d.data.id, title: "Villa senza" },
        { wedding_id: w.weddingId, decision_id: d.data.id, title: "Villa con" },
      ])
      .select("id, title");
    if (options.error) throw new Error(`options: ${options.error.message}`);
    const idOf = (t: string) => options.data.find((o) => o.title === t)!.id;
    for (const [title, price] of [
      ["Villa zero", 0],
      ["Villa con", 15000],
    ] as const) {
      const up = await admin
        .from("decision_options")
        .update({ operator_price_cents: price })
        .eq("id", idOf(title));
      if (up.error) throw new Error(`operator price: ${up.error.message}`);
    }
    const cat = await admin
      .from("budget_categories")
      .insert({ wedding_id: w.weddingId, name: "Foto" })
      .select("id")
      .single();
    if (cat.error) throw new Error(`budget_categories: ${cat.error.message}`);
    const cost = await admin
      .from("other_costs")
      .insert({
        wedding_id: w.weddingId,
        category_id: cat.data.id,
        name: "Servizio",
        kind: "one_off",
        amount_cents: 100000,
        included: true,
      })
      .select("id")
      .single();
    if (cost.error) throw new Error(`other_costs: ${cost.error.message}`);
    // one insert per row: `seq` follows the typed order, not the (random) ids
    for (const role of ["Zeta", "Alfa", "Mario"]) {
      const op = await admin
        .from("other_cost_operators")
        .insert({ wedding_id: w.weddingId, other_cost_id: cost.data.id, role });
      if (op.error) throw new Error(`other_cost_operators: ${op.error.message}`);
    }
    const del = await admin
      .from("other_cost_operators")
      .update({ deleted_at: NOW.toISOString() })
      .eq("other_cost_id", cost.data.id)
      .eq("role", "Alfa");
    if (del.error) throw new Error(`delete operator: ${del.error.message}`);

    type Doc = {
      schemaVersion: number;
      operators: { id: string; role: string; otherCostId: string; deletedAt: string | null }[];
      decisionOptions: { id: string; operatorPriceCents: number | null }[];
    };
    const run = async (db: typeof a): Promise<Doc> => {
      const r = await prepareExport(db, NOW);
      if (!r.ok) throw new Error(r.message);
      expect(r.bundle.json).not.toContain('"seq"');
      return JSON.parse(r.bundle.json) as Doc;
    };
    const doc = await run(a);
    expect(doc.schemaVersion).toBe(1);
    expect(doc.operators.map((o) => o.role)).toEqual(["Zeta", "Alfa", "Mario"]);
    expect(Object.keys(doc.operators[0]!).sort()).toEqual([
      "deletedAt",
      "id",
      "otherCostId",
      "role",
    ]);
    expect(doc.operators.map((o) => o.deletedAt !== null)).toEqual([false, true, false]);
    expect(doc.operators.every((o) => o.otherCostId === cost.data.id)).toBe(true);
    const price = (t: string) =>
      doc.decisionOptions.find((o) => o.id === idOf(t))?.operatorPriceCents;
    expect(price("Villa zero")).toBe(0);
    expect(price("Villa senza")).toBeNull();
    expect(price("Villa con")).toBe(15000);

    // Old schema: no table, no column. The export works, operators [] and the price null.
    const fail = (code: string) => {
      const chain: Record<string, unknown> = {};
      chain.order = () => chain;
      chain.range = () => Promise.resolve({ data: null, error: { message: "gone", code } });
      return chain;
    };
    const old = new Proxy(a, {
      get(target, prop, receiver) {
        if (prop !== "from") return Reflect.get(target, prop, receiver);
        return (table: string) => {
          const builder = target.from(table as "decision_options");
          if (table === "other_cost_operators") return { select: () => fail("42P01") };
          return new Proxy(builder, {
            get(b, p, r) {
              if (p !== "select") return Reflect.get(b, p, r);
              return (cols: string) =>
                cols.includes("operator_price_cents") ? fail("42703") : b.select(cols);
            },
          });
        };
      },
    });
    const oldDoc = await run(old);
    expect(oldDoc.operators).toEqual([]);
    // (the wedding also has the options the onboarding seeds)
    expect(oldDoc.decisionOptions.length).toBeGreaterThanOrEqual(3);
    expect(oldDoc.decisionOptions.every((o) => o.operatorPriceCents === null)).toBe(true);
  });
});

describe("gatherGifts keeps odd rows (REV-6)", () => {
  it("REV-6: a received row with a date that is not a plain date stays, raw", async () => {
    const odd = {
      id: "r1",
      item_id: null,
      giver: "Mario",
      what: "Vaso",
      amount_cents: null,
      received_on: "not-a-date",
      thanked_on: "also-odd",
      notes: null,
      deleted_at: null,
    };
    const page = (data: unknown[]) => ({
      select: () => ({
        order: () => {
          const next = {
            order: () => next,
            range: () => Promise.resolve({ data, error: null }),
          };
          return next;
        },
      }),
    });
    const db = {
      from: (t: string) => (t === "gifts_received" ? page([odd]) : page([])),
    } as unknown as Parameters<typeof gatherGifts>[0];
    const { giftsReceived } = await gatherGifts(db);
    expect(giftsReceived).toHaveLength(1);
    expect(giftsReceived[0]).toMatchObject({ receivedOn: "not-a-date", thankedOn: "also-odd" });
  });
});
