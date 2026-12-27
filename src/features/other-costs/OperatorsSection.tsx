"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { canAddOperator, limitText, validateRole } from "@/domain/other-costs";
import { useWrites } from "@/components/use-writes";
import { useWatching } from "@/components/use-watching";
import { isReadingAgain } from "@/components/return-read";
import { useConflict } from "@/features/budget/use-conflict";
import {
  addOperatorAction,
  deleteOperatorAction,
  restoreOperatorAction,
  updateOperatorAction,
} from "./actions";
import { ROLE_SUGGESTIONS, roleError } from "./sheet-form";
import type { OperatorItem, VersionedResult } from "./types";

/** One row of the list: a saved operator (`id`, `version`) or a role still pending in a new cost. */
interface Item {
  key: string;
  role: string;
  id?: string;
  version?: number;
}

/** Focus an element once the list has re-rendered (the element may not exist yet). */
function focusLater(id: string | null) {
  if (id) setTimeout(() => document.getElementById(id)?.focus(), 0);
}

/** How long "Annulla" stays in the section (longer than a toast: it is read and reached by keyboard). */
const UNDO_MS = 8000;

/** The operator just deleted, as "Annulla" needs it. */
interface Undo {
  id: string;
  role: string;
  version: number;
}

type Mode = { kind: "add" } | { kind: "edit"; key: string; version?: number | undefined } | null;

/**
 * The operators of one supplier (DES-P6..P11). On a saved cost every action saves at once (own,
 * versioned actions, delete with "Annulla"); on a new cost (`costId` null) the roles stay in the sheet
 * (`draft`) and are saved with the cost. It is not a `<form>`: it lives inside the cost's form, so
 * Enter commits the field here and never submits the cost.
 */
export function OperatorsSection({
  costId,
  operators,
  draft,
  onDraftChange,
  limit,
  optional,
  canWrite,
  partnerName,
  onStale,
}: {
  /** `null` = the cost is not saved yet. */
  costId: string | null;
  /** The live operators of this cost (saved costs). */
  operators: readonly OperatorItem[];
  /** The roles pending in a new cost's sheet. */
  draft: readonly string[];
  onDraftChange: (roles: string[]) => void;
  /** `limitCount`: the live operators of the wedding, optional costs included. */
  limit: number;
  /** The cost is "Solo se lo vuoi": its operators are not counted. */
  optional: boolean;
  /** `false` = read-only: the list in text, no buttons. */
  canWrite: boolean;
  partnerName: string;
  /** Conflict cancelled: the other version must be reloaded. */
  onStale: () => void;
}) {
  const uid = useId();
  const { ask } = useWrites();
  const watching = useWatching();
  const saved = costId !== null;
  const [mode, setMode] = useState<Mode>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<Undo | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(undoTimer.current), []);

  const addId = `${uid}-add`;
  const rowId = (key: string) => `${uid}-row-${key}`;
  const editId = (key: string) => `${uid}-edit-${key}`;

  const items: Item[] = saved
    ? operators.map((o) => ({ key: o.id, id: o.id, version: o.version, role: o.role }))
    : draft.map((role, i) => ({ key: `d${i}`, role }));

  const pendingCount = saved ? 0 : draft.length;
  const canAdd = canAddOperator(limit, pendingCount);
  const limitReason = `${limitText(limit + pendingCount)} Elimina un operatore per aggiungerne altri.`;

  const conflict = useConflict({
    labels: { role: "Ruolo" },
    formatValue: (_field, value) => (typeof value === "string" && value !== "" ? value : "—"),
    partnerName,
    onResolved: (result) => finishEdit(result),
    onCancel: () => {
      closeEditor(null);
      onStale();
    },
  });

  function closeEditor(focus: string | null) {
    setMode(null);
    setText("");
    setError(null);
    focusLater(focus);
  }

  function openAdd() {
    if (!canAdd || busy) return;
    setNotice(null);
    setUndo(null);
    setText("");
    setError(null);
    setMode({ kind: "add" });
  }

  function openEdit(item: Item) {
    setNotice(null);
    setUndo(null);
    setText(item.role);
    setError(null);
    // as `useAsOpened`: opened while the app reads the page again, the version shown is the one to send
    setMode({ kind: "edit", key: item.key, version: isReadingAgain() ? item.version : undefined });
  }

  async function commitAdd() {
    if (busy) return;
    const check = validateRole(text);
    if (!check.ok) return setError(roleError(text));
    const { role } = check;
    if (!saved) onDraftChange([...draft, role]);
    else {
      setBusy(true);
      const result = await ask(
        `l'aggiunta di «${role}»`,
        () => addOperatorAction({ costId, role }),
        watching,
      );
      setBusy(false);
      if (!result.ok) return setError(result.message);
    }
    // Clear first: the same text twice in a row would not be announced again.
    setStatus("");
    setTimeout(() => setStatus(`Aggiunto: ${role}.`), 0);
    closeEditor(addId);
  }

  function finishEdit(result: VersionedResult) {
    if (!result.ok) return setError(result.message);
    const key = mode?.kind === "edit" ? mode.key : null;
    closeEditor(key ? editId(key) : addId);
  }

  async function commitEdit(item: Item) {
    if (busy) return;
    const check = validateRole(text);
    if (!check.ok) return setError(roleError(text));
    const { role } = check;
    if (role === item.role) return closeEditor(editId(item.key));
    if (!saved) {
      onDraftChange(draft.map((r, i) => (`d${i}` === item.key ? role : r)));
      return closeEditor(editId(item.key));
    }
    const send = (version: number): Promise<VersionedResult> =>
      ask(
        `la modifica di «${item.role}»`,
        () => updateOperatorAction({ id: item.id, version, role }),
        watching,
      );
    // once written, the list is followed again (after a conflict or a lost answer)
    const opened = mode?.kind === "edit" ? mode.version : undefined;
    if (mode?.kind === "edit") setMode({ kind: "edit", key: mode.key });
    setBusy(true);
    const result = await send(opened ?? item.version ?? 0);
    setBusy(false);
    if (conflict.handle(result, { role }, send, `questo elemento («${item.role}»)`)) return;
    finishEdit(result);
  }

  async function restore(gone: Undo) {
    if (busy) return;
    setBusy(true);
    const restored = await ask(
      `l'aggiunta di «${gone.role}»`,
      () => restoreOperatorAction({ id: gone.id, version: gone.version }),
      watching,
    );
    setBusy(false);
    setUndo(null);
    if (!restored.ok) return setNotice(restored.message);
    setStatus("");
    setTimeout(() => setStatus(`Rimesso al suo posto: ${gone.role}.`), 0);
  }

  async function remove(item: Item, index: number) {
    if (busy) return;
    setNotice(null);
    setUndo(null);
    const next = items[index + 1];
    // A pending row's successor takes its key (`d{index}`) once the list shrinks.
    const after = next ? rowId(saved ? next.key : `d${index}`) : addId;
    if (!saved) {
      focusLater(after);
      return onDraftChange(draft.filter((_, i) => i !== index));
    }
    setBusy(true);
    const result = await ask(
      `la rimozione di «${item.role}»`,
      () => deleteOperatorAction({ id: item.id, version: item.version }),
      watching,
    );
    setBusy(false);
    if (!result.ok) return setNotice(result.message);
    // The undo lives in the sheet: a toast sits under the modal and cannot be clicked (DES-V1).
    setUndo({ id: item.id ?? "", role: item.role, version: result.data.version });
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS);
    // The next row (or "Aggiungi un operatore") is already there: no need to wait for the refresh.
    document.getElementById(after)?.focus();
  }

  const titleId = `${uid}-title`;
  const reasonId = `${uid}-limit`;
  const roleListId = `${uid}-roles`;
  const fieldId = `${uid}-role`;

  const editor = (label: string, onCommit: () => void) => (
    <div className="flex min-w-0 flex-col gap-2">
      <datalist id={roleListId}>
        {ROLE_SUGGESTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={fieldId}>Ruolo</Label>
        <Input
          id={fieldId}
          list={roleListId}
          value={text}
          autoComplete="off"
          autoFocus
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fieldId}-error ${fieldId}-hint` : `${fieldId}-hint`}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            onCommit();
          }}
        />
        <p id={`${fieldId}-hint`} className="text-muted-foreground text-sm">
          Il ruolo, non il nome della persona.
        </p>
        {error ? (
          <p id={`${fieldId}-error`} role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11" disabled={busy} onClick={onCommit}>
          {busy ? "Un attimo…" : label}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={() => closeEditor(mode?.kind === "edit" ? editId(mode.key) : addId)}
        >
          Annulla
        </Button>
      </div>
    </div>
  );

  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-2">
      <h3 id={titleId} className="text-base leading-6 font-semibold">
        Operatori
      </h3>
      <p className="text-muted-foreground text-sm">
        Fotografo, DJ e altri che il fornitore porta. Non sono invitati.
      </p>
      {canWrite ? (
        <p className="text-muted-foreground text-sm">
          {saved
            ? "Gli operatori si salvano subito, senza «Salva»."
            : "Si salvano insieme al costo."}
        </p>
      ) : null}
      {optional ? (
        <p className="text-muted-foreground text-sm">
          Questi operatori non vengono contati nelle location finché il costo è facoltativo.
        </p>
      ) : null}

      {items.length === 0 && mode?.kind !== "add" ? <p>Nessun operatore.</p> : null}
      {items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {items.map((item, index) => (
            <li
              key={item.key}
              id={rowId(item.key)}
              tabIndex={-1}
              className="flex min-w-0 flex-col gap-2 focus-visible:outline-none sm:flex-row sm:items-center sm:justify-between"
            >
              {mode?.kind === "edit" && mode.key === item.key ? (
                editor("Salva", () => void commitEdit(item))
              ) : (
                <>
                  <span className="min-w-0 break-words">{item.role}</span>
                  {canWrite ? (
                    <span className="flex gap-2">
                      <Button
                        id={editId(item.key)}
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={busy}
                        aria-label={`Modifica ${item.role}`}
                        onClick={() => openEdit(item)}
                      >
                        Modifica
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={busy}
                        aria-label={`Elimina ${item.role}`}
                        onClick={() => void remove(item, index)}
                      >
                        Elimina
                      </Button>
                    </span>
                  ) : null}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {undo ? (
        <div
          role="status"
          className="bg-muted flex min-w-0 flex-wrap items-center gap-2 rounded-md p-2"
        >
          <span className="min-w-0 break-words">Operatore eliminato: {undo.role}.</span>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy}
            onClick={() => void restore(undo)}
          >
            Annulla
          </Button>
        </div>
      ) : null}

      {notice ? (
        <p role="alert" className="text-destructive text-base">
          {notice}
        </p>
      ) : null}

      {canWrite && mode?.kind === "add" ? editor("Aggiungi", () => void commitAdd()) : null}
      {canWrite && mode?.kind !== "add" ? (
        <>
          <Button
            id={addId}
            type="button"
            variant="outline"
            className="min-h-11 self-start aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            aria-disabled={canAdd ? undefined : true}
            aria-describedby={canAdd ? undefined : reasonId}
            onClick={openAdd}
          >
            <Plus aria-hidden className="size-4" />
            Aggiungi un operatore
          </Button>
          {canAdd ? null : (
            <p id={reasonId} className="text-muted-foreground text-sm">
              {limitReason}
            </p>
          )}
        </>
      ) : null}
      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
      {conflict.dialog}
    </section>
  );
}
