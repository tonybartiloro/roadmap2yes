import { describe, expect, it } from "vitest";
import { MILESTONES } from "@/content/milestones/it";
import { diffFields } from "@/components/ConflictDialog";
import type { Tables } from "@/lib/supabase/database.types";
import { dueExactText, relativeDue } from "./copy";
import { TASK_FIELD_LABELS, taskFieldFormatter, taskToFields } from "./field-labels";
import { assigneeName, initialsOf, rowToTask } from "./model";
import { makeData, task } from "./test-fixtures";

const row: Tables<"tasks"> = {
  advice: "Consiglio",
  assignee: "B",
  category: "catering",
  completed_at: null,
  completed_by: null,
  created_at: "2026-11-01T00:00:00Z",
  created_by: null,
  deleted_at: null,
  deleted_by: null,
  due_date: "2027-03-12",
  due_overridden: true,
  id: "t1",
  keep_open: false,
  needs_review: true,
  notes: "nota",
  reminders_enabled: false,
  source: "template",
  status: "done",
  template_key: "scegli-catering",
  template_offset: { months: 11 },
  template_version: 1,
  title: "Scegliere il catering",
  updated_at: "2026-11-02T00:00:00Z",
  updated_by: "u1",
  version: 4,
  wedding_id: "w1",
};

describe("rowToTask", () => {
  it("maps DB columns to the engine task and the view fields", () => {
    const t = rowToTask(row);
    expect(t).toMatchObject({
      id: "t1",
      status: "done",
      dueDate: "2027-03-12",
      dueOverridden: true,
      source: "template",
      templateKey: "scegli-catering",
      deleted: false,
      assignee: "B",
      remindersEnabled: false,
      needsReview: true,
      version: 4,
    });
  });

  it("a soft-deleted row is `deleted`; an unknown assignee falls back to Entrambi", () => {
    const t = rowToTask({
      ...row,
      deleted_at: "2026-11-03T00:00:00Z",
      assignee: "x",
      due_date: null,
    });
    expect(t.deleted).toBe(true);
    expect(t.assignee).toBe("both");
    expect(t.dueDate).toBeNull();
  });
});

describe("rowToTask with the tasks proved by a fact (FEAT-2026-036)", () => {
  const open: Tables<"tasks"> = { ...row, status: "todo" };
  const ids = new Set(["t1"]);

  it("is done by the app, with no date of completion", () => {
    expect(rowToTask({ ...open, completed_at: "2026-11-02T00:00:00Z" }, ids)).toMatchObject({
      status: "done",
      autoDone: true,
      completedAt: null,
      dueDate: "2027-03-12",
    });
  });

  it.each([
    ["not in the list", open, new Set<string>()],
    ["marked by hand", row, ids],
    ["deleted", { ...open, deleted_at: "2026-11-03T00:00:00Z" }, ids],
    ["a key without words", { ...open, template_key: "programma-giornata" }, ids],
  ])("stays as stored when %s", (_, stored, autoIds) => {
    const t = rowToTask(stored, autoIds);
    expect(t.autoDone).toBe(false);
    expect(t.status).toBe(stored.status);
  });
});

describe("names and copy", () => {
  const { partners } = makeData();

  it("shows Entrambi or the partner name, with initials", () => {
    expect(assigneeName(partners, "both")).toBe("Entrambi");
    expect(assigneeName(partners, "B")).toBe("Jolanda");
    expect(assigneeName([], "A")).toBe("il tuo partner");
    expect(initialsOf("Maria Rossi")).toBe("MR");
    expect(initialsOf("tito")).toBe("T");
  });

  it("relative deadlines in Italian, exact date for screen readers", () => {
    const today = "2026-11-24";
    expect(relativeDue("2026-11-24", today)).toBe("oggi");
    expect(relativeDue("2026-11-25", today)).toBe("domani");
    expect(relativeDue("2026-11-23", today)).toBe("ieri");
    expect(relativeDue("2026-11-27", today)).toBe("tra 3 giorni");
    expect(relativeDue("2026-12-15", today)).toBe("tra 3 settimane");
    expect(relativeDue("2027-03-24", today)).toBe("tra 4 mesi");
    expect(relativeDue("2026-11-03", today)).toBe("3 settimane fa");
    expect(dueExactText("2026-12-15", today)).toBe("tra 3 settimane (15 dic 2026)");
  });
});

describe("conflict labels (AC40, DES-29)", () => {
  it("lists only the fields that differ, in Italian, with readable values", () => {
    const { partners } = makeData();
    const mine = {
      ...taskToFields(task("a", { dueDate: "2026-12-01", title: "Fiori" })),
      title: "Fiori e candele",
    };
    const theirs = taskToFields(
      task("a", { dueDate: "2026-12-15", title: "Fiori", assignee: "B" }),
    );
    const rows = diffFields(TASK_FIELD_LABELS, mine, theirs, taskFieldFormatter(partners));
    expect(rows.map((r) => [r.label, r.mine, r.theirs])).toEqual([
      ["Titolo", "Fiori e candele", "Fiori"],
      ["Scadenza", "1 dic 2026", "15 dic 2026"],
      ["Chi se ne occupa", "Entrambi", "Jolanda"],
    ]);
  });
});

describe("advice saved before the sections were renamed (FEAT-2026-029)", () => {
  const read = (advice: string | null) => rowToTask({ advice } as Tables<"tasks">).advice;

  it.each([["Controlla in Budget", "Controlla in Soldi", "prepara-saldi-fornitori"]])(
    "shows the old template text of '%s' with the new names",
    (was, now, key) => {
      const current = MILESTONES.find((m) => m.key === key)!.advice;
      const old = current.replace(now, was);
      expect(old).not.toBe(current);
      expect(read(old)).toBe(current);
    },
  );

  it.each(["Scelte", "Data e location"])(
    "shows today's text for the one that asked to tick the box (in %s)",
    (section) => {
      const current = MILESTONES.find((m) => m.key === "scegli-data-e-location")!.advice;
      expect(current).toContain("la tappa si chiude da sola.");
      const old = `Tutto il resto ruota attorno a questa scelta. Confronta le opzioni in ${section} e registra la decisione quando l'avete presa. Spunta questa tappa solo allora.`;
      expect(read(old)).toBe(current);
    },
  );

  it("leaves any other text as it is", () => {
    expect(read("Controlla in Budget")).toBe("Controlla in Budget");
    expect(read(null)).toBeNull();
  });
});
