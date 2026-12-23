import { z } from "zod";
import {
  isHttpUrl,
  isValidItemCents,
  MAX_NAME,
  MAX_NOTES,
  MAX_PERSON,
  MAX_URL,
  MAX_WHAT,
  notInFuture,
  type ItemKind,
} from "@/domain/gifts";
import { isPlainDate, type PlainDate } from "@/lib/dates/plain-date";
import { MAX_CENTS } from "@/lib/money";
import { thankedBeforeMessage } from "./field-labels";
import type { GiftField, GiftsFailure, ItemValues, ReceivedValues } from "./types";

/**
 * Shape and rules of what the forms send to the server actions. The rules themselves (limits, URL
 * expression, dates) come from `@/domain/gifts`, the single source; the database checks stay the real
 * guard. Every message is ours (Italian, from design.md): zod's English defaults are never shown.
 * "Today" is a parameter (`todayInRome(getNow())` in the actions): this file never reads the clock (BR2).
 */
const uuid = z.string().uuid();
const version = z.number().int().min(1);
const text = z.string().nullable().optional();

export const MESSAGES = {
  kind: "Scegli se è un regalo o una quota.",
  name: "Scrivi il nome del regalo.",
  nameLong: `Il nome può avere al massimo ${MAX_NAME} caratteri.`,
  url: "Scrivi un indirizzo che inizia con http:// o https://.",
  urlLong: `Il link può avere al massimo 2.000 caratteri.`,
  amount: "Scrivi un importo valido, come 95,50.",
  notes: `Le note possono avere al massimo ${MAX_NOTES} caratteri.`,
  promisedBy: `Il nome può avere al massimo ${MAX_PERSON} caratteri.`,
  giver: "Scrivi da chi arriva il regalo.",
  giverLong: `Il nome può avere al massimo ${MAX_PERSON} caratteri.`,
  what: "Scrivi cosa avete ricevuto, per esempio «Busta».",
  whatLong: `Il testo può avere al massimo ${MAX_WHAT} caratteri.`,
  date: "Scrivi una data che non sia nel futuro.",
  invalid: "Qualche dato non è valido: controlla e riprova.",
} as const;

const trimmedOrNull = (v: string | null | undefined): string | null => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};

type Issue = (field: GiftField, message: string) => void;

/** Message for a thanked date, or null when valid: not in the future, not before the gift day (AC8). */
export function thankedError(
  thanked: PlainDate,
  received: PlainDate | null,
  today: PlainDate,
): string | null {
  if (!isPlainDate(thanked) || !notInFuture(thanked, today)) return MESSAGES.date;
  if (received && thanked < received) return thankedBeforeMessage(received);
  return null;
}

function checkText(
  value: string | null | undefined,
  max: number,
  required: { empty: string; long: string } | null,
  field: GiftField,
  issue: Issue,
): void {
  const v = trimmedOrNull(value);
  if (v === null) {
    if (required) issue(field, required.empty);
  } else if (v.length > max) {
    issue(field, required?.long ?? (field === "notes" ? MESSAGES.notes : MESSAGES.promisedBy));
  }
}

function itemFieldIssues(
  v: {
    kind: string;
    name: string;
    url?: string | null;
    amountCents?: number | null;
    notes?: string | null;
  },
  issue: Issue,
): void {
  if (v.kind !== "item" && v.kind !== "fund") issue("kind", MESSAGES.kind);
  checkText(v.name, MAX_NAME, { empty: MESSAGES.name, long: MESSAGES.nameLong }, "name", issue);
  const url = trimmedOrNull(v.url);
  if (url !== null && url.length > MAX_URL) issue("url", MESSAGES.urlLong);
  else if (url !== null && !isHttpUrl(url)) issue("url", MESSAGES.url);
  if (v.amountCents != null && !isValidItemCents(v.amountCents)) issue("amount", MESSAGES.amount);
  checkText(v.notes, MAX_NOTES, null, "notes", issue);
}

const itemShape = {
  kind: z.string(),
  name: z.string(),
  url: text,
  amountCents: z.number().int().nullable().optional(),
  notes: text,
};

function toItemValues(v: z.infer<z.ZodObject<typeof itemShape>>): ItemValues {
  return {
    kind: v.kind as ItemKind,
    name: v.name.trim(),
    url: trimmedOrNull(v.url),
    amountCents: v.amountCents ?? null,
    notes: trimmedOrNull(v.notes),
  };
}

const receivedShape = {
  itemId: uuid.nullable(),
  giver: z.string(),
  what: text,
  amountCents: z.number().int().nullable().optional(),
  receivedOn: z.string(),
  thankedOn: z.string().nullable().optional(),
  notes: text,
};

function receivedIssues(
  v: z.infer<z.ZodObject<typeof receivedShape>>,
  today: PlainDate,
  issue: Issue,
): void {
  checkText(
    v.giver,
    MAX_PERSON,
    { empty: MESSAGES.giver, long: MESSAGES.giverLong },
    "giver",
    issue,
  );
  // off list: "Cosa" is required; with an item it is dropped (the DB wants it null)
  if (v.itemId === null) {
    checkText(v.what, MAX_WHAT, { empty: MESSAGES.what, long: MESSAGES.whatLong }, "what", issue);
  }
  // received gifts have a positive amount; a Quota's amount is required by the DB guard (amount_required)
  if (v.amountCents != null && !(v.amountCents >= 1 && v.amountCents <= MAX_CENTS)) {
    issue("amount", MESSAGES.amount);
  }
  const dateOk = isPlainDate(v.receivedOn) && notInFuture(v.receivedOn, today);
  if (!dateOk) issue("receivedOn", MESSAGES.date);
  checkText(v.notes, MAX_NOTES, null, "notes", issue);
  if (v.thankedOn != null) {
    const message = thankedError(v.thankedOn, dateOk ? v.receivedOn : null, today);
    if (message) issue("thankedOn", message);
  }
}

function toReceivedValues(v: z.infer<z.ZodObject<typeof receivedShape>>): ReceivedValues {
  return {
    itemId: v.itemId,
    giver: v.giver.trim(),
    what: v.itemId === null ? trimmedOrNull(v.what) : null,
    amountCents: v.amountCents ?? null,
    receivedOn: v.receivedOn,
    thankedOn: v.thankedOn ?? null,
    notes: trimmedOrNull(v.notes),
  };
}

/** The schemas of every action, bound to the day "today" (BR2). */
export function giftSchemas(today: PlainDate) {
  const refine =
    <T extends object>(check: (value: T, issue: Issue) => void) =>
    (value: T, ctx: z.RefinementCtx) =>
      check(value, (field, message) => ctx.addIssue({ code: "custom", path: [field], message }));

  const item = z.object(itemShape).superRefine(refine(itemFieldIssues));
  const received = z
    .object(receivedShape)
    .superRefine(refine((v, issue) => receivedIssues(v, today, issue)));
  const idVersion = z.object({ id: uuid, version });

  return {
    addItem: item.transform(toItemValues),
    updateItem: z
      .object({ id: uuid, version, ...itemShape })
      .superRefine(refine(itemFieldIssues))
      .transform((v) => ({ id: v.id, version: v.version, ...toItemValues(v) })),
    setPromised: z
      .object({ id: uuid, version, promised: z.boolean(), promisedBy: text })
      .superRefine(
        refine((v, issue) => checkText(v.promisedBy, MAX_PERSON, null, "promisedBy", issue)),
      )
      .transform((v) => ({
        id: v.id,
        version: v.version,
        promised: v.promised,
        promisedBy: v.promised ? trimmedOrNull(v.promisedBy) : null,
      })),
    idVersion,
    setVisible: z.object({ visible: z.boolean() }),
    removeReservation: z.object({ id: uuid }),
    // the recipient is a group XOR a person XOR an invitation (the DB says `invalid_target` otherwise)
    restoreReservation: z
      .object({
        itemId: uuid,
        groupId: uuid.nullable(),
        guestId: uuid.nullable(),
        splitId: uuid.nullable().optional(),
      })
      .refine(
        (v) => [v.groupId, v.guestId, v.splitId ?? null].filter((x) => x !== null).length === 1,
        {
          message: MESSAGES.invalid,
        },
      ),
    addReceived: received.transform(toReceivedValues),
    updateReceived: z
      .object({ id: uuid, version, ...receivedShape })
      .superRefine(refine((v, issue) => receivedIssues(v, today, issue)))
      .transform((v) => ({ id: v.id, version: v.version, ...toReceivedValues(v) })),
    setThanked: z.object({ id: uuid, version, thankedOn: z.string().nullable() }).superRefine(
      refine((v, issue) => {
        if (v.thankedOn === null) return;
        const message = thankedError(v.thankedOn, null, today);
        if (message) issue("thankedOn", message);
      }),
    ),
  };
}

/** Fixed failure of a bad parse: our own message and field (custom issues), else the generic line. */
export function invalidFailure(error: z.ZodError, generic: string): GiftsFailure {
  const custom = error.issues.find((issue) => issue.code === "custom");
  const field = custom?.path[0];
  return {
    ok: false,
    code: "invalid",
    message: custom ? custom.message : generic,
    ...(typeof field === "string" ? { field: field as GiftField } : {}),
  };
}
