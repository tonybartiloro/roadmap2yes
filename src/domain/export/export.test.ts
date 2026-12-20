import { describe, expect, it } from "vitest";
import { parseGuestsCsv } from "@/domain/guests/csv-import";
import type { CostItem } from "@/domain/location-costs/types";
import {
  CSV_BOM,
  buildExport,
  csvCell,
  exportFileNames,
  lastExport,
  sanitize,
  toCsv,
  type ExportInput,
} from ".";

const input: ExportInput = {
  wedding: { id: "w1", rite: "civile", birth_date: "1990-01-01" },
  partners: [
    { slot: "A", first_name: "Tito", birthDate: "1990-01-01", email: "tito@example.test" },
    { slot: "B", first_name: "Jolanda", user_id: "u2" },
  ],
  decisions: [{ id: "d1", key: "location" }],
  decisionOptions: [
    { id: "o1", title: "Villa Rossi" },
    { id: "o2", title: "Masseria Blu", deleted: true, status: "discarded" },
    { id: "o3", title: "3 set 2027" },
  ],
  decisionEvents: [{ id: "e1", kind: "chosen", payload: { token_hash: "abc", note: "ok" } }],
  dateScenarios: [
    {
      id: "s1",
      optionId: "o3",
      kind: "fixed",
      dateFrom: "2027-09-03",
      dateTo: null,
      locationOptionId: "o1",
    },
    {
      id: "s2",
      optionId: "o3",
      kind: "period",
      dateFrom: "2028-05-01",
      dateTo: "2028-06-30",
      locationOptionId: null,
    },
    {
      id: "s3",
      optionId: "o3",
      kind: "fixed",
      dateFrom: "2028-09-02",
      dateTo: null,
      locationOptionId: "o2",
    },
  ],
  tasks: [
    {
      id: "t1",
      title: "Prenota il fotografo",
      category: "foto-video",
      dueDate: "2027-01-10",
      status: "todo",
      assigneeLabel: "Entrambi",
      notes: 'Chiedi; sconto "2 giorni"',
    },
    { id: "t2", title: "=SOMMA(A1)", dueDate: null, status: "done" },
    { id: "t3", title: "Cancellato", dueDate: null, status: "todo", deleted: true },
  ],
  budgetVersions: [{ id: "v1", totalCents: 3_000_000, createdAt: "2026-11-10T10:00:00Z" }],
  budgetCategories: [{ id: "c1", name: "Catering", assignedCents: 1_000_000 }],
  budgetItems: [
    {
      id: "i1",
      categoryId: "c1",
      description: "Menu",
      status: "agreed",
      plannedCents: 900_000,
      agreedCents: 1_120_050,
    },
    {
      id: "i2",
      categoryId: "c1",
      description: "Torta",
      status: "planned",
      plannedCents: 15_050,
      agreedCents: null,
    },
  ],
  payments: [
    {
      id: "p1",
      itemId: "i1",
      kind: "deposit",
      amountCents: 300_000,
      dueDate: "2026-12-01",
      paid: true,
    },
    {
      id: "p2",
      itemId: "i1",
      kind: "balance",
      amountCents: 820_050,
      dueDate: "2027-05-01",
      paid: false,
    },
  ],
  guests: [
    {
      id: "g1",
      firstName: "Anna",
      lastName: "Prova",
      category: "adult",
      side: "A",
      phone: "+39 333 1234567",
      email: "anna@example.test",
      notes: "=cmd",
      groupId: "gr1",
      tableId: "t1",
      seat: 3,
      witness: true,
      spouse: null,
      partyOnly: false,
      deleted: false,
      deletedAt: null,
    },
    {
      id: "g2",
      firstName: "Bruno",
      lastName: null,
      category: "child",
      side: "both",
      phone: null,
      email: null,
      notes: null,
      groupId: "gr2",
      tableId: null,
      seat: null,
      witness: false,
      spouse: null,
      partyOnly: true,
      deleted: false,
      deletedAt: null,
    },
    {
      id: "g3",
      firstName: "Eliminato",
      lastName: "Finto",
      category: "adult",
      side: null,
      phone: null,
      email: null,
      notes: null,
      groupId: null,
      tableId: null,
      seat: null,
      witness: false,
      spouse: null,
      partyOnly: false,
      deleted: true,
      deletedAt: "2026-11-20T10:00:00Z",
    },
    {
      id: "g4",
      firstName: "Partner 1",
      lastName: null,
      category: "adult",
      side: "A",
      phone: null,
      email: null,
      notes: null,
      groupId: null,
      tableId: "t3",
      seat: 1,
      witness: false,
      spouse: "A",
      partyOnly: false,
      deleted: false,
      deletedAt: null,
    },
  ],
  guestGroups: [
    { id: "gr1", name: "Famiglia Prova", deleted: false, deletedAt: null },
    { id: "gr2", name: "Gruppo eliminato", deleted: true, deletedAt: "2026-11-21T10:00:00Z" },
  ],
  guestTables: [
    {
      id: "t1",
      name: "Rosa",
      capacity: 8,
      shape: "rect",
      posX: 4,
      posY: 7,
      spouses: false,
      seatWitnesses: true,
      deleted: false,
      deletedAt: null,
    },
    {
      id: "t2",
      name: "Vecchio",
      capacity: null,
      shape: "round",
      posX: null,
      posY: null,
      spouses: false,
      seatWitnesses: false,
      deleted: true,
      deletedAt: "2026-11-21T10:00:00Z",
    },
    {
      id: "t3",
      name: "Tavolo degli sposi",
      capacity: null,
      shape: "rect",
      posX: null,
      posY: null,
      spouses: true,
      seatWitnesses: false,
      deleted: false,
      deletedAt: null,
    },
  ],
};

const now = new Date("2026-11-24T23:30:00Z"); // already 25 Nov in Rome

describe("export (AC42, AC60, plan §10)", () => {
  const bundle = buildExport(input, now);
  const json = JSON.parse(bundle.json);

  it("names the four files with the Rome date", () => {
    expect(bundle.fileNames).toEqual({
      json: "roadmap2yes-2026-11-25.json",
      tasksCsv: "roadmap2yes-compiti-2026-11-25.csv",
      budgetCsv: "roadmap2yes-budget-2026-11-25.csv",
      guestsCsv: "roadmap2yes-invitati-2026-11-25.csv",
      giftsCsv: "roadmap2yes-regali-2026-11-25.csv",
    });
    expect(exportFileNames("2027-01-02").json).toBe("roadmap2yes-2027-01-02.json");
  });

  it("has schemaVersion 1 and every section", () => {
    expect(json.schemaVersion).toBe(1);
    expect(json.exportedAt).toBe("2026-11-24T23:30:00.000Z");
    expect(Object.keys(json)).toEqual(
      expect.arrayContaining([
        "wedding",
        "partners",
        "decisions",
        "decisionOptions",
        "decisionEvents",
        "dateScenarios",
        "tasks",
        "budget",
        "guests",
        "guestGroups",
        "guestTables",
        "rsvpResponses",
        "rsvpLinks",
        "rsvpSettings",
      ]),
    );
    expect(Object.keys(json.budget)).toEqual(["versions", "categories", "items", "payments"]);
    expect(json.tasks).toHaveLength(3);
  });

  it("carries location costs as stored, null / [] on the old schema (AC16, BR7)", () => {
    // `input` has none of the new fields: the keys are there, empty, and nothing fails
    expect(json.schemaVersion).toBe(1);
    expect(json.locationEstimate).toBeNull();
    expect(json.decisionOptions[0].pricePerPerson).toEqual({
      adultCents: null,
      childCents: null,
      infantCents: null,
    });
    expect(json.decisionOptions[0].costItems).toEqual([]);
    expect(json.budget.items[0].locationOptionId).toBeNull();
    expect(json.budget.items[0].otherCostId).toBeNull();

    const costItems: CostItem[] = [
      {
        id: "c1",
        name: "Menu",
        kind: "per_person",
        amountCents: 9000,
        childAmountCents: 4500,
        included: true,
      },
    ];
    const full = JSON.parse(
      buildExport(
        {
          ...input,
          decisionOptions: [
            // a deleted location keeps its costs in the export
            {
              id: "o2",
              title: "Masseria Blu",
              deleted: true,
              costItems,
              pricePerPerson: { adultCents: 9000, childCents: 4500, infantCents: null },
            },
          ],
          budgetItems: [{ ...input.budgetItems[0]!, locationOptionId: "o2", otherCostId: "k1" }],
          locationEstimate: {
            source: "manual",
            manualAdults: 80,
            manualChildren: 5,
            manualInfants: null,
          },
        },
        now,
      ).json,
    );
    // old kinds (stored without `quantity`) get `quantity: null`, nothing else changes
    expect(full.decisionOptions[0]).toMatchObject({ deleted: true });
    expect(full.decisionOptions[0].costItems).toEqual(
      costItems.map((c) => ({ ...c, quantity: null })),
    );
    // `alsoParty` passes through raw: present only on the item that carries it
    const withParty = JSON.parse(
      buildExport(
        {
          ...input,
          decisionOptions: [
            {
              id: "o4",
              title: "Villa",
              costItems: [
                { ...costItems[0]!, alsoParty: true },
                { ...costItems[0]!, id: "c2" },
              ],
            },
          ],
        },
        now,
      ).json,
    ).decisionOptions[0].costItems;
    expect(withParty[0].alsoParty).toBe(true);
    expect("alsoParty" in withParty[1]).toBe(false);
    expect(full.decisionOptions[0].pricePerPerson.adultCents).toBe(9000);
    expect(full.budget.items[0].locationOptionId).toBe("o2");
    expect(full.budget.items[0].otherCostId).toBe("k1");
    expect(full.locationEstimate).toEqual({
      source: "manual",
      manualAdults: 80,
      manualChildren: 5,
      manualInfants: null,
      manualPartyAdults: null,
      manualPartyChildren: null,
      manualPartyInfants: null,
    });
    // party numbers absent on the old schema: the keys are there, null (AC18)
    expect(full.decisionOptions[0].partyPricePerPerson).toEqual({
      adultCents: null,
      childCents: null,
      infantCents: null,
    });
    // never a computed total
    expect(JSON.stringify([full.decisionOptions, full.locationEstimate])).not.toMatch(/total/i);
  });

  it("carries the party price and the manual party headcount, schemaVersion 1 (AC18)", () => {
    const doc = JSON.parse(
      buildExport(
        {
          ...input,
          decisionOptions: [
            {
              id: "o3",
              title: "Villa Rosa",
              partyPricePerPerson: { adultCents: 4000, childCents: 2000, infantCents: null },
            },
          ],
          locationEstimate: {
            source: "manual",
            manualAdults: 80,
            manualChildren: null,
            manualInfants: null,
            manualPartyAdults: 30,
            manualPartyChildren: 2,
            manualPartyInfants: 1,
          },
        },
        now,
      ).json,
    );
    expect(doc.schemaVersion).toBe(1);
    expect(doc.decisionOptions[0].partyPricePerPerson).toEqual({
      adultCents: 4000,
      childCents: 2000,
      infantCents: null,
    });
    expect(doc.locationEstimate).toMatchObject({
      manualPartyAdults: 30,
      manualPartyChildren: 2,
      manualPartyInfants: 1,
    });
  });

  it("exports `quantity` on every cost item, per_unit included, schemaVersion 1 (AC9)", () => {
    const stored = [
      {
        id: "c1",
        name: "Menu",
        kind: "per_person",
        amountCents: 9000,
        childAmountCents: 4500,
        included: true,
      },
      {
        id: "c2",
        name: "Sedie",
        kind: "per_unit",
        amountCents: 500,
        childAmountCents: null,
        quantity: 120,
        included: true,
      },
    ];
    const doc = JSON.parse(
      buildExport(
        { ...input, decisionOptions: [{ id: "o3", title: "Villa", costItems: stored }] },
        now,
      ).json,
    );
    expect(doc.schemaVersion).toBe(1);
    expect(doc.decisionOptions[0].costItems).toEqual([{ ...stored[0], quantity: null }, stored[1]]);
  });

  it("carries the RSVP answers and link states (empty when absent), CSV unchanged (AC13)", () => {
    expect(json.rsvpResponses).toEqual([]);
    expect(json.rsvpLinks).toEqual([]);
    expect(json.rsvpSettings).toEqual({ responsesUntil: null });
    const withDeadline = buildExport(
      { ...input, rsvpSettings: { responsesUntil: "2027-06-12" } },
      now,
    );
    expect(JSON.parse(withDeadline.json).rsvpSettings).toEqual({ responsesUntil: "2027-06-12" });
    const withRsvp = buildExport(
      {
        ...input,
        rsvpResponses: [
          {
            guestId: "g1",
            status: "yes",
            diet: ["vegan"],
            dietNote: "niente noci",
            source: "guest",
            answeredAt: "2026-11-20T10:00:00Z",
          },
        ],
        rsvpLinks: [
          {
            id: "l1",
            groupId: "gr1",
            guestId: null,
            createdAt: "2026-11-19T10:00:00Z",
            revokedAt: null,
            sharedAt: "2026-11-19T11:00:00Z",
          },
        ],
      },
      now,
    );
    const doc = JSON.parse(withRsvp.json);
    expect(doc.rsvpResponses[0]).toMatchObject({ guestId: "g1", status: "yes", diet: ["vegan"] });
    expect(doc.rsvpLinks[0]).toMatchObject({ id: "l1", groupId: "gr1", revokedAt: null });
    expect(withRsvp.json).not.toMatch(/token|[0-9a-f]{64}/i);
    // AC12: with the answers read, the guests CSV gets the two columns; without, it stays at 8.
    const rows = withRsvp.guestsCsv.replace("﻿", "").split("\r\n");
    expect(rows[0]).toBe(
      "nome;cognome;tipo;lato;gruppo;telefono;email;note;invito;presenza;preferenze alimentari",
    );
    expect(rows[1]).toMatch(/^Anna;.*;sì;"Vegano; niente noci"$/);
    expect(bundle.guestsCsv.split("\r\n")[0]).not.toContain("presenza");
  });

  it("never contains birth dates, token hashes or codes", () => {
    expect(bundle.json).not.toMatch(/birth|token_hash|1990-01-01/i);
    expect(json.decisionEvents[0].payload).toEqual({ note: "ok" });
    expect(
      sanitize({ a: { password: "x", code: "y", keep: [{ accessCode: "z", k: 1 }] } }),
    ).toEqual({
      a: { keep: [{ k: 1 }] },
    });
  });

  it("includes the linked location of every date scenario", () => {
    expect(json.dateScenarios[0].locationOption).toEqual({
      id: "o1",
      title: "Villa Rossi",
      status: null,
      deleted: false,
    });
    expect(json.dateScenarios[1].locationOption).toBeNull();
    expect(json.dateScenarios[2].locationOption).toMatchObject({
      title: "Masseria Blu",
      deleted: true,
      status: "discarded",
    });
  });

  it("writes compiti.csv with BOM, semicolons, CRLF, quoting and no formula injection", () => {
    const lines = bundle.tasksCsv.split("\r\n");
    expect(bundle.tasksCsv.startsWith(CSV_BOM)).toBe(true);
    expect(lines[0]).toBe(`${CSV_BOM}Titolo;Categoria;Scadenza;Stato;Chi se ne occupa;Note`);
    expect(lines[1]).toBe(
      'Prenota il fotografo;Foto e video;2027-01-10;Da fare;Entrambi;"Chiedi; sconto ""2 giorni"""',
    );
    expect(lines[2]).toBe("'=SOMMA(A1);;;Fatto;;");
    expect(lines).toHaveLength(4); // header, 2 tasks (deleted skipped), trailing newline
    expect(lines[3]).toBe("");
  });

  it("writes budget.csv in plain decimal comma amounts", () => {
    const lines = bundle.budgetCsv.split("\r\n");
    expect(lines[0]).toBe(
      `${CSV_BOM}Categoria;Voce;Stato;Assegnato;Previsto;Concordato;Pagato;Ancora da pagare`,
    );
    expect(lines[1]).toBe("Catering;Menu;Concordato;;9000,00;11200,50;3000,00;8200,50");
    expect(lines[2]).toBe("Catering;Torta;Previsto;;150,50;;0,00;");
    expect(lines[3]).toBe("Catering;(assegnato);;10000,00;;;;");
  });
});

describe("guests CSV of the full export, read back by the import (AC21, REV-38)", () => {
  const person = (id: string, side: "A" | "B" | "both" | null) => ({
    ...input.guests[0]!,
    id,
    firstName: `Prova${id}`,
    lastName: null,
    side,
    groupId: null,
    tableId: null,
    phone: null,
    email: null,
    notes: null,
  });
  const guests = [person("1", "A"), person("2", "B"), person("3", "both"), person("4", null)];

  /**
   * Partner rows as the export carries them. The import gets what the Invitati page gives it
   * (`partnerNames().real`: first name, else label, `null` when unset), written here on its own so
   * a different rule inside `guestsCsvOf` is caught (REV-45).
   */
  function roundTrip(partners: ExportInput["partners"]) {
    const real = (slot: string): string | null => {
      const row = partners.find((p) => p["slot"] === slot);
      const first = typeof row?.["first_name"] === "string" ? row["first_name"].trim() : "";
      const label = typeof row?.["label"] === "string" ? row["label"].trim() : "";
      return first || label || null;
    };
    const { guestsCsv } = buildExport({ ...input, partners, guests }, now);
    const preview = parseGuestsCsv(guestsCsv, {
      partners: { a: real("A"), b: real("B") },
      groups: [],
      guests: [],
    });
    if (!preview.ok) throw new Error(preview.code);
    expect(preview.invalid).toBe(0);
    return { guestsCsv, sides: preview.rows.map((row) => row.guest?.side) };
  }

  it("a partner without a first name: the side comes back as the same A/B", () => {
    const { guestsCsv, sides } = roundTrip([
      { slot: "A", first_name: null, label: null },
      { slot: "B", first_name: "Jolanda" },
    ]);
    expect(guestsCsv).not.toContain("Partner A"); // never the fallback text
    expect(sides).toEqual(["A", "B", "both", null]);
  });

  it("no partner has a name: letters in the file, same A/B back", () => {
    const { guestsCsv, sides } = roundTrip([{ slot: "A" }, { slot: "B", label: " " }]);
    expect(guestsCsv).not.toContain("Partner");
    expect(sides).toEqual(["A", "B", "both", null]);
  });

  it("both partners with the same name: letters are written and read back exactly", () => {
    const { guestsCsv, sides } = roundTrip([
      { slot: "A", first_name: "Alex" },
      { slot: "B", first_name: "Alex" },
    ]);
    expect(guestsCsv).not.toContain("Alex");
    expect(sides).toEqual(["A", "B", "both", null]);
  });
});

describe("guests in the export (AC21, AC22)", () => {
  const bundle = buildExport(input, now);
  const json = JSON.parse(bundle.json);

  it("the JSON has guests, groups and tables, with the deleted ones marked", () => {
    expect(json.guests.map((g: { id: string; deleted: boolean }) => [g.id, g.deleted])).toEqual([
      ["g1", false],
      ["g2", false],
      ["g3", true],
      ["g4", false],
    ]);
    expect(json.guests[0]).toMatchObject({
      firstName: "Anna",
      side: "A",
      phone: "+39 333 1234567",
    });
    expect(json.guestGroups[1]).toMatchObject({ id: "gr2", deleted: true });
    expect(json.guestTables[1]).toMatchObject({ id: "t2", deleted: true });
  });

  it("AC14: new keys on guests and tables, schemaVersion stays 1; the old keys are unchanged", () => {
    expect(json.schemaVersion).toBe(1);
    expect(json.guests[0]).toMatchObject({ id: "g1", seat: 3, witness: true, spouse: null });
    expect(json.guests[1]).toMatchObject({ seat: null, witness: false, spouse: null });
    // AC9: every guest has the boolean `partyOnly`, spouses false; schemaVersion stays 1
    expect(json.guests.map((g: { partyOnly: boolean }) => g.partyOnly)).toEqual([
      false,
      true,
      false,
      false,
    ]);
    expect(json.guests[3]).toMatchObject({ spouse: "A", partyOnly: false });
    expect(json.schemaVersion).toBe(1);
    expect(json.guests[3]).toMatchObject({ id: "g4", seat: 1, spouse: "A", tableId: "t3" });
    expect(json.guestTables[0]).toMatchObject({
      id: "t1",
      capacity: 8,
      shape: "rect",
      posX: 4,
      posY: 7,
      spouses: false,
      seatWitnesses: true,
    });
    expect(json.guestTables[1]).toMatchObject({ shape: "round", posX: null, posY: null });
    // `spouses` is true only for the spouses' table
    expect(json.guestTables.map((t: { spouses: boolean }) => t.spouses)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("AC14, AC17: the CSV never has the spouses, the JSON keeps them (old and new invariant)", () => {
    // old: live non-spouses are all there; new: the spouse is not, even though it is live
    expect(bundle.guestsCsv.split("\r\n")).toHaveLength(4);
    expect(bundle.guestsCsv).not.toContain("Partner 1");
    expect(json.guests.some((g: { spouse: string | null }) => g.spouse === "A")).toBe(true);
  });

  it("the CSV has the live guests only, with the partner's name as side and no formula injection", () => {
    const lines = bundle.guestsCsv.split("\r\n");
    expect(lines[0]).toBe(`${CSV_BOM}nome;cognome;tipo;lato;gruppo;telefono;email;note;invito`);
    // Bruno is in a deleted group: written without group; Eliminato is not there at all
    // the leading + of the phone is neutralised like any formula start (the import removes it)
    expect(lines[1]).toBe(
      "Anna;Prova;adulto;Tito;Famiglia Prova;'+39 333 1234567;anna@example.test;'=cmd;tutto",
    );
    expect(lines[2]).toBe("Bruno;;bambino;entrambi;;;;;party");
    expect(lines).toHaveLength(4);
    expect(bundle.guestsCsv).not.toContain("Eliminato");
  });

  it("an export without guests has empty sections and a header-only CSV", () => {
    const empty = buildExport({ ...input, guests: [], guestGroups: [], guestTables: [] }, now);
    expect(JSON.parse(empty.json).guests).toEqual([]);
    expect(empty.guestsCsv.split("\r\n")).toEqual([
      `${CSV_BOM}nome;cognome;tipo;lato;gruppo;telefono;email;note;invito`,
      "",
    ]);
  });
});

describe("AC15 other costs in the export", () => {
  const otherCosts = [
    {
      id: "c1",
      name: "Torta",
      categoryId: "cat1",
      kind: "per_person" as const,
      amountCents: 500,
      childAmountCents: 300,
      quantity: null,
      included: true,
      deleted: false,
      deletedAt: null,
    },
    {
      id: "c2",
      name: "Fiori",
      categoryId: "cat1",
      kind: "per_unit" as const,
      amountCents: 2000,
      childAmountCents: null,
      quantity: 4,
      included: false,
      deleted: true,
      deletedAt: "2026-11-20T10:00:00Z",
    },
  ];

  it("AC15: JSON has otherCosts with exact keys, deleted ones marked, no totals", () => {
    const doc = JSON.parse(buildExport({ ...input, otherCosts }, now).json);
    expect(doc.schemaVersion).toBe(1);
    expect(doc.otherCosts).toHaveLength(2);
    expect(Object.keys(doc.otherCosts[0]).sort()).toEqual(
      [
        "amountCents",
        "categoryId",
        "childAmountCents",
        "deleted",
        "deletedAt",
        "id",
        "included",
        "kind",
        "name",
        "quantity",
      ].sort(),
    );
    expect(doc.otherCosts[1]).toMatchObject({
      included: false,
      deleted: true,
      deletedAt: "2026-11-20T10:00:00Z",
    });
  });

  it("AC15: without other costs data the key is an empty array", () => {
    expect(JSON.parse(buildExport(input, now).json).otherCosts).toEqual([]);
  });

  it("AC15/QA-10: operators in order, deleted one with deletedAt, never seq", () => {
    const operators = [
      { id: "p1", role: "Fotografo", otherCostId: "c1", deletedAt: null },
      { id: "p2", role: "Aiuto", otherCostId: "c1", deletedAt: "2026-11-21T10:00:00Z", seq: 7 },
    ];
    const json = buildExport({ ...input, operators }, now).json;
    const doc = JSON.parse(json);
    expect(doc.schemaVersion).toBe(1);
    expect(doc.operators).toEqual([
      { id: "p1", role: "Fotografo", otherCostId: "c1", deletedAt: null },
      { id: "p2", role: "Aiuto", otherCostId: "c1", deletedAt: "2026-11-21T10:00:00Z" },
    ]);
    expect(json).not.toContain("seq");
    expect(JSON.parse(buildExport(input, now).json).operators).toEqual([]);
  });

  it("AC15/QA-10: operatorPriceCents 0 stays 0, unset or missing is null", () => {
    const opt = (id: string, extra: object) => ({ id, title: id, ...extra });
    const doc = JSON.parse(
      buildExport(
        {
          ...input,
          decisionOptions: [
            opt("a", { operatorPriceCents: 0 }),
            opt("b", { operatorPriceCents: 15000 }),
            opt("c", { operatorPriceCents: null }),
            opt("d", {}),
          ],
        },
        now,
      ).json,
    );
    expect(
      doc.decisionOptions.map((o: { operatorPriceCents: unknown }) => o.operatorPriceCents),
    ).toEqual([0, 15000, null, null]);
  });
});

describe("AC13 gifts in the export", () => {
  const giftItems = [
    {
      id: "g1",
      kind: "item" as const,
      name: "Set di pentole",
      url: null,
      amountCents: 12000,
      notes: null,
      promised: true,
      promisedBy: "Zia Rosa",
      deleted: false,
      deletedAt: null,
    },
    {
      id: "g2",
      kind: "fund" as const,
      name: "Viaggio",
      url: "https://example.test/v",
      amountCents: null,
      notes: "n",
      promised: false,
      promisedBy: null,
      deleted: true,
      deletedAt: "2026-11-20T10:00:00Z",
    },
  ];
  const giftsReceived = [
    {
      id: "r1",
      itemId: "g2",
      giver: "Mario",
      what: null,
      amountCents: 5000,
      receivedOn: "2026-11-01" as const,
      thankedOn: null,
      notes: null,
      deleted: false,
      deletedAt: null,
    },
    {
      id: "r2",
      itemId: null,
      giver: "Anna",
      what: "Vaso",
      amountCents: null,
      receivedOn: "2026-11-02" as const,
      thankedOn: "2026-11-03" as const,
      notes: null,
      deleted: true,
      deletedAt: "2026-11-04T10:00:00Z",
    },
  ];

  it("AC13: JSON has giftItems and giftsReceived with exact keys, deleted ones marked", () => {
    const doc = JSON.parse(buildExport({ ...input, giftItems, giftsReceived }, now).json);
    expect(doc.schemaVersion).toBe(1);
    expect(Object.keys(doc.giftItems[0]).sort()).toEqual(
      [
        "amountCents",
        "deleted",
        "deletedAt",
        "id",
        "kind",
        "name",
        "notes",
        "promised",
        "promisedBy",
        "url",
      ].sort(),
    );
    expect(Object.keys(doc.giftsReceived[0]).sort()).toEqual(
      [
        "amountCents",
        "deleted",
        "deletedAt",
        "giver",
        "id",
        "itemId",
        "notes",
        "receivedOn",
        "thankedOn",
        "what",
      ].sort(),
    );
    expect(doc.giftItems[1]).toMatchObject({ deleted: true, deletedAt: "2026-11-20T10:00:00Z" });
    expect(doc.giftsReceived[1].deleted).toBe(true);
  });

  it("AC13: without gifts data both keys are empty arrays and the CSV is header-only", () => {
    const bundle = buildExport(input, now);
    const doc = JSON.parse(bundle.json);
    expect(doc.giftItems).toEqual([]);
    expect(doc.giftsReceived).toEqual([]);
    expect(bundle.giftsCsv).toBe(`${CSV_BOM}Data;Da chi;Cosa;Importo;Ringraziato il;Note\r\n`);
  });

  it("AC13: giftReservations and giftSettings, schemaVersion 1, every CSV byte-identical", () => {
    const giftReservations = [
      {
        id: "r1",
        itemId: "gi1",
        type: "reservation" as const,
        groupId: "g1",
        guestId: null,
        createdAt: "2026-12-01T10:00:00Z",
      },
      {
        id: "r2",
        itemId: "gi2",
        type: "participation" as const,
        groupId: null,
        guestId: "p1",
        createdAt: "2026-12-02T10:00:00Z",
      },
    ];
    const plain = buildExport({ ...input, giftItems, giftsReceived }, now);
    const withChoices = buildExport(
      {
        ...input,
        giftItems,
        giftsReceived,
        giftReservations,
        giftSettings: { visibleToGuests: true },
      },
      now,
    );
    const doc = JSON.parse(withChoices.json);
    expect(doc.schemaVersion).toBe(1);
    expect(doc.giftReservations).toEqual(giftReservations);
    expect(Object.keys(doc.giftReservations[0]).sort()).toEqual(
      ["createdAt", "groupId", "guestId", "id", "itemId", "type"].sort(),
    );
    expect(doc.giftSettings).toEqual({ visibleToGuests: true });
    expect(withChoices.giftsCsv).toBe(plain.giftsCsv);
    expect(withChoices.guestsCsv).toBe(plain.guestsCsv);
    expect(withChoices.tasksCsv).toBe(plain.tasksCsv);
    expect(withChoices.budgetCsv).toBe(plain.budgetCsv);
  });

  it("AC13: with no gift data giftReservations is [] and giftSettings is true (no row = list visible)", () => {
    const doc = JSON.parse(buildExport(input, now).json);
    expect(doc.giftReservations).toEqual([]);
    expect(doc.giftSettings).toEqual({ visibleToGuests: true });
    const off = JSON.parse(
      buildExport({ ...input, giftSettings: { visibleToGuests: false } }, now).json,
    );
    expect(off.giftSettings).toEqual({ visibleToGuests: false });
  });

  it("AC13: the gifts CSV leaves deleted rows out and names the entry even when deleted", () => {
    const { giftsCsv } = buildExport({ ...input, giftItems, giftsReceived }, now);
    expect(giftsCsv.split("\r\n")).toEqual([
      `${CSV_BOM}Data;Da chi;Cosa;Importo;Ringraziato il;Note`,
      "2026-11-01;Mario;Viaggio;50,00;;",
      "",
    ]);
  });
});

describe("budget.csv consistency with the app totals", () => {
  it("counts Pagato like the totals (agreed items only) and skips deleted categories", () => {
    const csv = buildExport(
      {
        ...input,
        budgetCategories: [
          ...input.budgetCategories,
          { id: "c9", name: "Vecchia", assignedCents: 5, deleted: true },
        ],
        budgetItems: [
          ...input.budgetItems,
          {
            id: "i9",
            categoryId: "c1",
            description: "Annullata",
            status: "cancelled",
            plannedCents: 1,
            agreedCents: null,
          },
          {
            id: "i8",
            categoryId: "c9",
            description: "Orfana",
            status: "planned",
            plannedCents: 1,
            agreedCents: null,
          },
        ],
        payments: [
          ...input.payments,
          { id: "p9", itemId: "i9", kind: "other", amountCents: 700, dueDate: null, paid: true },
        ],
      },
      now,
    ).budgetCsv;
    expect(csv).toContain("Catering;Annullata;Annullata;;0,01;;0,00;");
    expect(csv).not.toContain("Orfana");
    expect(csv).not.toContain("Vecchia");
  });
});

describe("csv helpers", () => {
  it("quotes only when needed and keeps numbers raw", () => {
    expect(csvCell("a")).toBe("a");
    expect(csvCell("a;b")).toBe('"a;b"');
    expect(csvCell("riga\nnuova")).toBe('"riga\nnuova"');
    expect(csvCell(12)).toBe("12");
    expect(csvCell(null)).toBe("");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(toCsv(["a"], [])).toBe(`${CSV_BOM}a\r\n`);
  });
});

describe("lastExport (AC42)", () => {
  it("counts days and reminds after 30", () => {
    expect(lastExport(null, "2026-11-24")).toMatchObject({ days: null, reminder: true });
    expect(lastExport("2026-11-24T08:00:00Z", "2026-11-24")).toEqual({
      days: 0,
      label: "ultimo export: oggi",
      reminder: false,
    });
    expect(lastExport("2026-11-23T08:00:00Z", "2026-11-24").label).toBe(
      "ultimo export: 1 giorno fa",
    );
    expect(lastExport("2026-11-10T08:00:00Z", "2026-11-24").label).toBe(
      "ultimo export: 14 giorni fa",
    );
    expect(lastExport("2026-10-25T08:00:00Z", "2026-11-24")).toMatchObject({
      days: 30,
      reminder: true,
    });
    expect(lastExport("2026-10-26T08:00:00Z", "2026-11-24")).toMatchObject({
      days: 29,
      reminder: false,
    });
  });
});
