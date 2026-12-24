"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronDown, ChevronRight, Clock, Heart, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  canBePartyOnly,
  CATEGORY_LABELS,
  findDuplicates,
  GUEST_CATEGORIES,
  isSpouse,
  liveTableOf,
  LIMITS,
  validateGuest,
  type GuestCategory,
  type GuestErrors,
  type GuestSide,
  type GuestTable,
} from "@/domain/guests";
import { Field, NativeSelect, Textarea } from "@/features/decisions/form-bits";
import { useConflict } from "@/features/budget/use-conflict";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { addGuestAction, updateGuestAction } from "./actions";
import { ChangeSeatDialog } from "./ChangeSeatDialog";
import type { GroupView, GuestValues, GuestView, TableView } from "./data";
import { formatConflictValue, GUEST_FIELD_LABELS } from "./field-labels";
import {
  groupChoiceError,
  GroupPicker,
  NO_GROUP,
  resolveGroup,
  type GroupChoice,
} from "./GroupPicker";
import { DIET_OPTIONS } from "@/features/rsvp/constants";
import { restoreResponsesAction, setResponseAction } from "@/features/rsvp/actions";
import type { SetResponseOutcome } from "@/features/rsvp/data";
import { ResponseConflict } from "@/features/rsvp/ResponseConflict";
import {
  draftOf,
  hasPreferences,
  ResponseFields,
  sameResponse,
  valuesOf,
} from "@/features/rsvp/ResponseFields";
import {
  formatSharedDay as formatDay,
  restoreItemsOf,
  type Presence,
  type ResponseRow,
  type RsvpResponse,
} from "@/features/rsvp/view";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { PARTY_HINT, PartyField } from "./PartyField";
import { ConfirmDialog, type ConfirmRequest } from "./RecentlyDeleted";
import { useGuestActions } from "./use-guest-actions";
import { fullName, liveGroupId, partyUndoEntry, type PartnerNames } from "./view";
import type { BulkPrevious } from "./data";

/** "Presenza" of the person sheet (design §1.2, §3): read only unless `canWrite` and `writesReady`. */
export interface GuestSheetRsvp {
  presence: Presence;
  /** With `source` ("guest" | "couple") and `updatedAt` (opaque token, handed back as it is). */
  response: RsvpResponse | null;
  /** "Invito: risponde con il gruppo Famiglia Rossi" and what "Apri link" opens. */
  invite: { text: string; onOpen: () => void } | null;
  /** "Invito per email: inviata il 14 giugno"; `onOpen` leads to its sheet, null when none can leave. */
  email?: { text: string; onOpen: (() => void) | null } | null;
  /** The person has `guests/write`. */
  canWrite?: boolean;
  /** The database has the couple-side RPCs; false or absent = old schema, controls hidden (P12). */
  writesReady?: boolean;
}

const PARTIAL = (name: string) =>
  `I dati di ${name} sono salvati, la presenza no. Riprova a salvare.`;
const RESTORE_LEFT = "La risposta è cambiata nel frattempo: non l'ho ripristinata.";

function lastAnswer(response: RsvpResponse): string {
  const who = response.source === "couple" ? "da voi" : "dall'invitato";
  return `Ultima risposta: ${formatDay(response.answeredAt)}, ${who}`;
}

const hasStoredPreferences = (row: ResponseRow): boolean =>
  row.status === "yes" && (row.diet.length > 0 || (row.diet_note ?? "").trim() !== "");

function InviteRow({ rsvp: { invite, email } }: { rsvp: GuestSheetRsvp }) {
  return (
    <>
      {invite ? (
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-base">{invite.text}</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={invite.onOpen}>
            Apri link
          </Button>
        </div>
      ) : null}
      {email ? (
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-base [overflow-wrap:anywhere]">{email.text}</p>
          {email.onOpen ? (
            <Button type="button" variant="outline" className="min-h-11" onClick={email.onOpen}>
              Apri l&apos;email
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

const PRESENCE_VIEW = {
  yes: { Icon: Check, text: "Sì" },
  no: { Icon: X, text: "No" },
  pending: { Icon: Clock, text: "In attesa" },
} as const;
const DIET_LABELS = new Map<string, string>(DIET_OPTIONS.map((o) => [o.value, o.label]));

function PresenceSection({ rsvp, spouse }: { rsvp: GuestSheetRsvp; spouse: boolean }) {
  const { response } = rsvp;
  const { Icon, text } = PRESENCE_VIEW[rsvp.presence];
  const prefs =
    rsvp.presence === "yes" && response
      ? [...response.diet.map((d) => DIET_LABELS.get(d) ?? d), response.dietNote ?? ""].filter(
          Boolean,
        )
      : [];
  return (
    <section aria-labelledby="presence-title" className="border-border rounded-md border p-3">
      <h3 id="presence-title" className="text-base font-semibold">
        Presenza
      </h3>
      <p className="flex items-center gap-1 text-base">
        <Icon aria-hidden className="size-4 shrink-0" />
        {text}
      </p>
      {spouse ? <p className="text-muted-foreground text-sm">{SPOUSE_PRESENCE}</p> : null}
      {prefs.length > 0 ? <p className="text-base">Preferenze: {prefs.join(", ")}</p> : null}
      {response ? <p className="text-muted-foreground text-sm">{lastAnswer(response)}</p> : null}
      <InviteRow rsvp={rsvp} />
    </section>
  );
}

interface Form {
  firstName: string;
  lastName: string;
  category: GuestCategory;
  side: GuestSide | "";
  phone: string;
  email: string;
  notes: string;
  group: GroupChoice;
  /** Id of the chosen live table, "" = Senza tavolo. */
  tableId: string;
  /** "Testimone" (AC18): only a saved person, never a spouse. */
  witness: boolean;
  /** "Viene a: Solo al party" (FEAT-2026-012): never a spouse. */
  partyOnly: boolean;
}

/** A locked field looks locked: muted, no pointer cursor (DESV-12). */
const READONLY = "bg-muted text-muted-foreground cursor-default";
const SPOUSE_NAME = "Il nome degli sposi si cambia in Opzioni.";
const SPOUSE_TYPE = "Gli sposi sono sempre adulti.";
const SPOUSE_GROUP = "Gli sposi non fanno parte di un gruppo.";
const SPOUSE_TABLE = "Gli sposi siedono sempre al loro tavolo.";
const SPOUSE_WITNESS = "Gli sposi non sono testimoni.";
const SPOUSE_PRESENCE = "La presenza degli sposi è sempre Sì.";
const SPOUSE_DELETE = "Gli sposi non si possono eliminare.";

const orNull = (text: string): string | null => (text.trim() === "" ? null : text.trim());

function toValues(form: Form): GuestValues {
  return {
    firstName: form.firstName.trim(),
    lastName: orNull(form.lastName),
    category: form.category,
    side: form.side === "" ? null : form.side,
    phone: orNull(form.phone),
    email: orNull(form.email),
    notes: orNull(form.notes),
  };
}

function initialForm(
  guest: GuestView | null,
  groups: readonly GroupView[],
  groupId: string | null,
  tables: readonly GuestTable[],
): Form {
  const group = guest ? liveGroupId(guest, groups) : groupId;
  return {
    firstName: guest?.firstName ?? "",
    lastName: guest?.lastName ?? "",
    category: guest?.category ?? "adult",
    side: guest?.side ?? "",
    phone: guest?.phone ?? "",
    email: guest?.email ?? "",
    notes: guest?.notes ?? "",
    group: group ? { kind: "existing", id: group } : NO_GROUP,
    tableId: guest ? (liveTableOf(guest, tables)?.id ?? "") : "",
    witness: guest?.witness === true,
    partyOnly: guest?.partyOnly === true,
  };
}

/**
 * Add or edit a person (AC2-AC5). Mount with `key`. "Salva e aggiungi un altro" keeps type, side and
 * group, clears the rest and puts the focus back on the name. A duplicate is a warning, never a
 * block (BR4). Editing uses the version check and the conflict dialog (AC6). Table field: T9.
 */
export function GuestSheet({
  open,
  onOpenChange,
  guest,
  groupId = null,
  groups,
  tables = [],
  guests,
  partners,
  onDelete,
  onStale,
  rsvp,
  canWrite,
  partyReady = false,
}: {
  /** The person has `guests/write`: without it the controls of R-06 (Testimone, Cambia posto) are off. */
  canWrite: boolean;
  /** The database has "Viene a" (level m3): the field exists only then; below it all is as before (AC10). */
  partyReady?: boolean;
  /** Presence and invite, read only; absent while the RSVP data is not there. */
  rsvp?: GuestSheetRsvp | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `null` to add. */
  guest: GuestView | null;
  /** Pre-selected group when adding ("Aggiungi persona" from a group). */
  groupId?: string | null;
  groups: readonly GroupView[];
  /** LIVE tables: the table field exists only when there is at least one (AC16). */
  tables?: readonly TableView[];
  /** All the guests, for the duplicate warning. */
  guests: readonly GuestView[];
  partners: PartnerNames;
  onDelete: (guest: GuestView) => void;
  onStale: () => void;
}) {
  const returnFocusToOpener = useFocusReturn(open, []);
  /**
   * Focus goes back to the row that opened the sheet (DES-111): the opener if it is still the same
   * element, otherwise the row of the same person (rows are rebuilt after the refresh that follows
   * Salva), found by `data-guest-id`. Only a new person (no row yet) is left to Radix.
   */
  function onCloseAutoFocus(event: Event) {
    returnFocusToOpener(event);
    if (event.defaultPrevented || !guest) return;
    const row = [...document.querySelectorAll<HTMLElement>("button[data-guest-id]")].find(
      (b) => b.dataset["guestId"] === guest.id,
    );
    if (!row) return;
    event.preventDefault();
    row.focus();
  }
  const [form, setForm] = useState<Form>(() => initialForm(guest, groups, groupId, tables));
  const [errors, setErrors] = useState<GuestErrors & { group?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [pending, setPending] = useState(false);
  const [moreOpen, setMoreOpen] = useState(
    Boolean(guest && (guest.phone || guest.email || guest.notes)),
  );
  const groupTouched = useRef(false);
  const tableTouched = useRef(false);
  const firstRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  // The answer (AC4-AC6): written only when presence or preferences changed.
  const router = useRouter();
  const saved = rsvp?.response ?? null;
  const writable = Boolean(guest && rsvp?.canWrite && rsvp.writesReady);
  // A spouse (AC17): name, type, group, table, presence and deletion are locked by the database;
  // the sheet says so in place instead of offering what would fail. Read-only people see, not change.
  const spouse = guest ? isSpouse(guest) : false;
  const canEdit = canWrite;
  const [seatOpen, setSeatOpen] = useState(false);
  // "Viene a" (a spouse has none). "Solo al party" takes the person off the table, so the table
  // field and "Cambia posto" give way to the help text (DES-19).
  const partyField = partyReady && (guest ? canBePartyOnly(guest) : true);
  const partyOn = partyField && form.partyOnly;
  const { partyUndo, partyUndoNow } = useGuestActions();
  const [leaving, setLeaving] = useState<ConfirmRequest | null>(null);
  // Built from the person as loaded, BEFORE the save; the toast's Annulla replays it.
  const partyUndoRef = useRef<BulkPrevious | null>(null);
  // The answer of a spouse is always "Sì": the draft starts there, so only preferences can differ.
  const baseDraft = () => (spouse ? { ...draftOf(saved), status: "yes" as const } : draftOf(saved));
  const [draft, setDraft] = useState(baseDraft);
  const [responseConflict, setResponseConflict] = useState<{
    current: ResponseRow | null;
    resolve: (force: boolean) => void;
  } | null>(null);
  const responseChanged = writable && !sameResponse(draft, baseDraft());
  // What the first Salva wrote, so a retry after a failed answer writes only the answer.
  const guestDone = useRef<string | null>(null);
  const guestVersion = useRef(guest?.version ?? 0);
  // "Cambia posto" keeps the sheet open (REV-34): after it, the person as the refreshed list has them
  // gives the table field and the version to save against (the change is the user's own, not a conflict).
  const fresh = (guest && guests.find((g) => g.id === guest.id)) || guest;
  const seatDone = useRef(false);
  const freshTable = fresh && liveTableOf(fresh, tables)?.id;
  useEffect(() => {
    if (!seatDone.current || !fresh) return;
    seatDone.current = false;
    guestVersion.current = fresh.version;
    if (!tableTouched.current) setForm((f) => ({ ...f, tableId: freshTable ?? "" }));
  }, [fresh, freshTable]);
  useEffect(() => {
    if (formError) errorRef.current?.focus();
  }, [formError]);

  const set = <K extends keyof Form>(field: K, value: Form[K]) =>
    setForm((current) => ({ ...current, [field]: value }));

  const duplicates = findDuplicates(
    { firstName: form.firstName, lastName: orNull(form.lastName) },
    guests,
    guest?.id,
  );

  /** "Modifiche salvate."; with Annulla when the sign changed (>= 8 s). */
  function savedToast() {
    const entry = partyUndoRef.current;
    // Annulla only sits on a message that says what it undoes (the sign, the table and the seat).
    if (entry)
      partyUndo([entry], entry.party_only ? "Ora viene a tutto." : "Segnato solo al party.");
    else toast("Modifiche salvate.");
  }

  function finish(result: { ok: boolean; message?: string }) {
    if (result.ok) {
      savedToast();
      onOpenChange(false);
    } else if (result.message) {
      setFormError(result.message);
    }
  }

  const groupNames = new Map(groups.map((g) => [g.id, g.name]));
  const conflict = useConflict({
    labels: GUEST_FIELD_LABELS,
    formatValue: (field, value) =>
      formatConflictValue(field, value, {
        partnerA: partners.a,
        partnerB: partners.b,
        groups: groupNames,
        tables: new Map(tables.map((t) => [t.id, t.name])),
      }),
    partnerName: "Il tuo partner",
    onResolved: afterGuest,
    onCancel: () => {
      onOpenChange(false);
      onStale();
    },
  });

  function focusFirstError() {
    queueMicrotask(() =>
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
    );
  }

  async function submit(another: boolean, confirmed = false) {
    setFormError(null);
    // A spouse is written back exactly as stored: the database refuses any change of the name, and
    // "" against null would count as one.
    const values: GuestValues =
      guest && spouse
        ? {
            ...toValues(form),
            firstName: guest.firstName,
            lastName: guest.lastName,
            category: guest.category,
          }
        : toValues(form);
    const found: GuestErrors & { group?: string } = { ...validateGuest(values) };
    const groupError = groupChoiceError(form.group);
    if (groupError) found.group = groupError;
    setErrors(found);
    if (Object.keys(found).length > 0) {
      if (found.notes || found.phone || found.email) setMoreOpen(true);
      focusFirstError();
      return;
    }

    // Marking a seated person leaves the table: say who and from where, then save (AC2, BR3).
    const partyChanged =
      guest !== null && partyField && form.partyOnly !== (guest.partyOnly === true);
    const seatedAt =
      guest && partyChanged && form.partyOnly ? liveTableOf(fresh ?? guest, tables) : null;
    if (guest && seatedAt && !confirmed) {
      setLeaving({
        title: "Segni solo al party?",
        description: `${fullName(guest)} lascia il tavolo «${seatedAt.name}».`,
        confirmLabel: "Segna comunque",
        onConfirm: () => void submit(another, true),
      });
      return;
    }

    setPending(true);
    const resolved = await resolveGroup(form.group);
    if (!resolved.ok) {
      setPending(false);
      setFormError(resolved.message);
      return;
    }
    // The group that was just created stays chosen if the save fails.
    if (form.group.kind === "new" && resolved.groupId)
      set("group", { kind: "existing", id: resolved.groupId });

    if (!guest) {
      const added = await addGuestAction({
        guest: { ...values, ...(partyField && form.partyOnly ? { partyOnly: true } : {}) },
        groupId: resolved.groupId,
        ...(tables.length > 0 ? { tableId: partyOn ? null : form.tableId || null } : {}),
      });
      setPending(false);
      if (!added.ok) return setFormError(added.message);
      if (!another) {
        toast("Aggiunto.");
        onOpenChange(false);
        return;
      }
      setForm((current) => ({
        ...current,
        firstName: "",
        lastName: "",
        phone: "",
        email: "",
        notes: "",
      }));
      setMoreOpen(false);
      setAnnouncement(`${fullName(values)} aggiunto`);
      firstRef.current?.focus();
      return;
    }

    // REV-20: `witness` goes only when the box changed, so a plain edit of someone who is already a
    // witness, seated elsewhere, never pulls them to the wedding-party table.
    const witnessChanged = !spouse && form.witness !== (guest.witness === true);
    const signature = JSON.stringify([
      values,
      groupTouched.current ? resolved.groupId : undefined,
      tableTouched.current ? form.tableId : undefined,
      witnessChanged ? form.witness : undefined,
      partyChanged ? form.partyOnly : undefined,
    ]);
    // Anagrafica already saved by a Salva whose answer failed: write only the answer again.
    if (guestDone.current === signature) {
      await writeResponse(true);
      return;
    }
    // Nothing of the person changed (REV-70): no write, so no new version, audit row or false conflict.
    const base = initialForm(fresh ?? guest, groups, groupId, tables);
    const personChanged =
      witnessChanged ||
      partyChanged ||
      JSON.stringify([values, form.group, form.tableId]) !==
        JSON.stringify([
          spouse
            ? {
                ...toValues(base),
                firstName: guest.firstName,
                lastName: guest.lastName,
                category: guest.category,
              }
            : toValues(base),
          base.group,
          base.tableId,
        ]);
    if (!personChanged) {
      if (responseChanged) await writeResponse(false);
      else {
        setPending(false);
        finish({ ok: true });
      }
      return;
    }
    // The Annulla entry is built from the person as loaded, before the save (value, table, seat).
    const undoEntry = partyChanged ? partyUndoEntry(fresh ?? guest) : null;
    const send = async (version: number) => {
      const written = await updateGuestAction({
        guestId: guest.id,
        version,
        guest: values,
        ...(groupTouched.current ? { groupId: resolved.groupId } : {}),
        ...(tableTouched.current ? { tableId: form.tableId || null } : {}),
        ...(witnessChanged ? { witness: form.witness } : {}),
        ...(partyChanged ? { partyOnly: form.partyOnly } : {}),
      });
      if (written.ok) {
        guestVersion.current = written.data.version;
        guestDone.current = signature;
        partyUndoRef.current = undoEntry;
      }
      return written;
    };
    const mine = {
      ...values,
      groupId: groupTouched.current ? resolved.groupId : guest.groupId,
      tableId: tableTouched.current ? form.tableId || null : guest.tableId,
      ...(partyField ? { partyOnly: form.partyOnly } : {}),
    };
    const result = await send(guestVersion.current);
    setPending(false);
    if (conflict.handle(result, mine, send)) return;
    afterGuest(result);
  }

  /** The person was saved (or not): the answer follows, and only if it changed (DES-85). */
  function afterGuest(result: { ok: boolean; message?: string }) {
    if (result.ok && responseChanged) void writeResponse(true);
    else finish(result);
  }

  /** Writes the answer; its own conflict dialog opens only after the person's one is resolved. */
  async function writeResponse(afterGuestSaved: boolean) {
    if (!guest) return;
    const name = fullName(guest);
    let expected = saved?.updatedAt ?? null;
    setPending(true);
    for (;;) {
      const out = await setResponseAction({ guestId: guest.id, ...valuesOf(draft), expected });
      if (out.ok) {
        setPending(false);
        return answerSaved(out.data, name);
      }
      if (out.code === "conflict" && "current" in out) {
        // `ActionFailure` also has a string `code`, so the shape is stated here.
        const current = out.current as ResponseRow | null;
        setPending(false);
        const force = await new Promise<boolean>((resolve) =>
          setResponseConflict({ current, resolve }),
        );
        setResponseConflict(null);
        if (!force) {
          onOpenChange(false);
          onStale();
          return;
        }
        setPending(true);
        expected = current?.updated_at ?? null;
        continue;
      }
      setPending(false);
      return setFormError(afterGuestSaved ? PARTIAL(name) : out.message);
    }
  }

  function answerSaved(outcome: SetResponseOutcome, name: string) {
    const { previous, response } = outcome;
    const cleared =
      previous !== null && response?.status !== "yes" && hasStoredPreferences(previous);
    if (cleared && guest) {
      const items = restoreItemsOf([
        { id: guest.id, previous, token: response?.updated_at ?? null },
      ]);
      const entry = partyUndoRef.current;
      toast(
        `Modifiche salvate. Le preferenze di ${name} sono state cancellate.${entry ? " Annulla rimette anche «Viene a»." : ""}`,
        {
          duration: UNDO_TOAST_MS,
          action: {
            label: "Annulla",
            // One toast, one Annulla: the answer first, then the sign with its own outcome message.
            onClick: () =>
              void (async () => {
                await undoResponse(items, name);
                if (entry) await partyUndoNow([entry]);
              })(),
          },
        },
      );
    } else {
      savedToast();
    }
    onOpenChange(false);
  }

  async function undoResponse(items: ReturnType<typeof restoreItemsOf>, name: string) {
    const result = await restoreResponsesAction({ items });
    if (!result.ok) return void toast.error(result.message);
    if (result.data.restored === 0 && result.data.left > 0) return void toast.error(RESTORE_LEFT);
    toast(`Risposta di ${name} ripristinata.`);
    router.refresh();
  }

  return (
    <>
      <Sheet open={open} onOpenChange={(next) => (pending ? undefined : onOpenChange(next))}>
        <PanelContent
          className="max-h-[92dvh] overflow-y-auto"
          aria-describedby="guest-sheet-hint"
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <SheetHeader>
            <SheetTitle>{guest ? "Modifica l'invitato" : "Nuovo invitato"}</SheetTitle>
            <SheetDescription id="guest-sheet-hint" className="sr-only">
              Nome, tipo, lato, gruppo e altri dati dell&apos;invitato.
            </SheetDescription>
          </SheetHeader>

          <form
            ref={formRef}
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit(false);
            }}
          >
            {spouse ? (
              <p className="flex items-center gap-1 text-base font-semibold">
                <Heart aria-hidden className="size-4 shrink-0" />
                Sposi
              </p>
            ) : null}
            <Field label="Nome" error={errors.firstName} hint={spouse ? SPOUSE_NAME : undefined}>
              {(control) => (
                <Input
                  {...control}
                  ref={firstRef}
                  value={form.firstName}
                  maxLength={LIMITS.name}
                  required
                  aria-required="true"
                  autoComplete="off"
                  readOnly={spouse}
                  aria-readonly={spouse || undefined}
                  className={spouse ? READONLY : undefined}
                  onChange={(event) => set("firstName", event.target.value)}
                />
              )}
            </Field>
            {duplicates.length > 0 && form.firstName.trim() !== "" ? (
              <p role="status" className="text-foreground bg-muted rounded-md px-3 py-2 text-base">
                Hai già un {fullName(duplicates[0]!)}. Puoi salvare lo stesso.
              </p>
            ) : null}
            <Field label="Cognome" error={errors.lastName} hint={spouse ? SPOUSE_NAME : undefined}>
              {(control) => (
                <Input
                  {...control}
                  value={form.lastName}
                  maxLength={LIMITS.name}
                  autoComplete="off"
                  readOnly={spouse}
                  aria-readonly={spouse || undefined}
                  className={spouse ? READONLY : undefined}
                  onChange={(event) => set("lastName", event.target.value)}
                />
              )}
            </Field>

            <fieldset className="flex flex-col gap-2">
              <legend className="text-base leading-6 font-semibold">Tipo</legend>
              <div className="grid grid-cols-3 gap-2">
                {GUEST_CATEGORIES.map((value) => (
                  <label
                    key={value}
                    className="border-input has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:checked]:border-primary has-[:focus-visible]:ring-ring flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-2 text-center text-base has-[:focus-visible]:ring-2"
                  >
                    <input
                      type="radio"
                      name="category"
                      value={value}
                      checked={form.category === value}
                      disabled={spouse}
                      onChange={() => set("category", value)}
                      aria-describedby="category-hint"
                      className="sr-only"
                    />
                    {value === "infant" ? "Neonato" : CATEGORY_LABELS[value]}
                  </label>
                ))}
              </div>
              <p id="category-hint" className="text-muted-foreground text-sm">
                {spouse ? SPOUSE_TYPE : "Neonato: 0-2 anni, conta nel totale e occupa un posto."}
              </p>
            </fieldset>

            <Field label="Lato">
              {(control) => (
                <NativeSelect
                  {...control}
                  value={form.side}
                  onChange={(event) => set("side", event.target.value as GuestSide | "")}
                >
                  <option value="">Non indicato</option>
                  <option value="A">{partners.a}</option>
                  <option value="B">{partners.b}</option>
                  <option value="both">Entrambi</option>
                </NativeSelect>
              )}
            </Field>

            {partyField && canEdit ? (
              <div className="flex flex-col gap-2">
                <PartyField
                  value={form.partyOnly}
                  hintId="party-hint"
                  onChange={(party) => set("partyOnly", party)}
                />
                {partyOn && tables.length > 0 ? null : (
                  <p id="party-hint" className="text-muted-foreground text-sm">
                    {PARTY_HINT}
                  </p>
                )}
              </div>
            ) : partyField ? (
              <p className="text-base">Viene a: {form.partyOnly ? "solo al party" : "tutto"}</p>
            ) : null}

            {spouse ? (
              <p className="text-muted-foreground text-base">{SPOUSE_GROUP}</p>
            ) : (
              <GroupPicker
                groups={groups}
                value={form.group}
                error={errors.group}
                onChange={(group) => {
                  groupTouched.current = true;
                  set("group", group);
                }}
              />
            )}

            {spouse && tables.length > 0 ? (
              <p className="text-muted-foreground text-base">{SPOUSE_TABLE}</p>
            ) : null}
            {partyOn && tables.length > 0 ? (
              <p id="party-hint" className="text-muted-foreground text-base">
                {PARTY_HINT}
              </p>
            ) : null}
            {!spouse && tables.length > 0 && !partyOn ? (
              <Field label="Tavolo">
                {(control) => (
                  <NativeSelect
                    {...control}
                    value={form.tableId}
                    onChange={(event) => {
                      tableTouched.current = true;
                      set("tableId", event.target.value);
                    }}
                  >
                    <option value="">Senza tavolo</option>
                    {tables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </Field>
            ) : null}

            {guest && canEdit && tables.length > 0 && !partyOn ? (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={pending}
                  onClick={() => setSeatOpen(true)}
                >
                  Cambia posto
                </Button>
              </div>
            ) : null}

            {guest && guest.witness !== undefined ? (
              spouse ? (
                <p className="text-muted-foreground text-base">{SPOUSE_WITNESS}</p>
              ) : (
                <div className="flex min-h-11 items-center gap-3">
                  <Checkbox
                    id="guest-witness"
                    checked={form.witness}
                    disabled={!canEdit}
                    onCheckedChange={(checked) => set("witness", checked === true)}
                  />
                  <Label htmlFor="guest-witness" className="flex-1 py-2.5 text-base font-normal">
                    Testimone
                  </Label>
                </div>
              )
            ) : null}

            <div>
              <Button
                type="button"
                variant="ghost"
                aria-expanded={moreOpen}
                aria-controls="guest-more"
                onClick={() => setMoreOpen((current) => !current)}
              >
                {moreOpen ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
                Altri dati
              </Button>
              <div id="guest-more" hidden={!moreOpen} className="flex flex-col gap-4 pt-2">
                <Field label="Telefono" error={errors.phone}>
                  {(control) => (
                    <Input
                      {...control}
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      value={form.phone}
                      onChange={(event) => set("phone", event.target.value)}
                    />
                  )}
                </Field>
                <Field label="Email" error={errors.email}>
                  {(control) => (
                    <Input
                      {...control}
                      type="email"
                      inputMode="email"
                      autoComplete="off"
                      value={form.email}
                      onChange={(event) => set("email", event.target.value)}
                    />
                  )}
                </Field>
                <Field
                  label="Note"
                  error={errors.notes}
                  hint={`${form.notes.length} / ${LIMITS.notes}`}
                >
                  {(control) => (
                    <Textarea
                      {...control}
                      value={form.notes}
                      onChange={(event) => set("notes", event.target.value)}
                    />
                  )}
                </Field>
              </div>
            </div>

            {guest && rsvp && writable ? (
              <fieldset className="border-border flex flex-col gap-3 rounded-md border p-3">
                <legend className="px-1 text-base font-semibold">Presenza</legend>
                {spouse ? (
                  <>
                    <p className="flex items-center gap-1 text-base">
                      <Check aria-hidden className="size-4 shrink-0" />
                      Sì
                    </p>
                    <p className="text-muted-foreground text-base">{SPOUSE_PRESENCE}</p>
                  </>
                ) : null}
                {/* For a spouse only the preferences are left: the three answers are hidden. */}
                <div className={`flex flex-col gap-3 ${spouse ? "[&>.grid]:hidden" : ""}`}>
                  <ResponseFields
                    draft={draft}
                    onChange={setDraft}
                    warning={
                      draft.status !== "yes" && hasPreferences(saved)
                        ? `Le preferenze di ${fullName(guest)} verranno cancellate.`
                        : null
                    }
                  />
                </div>
                {saved ? (
                  <p className="text-muted-foreground text-sm">{lastAnswer(saved)}</p>
                ) : null}
                <InviteRow rsvp={rsvp} />
              </fieldset>
            ) : guest && rsvp ? (
              <PresenceSection rsvp={rsvp} spouse={spouse} />
            ) : null}

            {formError ? (
              <p
                ref={errorRef}
                tabIndex={-1}
                role="alert"
                className="text-destructive text-base outline-none"
              >
                {formError}
              </p>
            ) : null}
            <p role="status" className="sr-only">
              {announcement}
            </p>

            <SheetFooter>
              <Button type="submit" disabled={pending}>
                {pending ? "Un attimo…" : "Salva"}
              </Button>
              {!guest ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => void submit(true)}
                >
                  Salva e aggiungi un altro
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => onOpenChange(false)}
              >
                Annulla
              </Button>
              {guest && !spouse ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  className="text-destructive"
                  onClick={() => onDelete(guest)}
                >
                  <Trash2 aria-hidden />
                  Elimina
                </Button>
              ) : null}
              {guest && spouse ? (
                <p className="text-muted-foreground text-base">{SPOUSE_DELETE}</p>
              ) : null}
            </SheetFooter>
          </form>
        </PanelContent>
      </Sheet>
      {conflict.dialog}
      <ConfirmDialog request={leaving} onClose={() => setLeaving(null)} />
      {seatOpen && guest ? (
        <ChangeSeatDialog
          key={guest.id}
          guest={fresh ?? guest}
          tables={tables}
          guests={guests}
          onClose={() => setSeatOpen(false)}
          onDone={() => {
            // The sheet stays open with what was typed (REV-34); its toast is clickable over it.
            seatDone.current = true;
            setSeatOpen(false);
          }}
          onStale={onStale}
        />
      ) : null}
      {responseConflict ? (
        <ResponseConflict
          current={responseConflict.current}
          mine={draft}
          onForceSave={() => responseConflict.resolve(true)}
          onCancel={() => responseConflict.resolve(false)}
        />
      ) : null}
    </>
  );
}
