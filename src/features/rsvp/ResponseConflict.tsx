"use client";

import { ConflictDialog } from "@/components/ConflictDialog";
import { DIET_OPTIONS } from "./constants";
import { PRESENCE_CHOICES, type ResponseDraft, valuesOf } from "./ResponseFields";
import type { ResponseRow } from "./view";

const LABELS = { presence: "Presenza", preferences: "Preferenze" } as const;
const DIET_LABELS = new Map<string, string>(DIET_OPTIONS.map((o) => [o.value, o.label]));

interface Shown {
  presence: string;
  preferences: string;
}

function show(value: {
  status: "yes" | "no" | null;
  diet: readonly string[];
  dietNote: string | null;
}): Shown {
  const prefs = [...value.diet.map((d) => DIET_LABELS.get(d) ?? d), value.dietNote ?? ""].filter(
    Boolean,
  );
  return {
    presence: PRESENCE_CHOICES.find((c) => c.value === value.status)?.label ?? "In attesa",
    preferences: prefs.length > 0 ? prefs.join(", ") : "Nessuna",
  };
}

/**
 * The answer was changed since it was read (AC5). The dialog of FEAT-2026-001 AC40 with the rows
 * "Presenza" and "Preferenze" (saved against yours), compared on the WHOLE answer. The header is
 * "L'invitato" when the stored answer came from the guest, "Il tuo partner" otherwise (also when
 * the row is gone). "Salva comunque" is the caller's: it writes again with the current token.
 */
export function ResponseConflict({
  current,
  mine,
  saving = false,
  subject,
  onForceSave,
  onCancel,
}: {
  current: ResponseRow | null;
  mine: ResponseDraft;
  saving?: boolean;
  /** What the title says was changed, when the person has to be named. */
  subject?: string;
  onForceSave: () => void;
  onCancel: () => void;
}) {
  const changedAt = current ? new Date(current.updated_at) : new Date();
  return (
    <ConflictDialog
      open
      partnerName={current?.source === "guest" ? "L'invitato" : "Il tuo partner"}
      changedAt={Number.isNaN(changedAt.getTime()) ? new Date() : changedAt}
      labels={LABELS}
      mine={{ ...show(valuesOf(mine)) }}
      theirs={{
        ...show(
          current
            ? { status: current.status, diet: current.diet, dietNote: current.diet_note }
            : { status: null, diet: [], dietNote: null },
        ),
      }}
      saving={saving}
      {...(subject ? { subject } : {})}
      onForceSave={onForceSave}
      onCancel={onCancel}
    />
  );
}
