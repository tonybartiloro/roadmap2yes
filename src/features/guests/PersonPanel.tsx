"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABELS, isSpouse } from "@/domain/guests";
import { DIET_OPTIONS } from "@/features/rsvp/constants";
import { draftOf } from "@/features/rsvp/ResponseFields";
import {
  restoreItemsOf,
  type Presence,
  type PresenceStatus,
  type ResponseRow,
} from "@/features/rsvp/view";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";
import type { GuestView } from "./data";
import { GuestInvite } from "./GuestInvite";
import { PRESENCE_VIEW, StateText } from "./GuestRow";
import type { GuestSheetRsvp } from "./GuestSheet";
import { ConfirmDialog, type ConfirmRequest } from "./RecentlyDeleted";
import { useSetResponse } from "./use-set-response";
import {
  fullName,
  initials,
  lastAnswer,
  sideText,
  SPOUSE_PRESENCE,
  type PartnerNames,
} from "./view";

/** The heading that names the column. */
export const PERSON_TITLE_ID = "person-name";

const CHOICES = ["yes", "no", "pending"] as const;
const DIET_LABELS = new Map<string, string>(DIET_OPTIONS.map((o) => [o.value, o.label]));

/** One touch writes the answer; the toast takes it back. */
function PresenceChoice({ person, rsvp }: { person: GuestView; rsvp: GuestSheetRsvp }) {
  const router = useRouter();
  const answer = useSetResponse({ onStale: () => router.refresh() });
  const stored = rsvp.response?.updatedAt ?? null;
  // shown until the screen has read the new answer
  const [written, setWritten] = useState<{
    base: string | null;
    status: Presence;
    row: ResponseRow | null;
  } | null>(null);
  const [leaving, setLeaving] = useState<ConfirmRequest | null>(null);
  const fresh = written && written.base === stored ? written : null;
  const shown = fresh?.status ?? rsvp.presence;
  const name = fullName(person);

  async function write(status: PresenceStatus | null) {
    const base = stored;
    const draft = { ...draftOf(rsvp.response), status };
    setWritten({ base, status: status ?? "pending", row: fresh?.row ?? null });
    const out = await answer.save(person, draft, fresh ? (fresh.row?.updated_at ?? null) : stored);
    if (!out.ok) {
      setWritten(null);
      if (out.message !== null) toast.error(out.message);
      return;
    }
    const { previous, response } = out.outcome;
    setWritten({ base, status: status ?? "pending", row: response });
    const items = restoreItemsOf([
      { id: person.id, previous, token: response?.updated_at ?? null },
    ]);
    toast("Presenza salvata.", {
      duration: UNDO_TOAST_MS,
      action: {
        label: "Annulla",
        onClick: () => {
          setWritten(null);
          void answer.undo(items, name);
        },
      },
    });
    router.refresh();
  }

  function choose(next: string) {
    const status = next === "yes" || next === "no" ? next : null;
    const prefs = fresh
      ? fresh.row && (fresh.row.diet.length > 0 || fresh.row.diet_note)
      : rsvp.response && (rsvp.response.diet.length > 0 || rsvp.response.dietNote);
    if (shown === "yes" && status !== "yes" && prefs) {
      setLeaving({
        title: "Cambi la presenza?",
        description: `Le preferenze di ${name} verranno cancellate.`,
        confirmLabel: "Cambia",
        onConfirm: () => void write(status),
      });
    } else void write(status);
  }

  return (
    <>
      <RadioGroupPrimitive.Root
        aria-label={`Presenza di ${name}`}
        value={shown}
        onValueChange={choose}
        disabled={answer.pending}
        className="bg-muted grid grid-cols-3 gap-1 rounded-[16px] p-1"
      >
        {CHOICES.map((key) => (
          <RadioGroupPrimitive.Item
            key={key}
            value={key}
            className={cn(
              "focus-visible:ring-ring data-[state=checked]:bg-card data-[state=checked]:shadow-card min-h-11 rounded-[12px] px-1 text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none forced-colors:data-[state=checked]:border-2",
              shown === key ? PRESENCE_VIEW[key].word : "text-muted-foreground",
            )}
          >
            {PRESENCE_VIEW[key].text}
          </RadioGroupPrimitive.Item>
        ))}
      </RadioGroupPrimitive.Root>
      <ConfirmDialog request={leaving} onClose={() => setLeaving(null)} />
      {answer.dialog}
    </>
  );
}

/**
 * The person chosen in the list, in the right column (design §3): read only, but for "Presenza".
 * "Modifica" opens the sheet of today.
 */
export function PersonPanel({
  person,
  rsvp,
  partners,
  groupName,
  tableText,
  withParty,
  canWrite,
  onEdit,
  onDelete,
}: {
  person: GuestView;
  rsvp: GuestSheetRsvp | null;
  partners: PartnerNames;
  groupName: string | null;
  /** "Tavolo 2, posto 3" or "Senza tavolo"; `null` without tables. */
  tableText: string | null;
  /** The database has "Viene a". */
  withParty: boolean;
  canWrite: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const name = fullName(person);
  const spouse = isSpouse(person);
  const role = spouse ? "Sposi" : person.witness ? "Testimone" : null;
  const response = rsvp?.response ?? null;
  const diet =
    rsvp?.presence === "yes" && response
      ? [...response.diet.map((d) => DIET_LABELS.get(d) ?? d), response.dietNote ?? ""]
          .filter(Boolean)
          .join(", ")
      : "";
  const details: [string, string | null | undefined][] = [
    ["Tipo", CATEGORY_LABELS[person.category]],
    ["Lato", sideText(person.side, partners)],
    ["Tavolo", tableText],
    [
      "Viene a",
      withParty ? (person.partyOnly === true ? "Solo al party" : "Matrimonio e party") : null,
    ],
    ["Telefono", person.phone],
    ["Email", person.email],
    ["Dieta", diet],
    ["Note", person.notes],
  ];
  const writable = Boolean(rsvp?.canWrite && rsvp.writesReady && !spouse);
  return (
    <div className="bg-card shadow-card flex flex-col gap-4 rounded-[24px] p-5">
      <div className="flex items-center gap-3">
        <Avatar text={initials(person)} className="size-16 text-xl" />
        <div className="min-w-0">
          <h2
            id={PERSON_TITLE_ID}
            tabIndex={-1}
            className="font-heading text-2xl font-semibold [overflow-wrap:anywhere] outline-none"
          >
            {name}
          </h2>
          {groupName || role ? (
            <p className="text-muted-foreground text-sm break-words">
              {[groupName, role].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>
      </div>
      {rsvp ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-semibold">Presenza</p>
          {writable ? (
            <PresenceChoice person={person} rsvp={rsvp} />
          ) : (
            <StateText tone={rsvp.presence} text={PRESENCE_VIEW[rsvp.presence].text} />
          )}
          {spouse ? <p className="text-muted-foreground text-sm">{SPOUSE_PRESENCE}</p> : null}
          {response ? (
            <p className="text-muted-foreground text-sm">{lastAnswer(response)}</p>
          ) : null}
        </div>
      ) : null}
      <dl className="grid grid-cols-[112px_minmax(0,1fr)] gap-y-2 text-base">
        {details.map(([term, value]) =>
          value ? (
            <div key={term} className="contents">
              <dt className="text-muted-foreground">{term}</dt>
              <dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {canWrite ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={onEdit}>
            <Pencil aria-hidden />
            Modifica
          </Button>
          {spouse ? null : (
            <Button type="button" variant="ghost" className="text-destructive" onClick={onDelete}>
              <Trash2 aria-hidden />
              Elimina
            </Button>
          )}
        </div>
      ) : null}
      {rsvp && !spouse && (rsvp.invite || rsvp.email) ? (
        <div className="border-border flex flex-col gap-2 border-t pt-4">
          <h3 className="font-semibold">Il suo invito</h3>
          <GuestInvite rsvp={rsvp} titled />
        </div>
      ) : null}
      <button
        type="button"
        className="text-primary focus-visible:ring-ring sr-only rounded-md text-sm font-semibold focus-visible:not-sr-only focus-visible:min-h-11 focus-visible:ring-2"
        onClick={() =>
          document.querySelector<HTMLElement>(`button[data-guest-id="${person.id}"]`)?.focus()
        }
      >
        Torna alla lista
      </button>
    </div>
  );
}
