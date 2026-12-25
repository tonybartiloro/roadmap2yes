import { describe, expect, it } from "vitest";
import { MILESTONES } from "@/content/milestones/it";
import { AUTO_DONE, autoDoneReason } from "./auto-done";

/** The keys `private.task_facts` answers with: the two lists must stay the same. */
const SQL_KEYS = [
  "scegli-il-rito",
  "scegli-data-e-location",
  "definisci-budget-iniziale",
  "conferma-location-e-caparra",
  "invia-partecipazioni",
  "lista-invitati-preliminare",
  "raccogli-conferme",
  "organizza-tavoli",
  "apri-lista-nozze",
  "scegli-catering",
  "scegli-musica",
  "scegli-fiori-allestimento",
  "scegli-fedi",
];

describe("tasks that close by themselves (FEAT-2026-036)", () => {
  it("has a reason for every key of the database, and every key is in the catalogue", () => {
    expect(Object.keys(AUTO_DONE).sort()).toEqual([...SQL_KEYS].sort());
    const catalogue = new Set(MILESTONES.map((m) => m.key));
    expect(SQL_KEYS.filter((key) => !catalogue.has(key))).toEqual([]);
  });

  it("writes the reason without the full stop: the list adds nothing, the detail adds it", () => {
    for (const { reason } of Object.values(AUTO_DONE)) expect(reason).not.toMatch(/\.$/);
  });

  it("answers null for the couple's own tasks and for unknown keys", () => {
    expect(autoDoneReason(null)).toBeNull();
    expect(autoDoneReason("save-the-date")).toBeNull();
    expect(autoDoneReason("toString")).toBeNull();
    expect(autoDoneReason("scegli-fedi")?.link?.href).toBe("/budget/fornitori");
  });
});
