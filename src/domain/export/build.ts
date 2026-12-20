import { CATEGORY_LABELS } from "@/content/milestones/categories";
import { budgetTotals, itemAgreedCents, itemPaidCents } from "@/domain/budget/totals";
import { giftsToCsv } from "@/domain/gifts/csv-export";
import { guestsToCsv, type GuestRsvp } from "@/domain/guests/csv-export";
import { displayName } from "@/lib/display-name";
import { todayInRome, type PlainDate } from "@/lib/dates/plain-date";
import { formatCentsPlain } from "@/lib/money";
import { toCsv } from "./csv";
import type { ExportInput } from "./types";

export const EXPORT_SCHEMA_VERSION = 1;

/** Keys that must never appear in an export, at any depth (birth dates, tokens, codes). */
const FORBIDDEN_KEYS = new Set(
  [
    "token_hash",
    "tokenHash",
    "birth_date",
    "birthDate",
    "date_of_birth",
    "dateOfBirth",
    "birthday",
    "password",
    "access_code",
    "accessCode",
    "temp_code",
    "tempCode",
    "code",
  ].map((k) => k.toLowerCase()),
);

/** Deep copy without forbidden keys. */
export function sanitize<T>(value: T): T {
  if (Array.isArray(value)) return value.map(sanitize) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !FORBIDDEN_KEYS.has(key.toLowerCase()))
        .map(([key, v]) => [key, sanitize(v)]),
    ) as T;
  }
  return value;
}

export interface ExportFileNames {
  readonly json: string;
  readonly tasksCsv: string;
  readonly budgetCsv: string;
  readonly guestsCsv: string;
  readonly giftsCsv: string;
}

/** Five separate downloads, each with the date in its name (AC42, AC21). */
export function exportFileNames(today: PlainDate): ExportFileNames {
  return {
    json: `roadmap2yes-${today}.json`,
    tasksCsv: `roadmap2yes-compiti-${today}.csv`,
    budgetCsv: `roadmap2yes-budget-${today}.csv`,
    guestsCsv: `roadmap2yes-invitati-${today}.csv`,
    giftsCsv: `roadmap2yes-regali-${today}.csv`,
  };
}

export interface ExportBundle {
  readonly fileNames: ExportFileNames;
  readonly json: string;
  readonly tasksCsv: string;
  readonly budgetCsv: string;
  readonly guestsCsv: string;
  readonly giftsCsv: string;
}

const ITEM_STATUS_LABEL = { planned: "Previsto", agreed: "Concordato", cancelled: "Annullata" };
const TASK_STATUS_LABEL = { todo: "Da fare", done: "Fatto" };

function tasksCsv(input: ExportInput): string {
  const rows = input.tasks
    .filter((t) => !t.deleted)
    .map((t) => [
      t.title,
      t.category ? ((CATEGORY_LABELS as Record<string, string>)[t.category] ?? t.category) : "",
      t.dueDate ?? "",
      TASK_STATUS_LABEL[t.status],
      t.assigneeLabel ?? "",
      t.notes ?? "",
    ]);
  return toCsv(["Titolo", "Categoria", "Scadenza", "Stato", "Chi se ne occupa", "Note"], rows);
}

function budgetCsv(input: ExportInput): string {
  const totals = budgetTotals({
    versions: input.budgetVersions,
    categories: input.budgetCategories,
    items: input.budgetItems,
    payments: input.payments,
  });
  const categoryName = new Map(
    input.budgetCategories.filter((c) => !c.deleted).map((c) => [c.id, c.name]),
  );
  const rows = input.budgetItems
    .filter((i) => !i.deleted && categoryName.has(i.categoryId))
    .map((item) => {
      const paid = itemPaidCents(item, input.payments);
      const agreed = item.status === "agreed" ? itemAgreedCents(item) : null;
      return [
        categoryName.get(item.categoryId),
        item.description,
        ITEM_STATUS_LABEL[item.status],
        "",
        formatCentsPlain(item.plannedCents),
        agreed === null ? "" : formatCentsPlain(agreed),
        formatCentsPlain(paid),
        agreed === null ? "" : formatCentsPlain(Math.max(0, agreed - paid)),
      ];
    });
  // Assigned amounts per category close the file, after the items.
  const assigned = totals.categories.map((c) => [
    c.name,
    "(assegnato)",
    "",
    c.assigned === null ? "" : formatCentsPlain(c.assigned),
    "",
    "",
    "",
    "",
  ]);
  return toCsv(
    [
      "Categoria",
      "Voce",
      "Stato",
      "Assegnato",
      "Previsto",
      "Concordato",
      "Pagato",
      "Ancora da pagare",
    ],
    [...rows, ...assigned],
  );
}

/**
 * CSV of the live guests, whatever filters any screen has (AC21): the same function and columns
 * as "Esporta CSV" in Invitati. The `lato` column uses a REAL partner name only (first name, else
 * label); with none the letter is written, never a fallback text such as "Partner A", which the
 * import cannot read (REV-45: same rule as `partnerNames().real` of the Invitati page).
 */
function guestsCsvOf(input: ExportInput): string {
  const nameOf = (slot: "A" | "B"): string | null => {
    const row = input.partners.find((p) => p["slot"] === slot);
    return (
      displayName(
        row
          ? {
              firstName: typeof row["first_name"] === "string" ? row["first_name"] : null,
              label: typeof row["label"] === "string" ? row["label"] : null,
            }
          : null,
        "",
      ) || null
    );
  };
  // Present (even empty) = the answers were read: 10 columns. Absent = 8 columns (P10).
  const rsvp = input.rsvpResponses
    ? new Map<string, GuestRsvp>(
        input.rsvpResponses.flatMap((r) =>
          // an unknown status word reads as "no answer" (empty cells), never as a guess
          r.status === "yes" || r.status === "no"
            ? [[r.guestId, { status: r.status, diet: r.diet, dietNote: r.dietNote }] as const]
            : [],
        ),
      )
    : undefined;
  return guestsToCsv(input.guests, input.guestGroups, { a: nameOf("A"), b: nameOf("B") }, rsvp);
}

/** Every cost item carries `quantity`: the stored integer, or null (old kinds, R-08 rows) (AC9). */
function withQuantity(item: unknown): unknown {
  if (!item || typeof item !== "object") return item;
  const q = (item as { quantity?: unknown }).quantity;
  return { ...item, quantity: typeof q === "number" && Number.isInteger(q) ? q : null };
}

/** JSON document with every wedding datum (plan §10). `now` only stamps `exportedAt`. */
export function buildExportJson(input: ExportInput, now: Date): string {
  const optionById = new Map(input.decisionOptions.map((o) => [o.id, o]));
  const dateScenarios = input.dateScenarios.map((s) => {
    const location = s.locationOptionId ? optionById.get(s.locationOptionId) : undefined;
    return {
      ...s,
      locationOption: s.locationOptionId
        ? {
            id: s.locationOptionId,
            title: location?.title ?? null,
            status: location?.status ?? null,
            deleted: location?.deleted ?? false,
          }
        : null,
    };
  });
  // Location costs (FEAT-2026-006): stored facts only, never computed totals. Old schema or an
  // option without them: the keys are there with null / [] (never an error, deleted ones included).
  const decisionOptions = input.decisionOptions.map((o) => ({
    ...o,
    pricePerPerson: o.pricePerPerson ?? { adultCents: null, childCents: null, infantCents: null },
    partyPricePerPerson: o.partyPricePerPerson ?? {
      adultCents: null,
      childCents: null,
      infantCents: null,
    },
    costItems: (o.costItems ?? []).map(withQuantity),
    // 0 is a real price, null is "not set" (QA-10): only a missing value becomes null.
    operatorPriceCents: o.operatorPriceCents ?? null,
  }));
  const locationEstimate = input.locationEstimate
    ? {
        ...input.locationEstimate,
        manualPartyAdults: input.locationEstimate.manualPartyAdults ?? null,
        manualPartyChildren: input.locationEstimate.manualPartyChildren ?? null,
        manualPartyInfants: input.locationEstimate.manualPartyInfants ?? null,
      }
    : null;
  const budgetItems = input.budgetItems.map((i) => ({
    ...i,
    locationOptionId: i.locationOptionId ?? null,
    otherCostId: i.otherCostId ?? null,
  }));
  const doc = {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    wedding: input.wedding,
    partners: input.partners,
    decisions: input.decisions,
    decisionOptions,
    locationEstimate,
    decisionEvents: input.decisionEvents,
    dateScenarios,
    tasks: input.tasks,
    budget: {
      versions: input.budgetVersions,
      categories: input.budgetCategories,
      items: budgetItems,
      payments: input.payments,
    },
    // Deleted ones ("Eliminati di recente") are in, marked `deleted: true` (AC22).
    guests: input.guests,
    guestGroups: input.guestGroups,
    guestTables: input.guestTables,
    rsvpResponses: input.rsvpResponses ?? [],
    rsvpLinks: input.rsvpLinks ?? [],
    rsvpSettings: input.rsvpSettings ?? { responsesUntil: null },
    // Deleted ones are in, marked `deleted: true` (AC13); `[]` on the old schema.
    giftItems: input.giftItems ?? [],
    giftsReceived: input.giftsReceived ?? [],
    // Choices of the guests on the list (R-15) and the switch; `[]` on the old schema; the switch is on when never set.
    giftReservations: input.giftReservations ?? [],
    giftSettings: { visibleToGuests: input.giftSettings?.visibleToGuests ?? true },
    // Every estimated vendor cost, deleted ones marked; `[]` on the old schema. Never totals.
    otherCosts: input.otherCosts ?? [],
    // Every operator, deleted ones with `deletedAt`; fields picked one by one so `seq` never gets out.
    operators: (input.operators ?? []).map((p) => ({
      id: p.id,
      role: p.role,
      otherCostId: p.otherCostId,
      deletedAt: p.deletedAt,
    })),
  };
  return JSON.stringify(sanitize(doc), null, 2);
}

/** The four files of the export, from plain inputs. Pure: `now` comes from the caller. */
export function buildExport(input: ExportInput, now: Date): ExportBundle {
  return {
    fileNames: exportFileNames(todayInRome(now)),
    json: buildExportJson(input, now),
    tasksCsv: tasksCsv(input),
    budgetCsv: budgetCsv(input),
    guestsCsv: guestsCsvOf(input),
    giftsCsv: giftsToCsv(input.giftItems ?? [], input.giftsReceived ?? []),
  };
}
