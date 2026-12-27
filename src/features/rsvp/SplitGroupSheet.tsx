"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { readAgain } from "@/components/lost-write";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { NativeSelect } from "@/features/decisions/form-bits";
import type { GuestView } from "@/features/guests/data";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useAsOpened } from "@/components/use-as-opened";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { setNameOrderAction, setSplitAction } from "./actions";
import { changeImpactText } from "./GroupModeDialog";
import { originFor, type GroupDivision, type ModeImpact, type SplitItem } from "./division";
import { moveName, MoveButtons, personMoves } from "./NameOrder";
import { fullName, type RsvpLink, type RsvpSplit } from "./view";

/** One invitation of the draft. `id` null = new; `fresh` = a person added after, on their own. */
interface Card {
  key: string;
  id: string | null;
  ids: string[];
  fresh: boolean;
}

const ALONE_NOTE = "Ha un invito tutto suo.";
const EMPTY_HINT = "Un invito è senza persone: toglilo o spostaci qualcuno.";
const AFTER = "La tua divisione è ancora qui: controllala e salva di nuovo.";

let counter = 0;
const nextKey = () => `card-${++counter}`;

/** The first draft: what is saved, then every person not in an invitation (design §2.7). */
function initialCards(division: GroupDivision): Card[] {
  const saved: Card[] = division.invitations.map((s) => ({
    key: s.id,
    id: s.id,
    ids: [...s.guestIds],
    fresh: false,
  }));
  if (division.alone.length === 0) return saved;
  // Nothing saved yet: one invitation with everybody, to split from there. Otherwise each person
  // who is not in one gets a card of their own, marked as new.
  if (saved.length === 0)
    return [{ key: nextKey(), id: null, ids: [...division.alone], fresh: false }];
  return [
    ...saved,
    ...division.alone.map((id) => ({ key: nextKey(), id: null, ids: [id], fresh: true })),
  ];
}

/**
 * "Dividi il gruppo" (design §2.7): one card per invitation, every person in exactly one. "Sposta in"
 * moves a person (a list, no dragging), "Sposta su / giù" orders the names, "Togli" removes an
 * invitation left empty (after confirmation when it already existed). Saving asks first when links
 * already sent would stop (`impactOf`). The draft lives here: a partner who wrote first is said in
 * words, the page reloads and the draft stays, to be checked and saved again. `people` are the live
 * members in the order of the names.
 */
export function SplitGroupSheet({
  groupId,
  groupName,
  version: liveVersion,
  people,
  division,
  links,
  impactOf,
  onOpenChange,
}: {
  groupId: string;
  groupName: string;
  version: number;
  people: readonly GuestView[];
  division: GroupDivision;
  links: readonly RsvpLink[];
  impactOf: (items: SplitItem[]) => ModeImpact & { changed?: number };
  onOpenChange: (open: boolean) => void;
}) {
  const [version, follow] = useAsOpened(liveVersion);
  const router = useRouter();
  const returnFocus = useFocusReturn(true, [`Azioni del gruppo ${groupName}`]);
  const [cards, setCards] = useState<Card[]>(() => initialCards(division));
  const [peopleKey, setPeopleKey] = useState(people.map((p) => p.id).join(","));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [confirmSave, setConfirmSave] = useState<(ModeImpact & { changed?: number }) | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  // The division is saved but its order is not: only the order is tried again.
  const [retryOrder, setRetryOrder] = useState<readonly RsvpSplit[] | null>(null);
  const signature = (list: readonly Card[]) => list.map((c) => c.ids.join()).join("|");
  const [startedWith] = useState(() => signature(cards));
  // Once the division is saved there is nothing to lose by closing (only the order is left to retry).
  const dirty = signature(cards) !== startedWith && retryOrder === null;
  /** Closing with unsaved changes asks first. */
  const tryClose = () => (dirty ? setDiscarding(true) : onOpenChange(false));
  const focusId = useRef<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  const byId = new Map(people.map((p) => [p.id, p]));
  const rank = new Map(people.map((p, i) => [p.id, i]));
  const nameOf = (id: string) => (byId.has(id) ? fullName(byId.get(id)!) : "");

  // A reload brought other people (a partner added or removed somebody): the draft follows, nothing else moves.
  const nowKey = people.map((p) => p.id).join(",");
  if (nowKey !== peopleKey) {
    setPeopleKey(nowKey);
    const placed = new Set(cards.flatMap((c) => c.ids));
    const added = people.filter((p) => !placed.has(p.id)).map((p) => p.id);
    setCards([
      ...cards.map((c) => ({ ...c, ids: c.ids.filter((id) => byId.has(id)) })),
      ...added.map((id) => ({ key: nextKey(), id: null, ids: [id], fresh: true })),
    ]);
  }

  // After "Sposta in" the person's list is in another card: the focus follows it.
  useEffect(() => {
    if (!focusId.current) return;
    document.getElementById(`split-move-${focusId.current}`)?.focus();
    focusId.current = null;
  });

  const label = (card: Card) => `Invito ${cards.indexOf(card) + 1}`;
  const empty = cards.some((c) => c.ids.length === 0);

  // `people` come in the order of the server (`people_order`): a person joining a card takes the place
  // that order gives, so nothing has to be saved apart for people nobody moved.
  function place(ids: readonly string[], id: string): string[] {
    const at = ids.findIndex((other) => (rank.get(other) ?? 0) > (rank.get(id) ?? 0));
    return at < 0 ? [...ids, id] : [...ids.slice(0, at), id, ...ids.slice(at)];
  }

  function moveTo(id: string, toKey: string) {
    const target = cards.find((c) => c.key === toKey);
    if (!target || target.ids.includes(id)) return;
    setCards(
      cards.map((c) =>
        c.key === toKey
          ? { ...c, ids: place(c.ids, id), fresh: false }
          : { ...c, ids: c.ids.filter((x) => x !== id) },
      ),
    );
    setStatus(`${nameOf(id)} è ora in ${label(target)}.`);
    focusId.current = id;
  }

  function reorder(card: Card, id: string, direction: -1 | 1) {
    const next = moveName(card.ids, id, direction);
    if (!next) return;
    setCards(cards.map((c) => (c.key === card.key ? { ...c, ids: next } : c)));
    setStatus(`${nameOf(id)} è ora al posto ${next.indexOf(id) + 1} di ${next.length}.`);
  }

  function add() {
    const card: Card = { key: nextKey(), id: null, ids: [], fresh: false };
    setCards([...cards, card]);
    setStatus(`Aggiunto l'invito ${cards.length + 1}.`);
    queueMicrotask(() => document.getElementById(`split-${card.key}`)?.focus());
  }

  function remove(key: string) {
    setCards(cards.filter((c) => c.key !== key));
    setRemoving(null);
    setStatus("Invito tolto.");
    queueMicrotask(() => addRef.current?.focus());
  }

  const items = (): SplitItem[] =>
    cards
      .filter((c) => c.ids.length > 0)
      .map((c) => ({
        id: c.id,
        // an invitation that exists keeps the link it has; a new one may take over a person's own link
        originGuestId: c.id === null ? originFor(c.ids, division, { links: [...links] }) : null,
        guestIds: c.ids,
      }));

  function save() {
    const impact = impactOf(items());
    if (impact.stop > 0 || (impact.changed ?? 0) > 0) setConfirmSave(impact);
    else void commit();
  }

  async function commit() {
    setConfirmSave(null);
    setError(null);
    follow();
    setBusy(true);
    let result: Awaited<ReturnType<typeof setSplitAction>>;
    try {
      result = await setSplitAction({ groupId, version, mode: "custom", splits: items() });
    } catch {
      setBusy(false);
      setError("Non sono riuscito a salvare la divisione. Controlla la connessione e riprova.");
      return;
    }
    if (!result.ok) {
      setBusy(false);
      setError(result.code === "group_changed" ? `${result.message} ${AFTER}` : result.message);
      router.refresh();
      return;
    }
    await saveOrder(result.data.splits);
  }

  /**
   * The names were ordered here: the order of an invitation is saved apart, as the server now has it.
   * The division is already saved when this runs: a failure (even a thrown one) says so and offers
   * "Riprova" for the order only; `busy` always ends.
   */
  async function saveOrder(saved: readonly RsvpSplit[]) {
    setBusy(true);
    setError(null);
    setRetryOrder(null);
    let failure: string | null = null;
    let noAnswer = false;
    try {
      for (const card of cards) {
        const split = saved.find((s) => card.ids.length > 1 && s.guestIds.includes(card.ids[0]!));
        if (!split || split.guestIds.join() === card.ids.join()) continue;
        if (split.guestIds.length !== card.ids.length) continue;
        const done = await setNameOrderAction({ expected: split.guestIds, order: card.ids });
        if (!done.ok) failure = done.message;
      }
    } catch {
      failure = "Controlla la connessione.";
      noAnswer = true;
    } finally {
      setBusy(false);
    }
    if (failure) {
      setError(`La divisione è salvata, ma l'ordine dei nomi no. ${failure}`);
      setRetryOrder(saved);
      if (noAnswer) readAgain(() => router.refresh());
      else router.refresh();
      return;
    }
    toast("Divisione salvata.");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <>
      <Sheet
        open
        onOpenChange={(next) => (busy ? undefined : next ? onOpenChange(next) : tryClose())}
      >
        <PanelContent
          ref={contentRef}
          className="overflow-y-auto"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            contentRef.current?.querySelector<HTMLElement>("select")?.focus();
          }}
          onCloseAutoFocus={returnFocus}
        >
          <SheetHeader>
            <SheetTitle>Dividi il gruppo</SheetTitle>
            <SheetDescription>
              Ogni persona è in un solo invito. Ogni invito ha il suo link.
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-4">
            {cards.map((card) => (
              <section
                key={card.key}
                aria-labelledby={`split-${card.key}`}
                className="bg-card shadow-card dark:border-border flex flex-col gap-2 rounded-lg p-3 dark:border"
              >
                <div className="flex min-h-11 items-center justify-between gap-2">
                  <h3
                    id={`split-${card.key}`}
                    tabIndex={-1}
                    className="text-base font-semibold outline-none"
                  >
                    {`${label(card)} (${card.ids.length})`}
                  </h3>
                  {card.ids.length === 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={busy}
                      onClick={() => (card.id === null ? remove(card.key) : setRemoving(card.key))}
                    >
                      Togli
                    </Button>
                  ) : null}
                </div>
                {card.fresh ? <p className="text-muted-foreground text-sm">{ALONE_NOTE}</p> : null}
                <ul className="flex flex-col gap-2">
                  {card.ids.map((id) => (
                    <li key={id} className="flex flex-col gap-1">
                      <span className="text-base [overflow-wrap:anywhere]">{nameOf(id)}</span>
                      <div className="flex flex-wrap items-center gap-2">
                        <MoveButtons
                          label={nameOf(id)}
                          {...personMoves(card.ids, { id, label: nameOf(id) })}
                          onMove={(direction) => reorder(card, id, direction)}
                        />
                        <span className="flex min-w-0 flex-1 items-center gap-2">
                          <span aria-hidden className="text-sm">
                            Sposta in
                          </span>
                          <NativeSelect
                            id={`split-move-${id}`}
                            aria-label={`Sposta in: ${nameOf(id)}`}
                            className="min-w-0 flex-1"
                            value={card.key}
                            disabled={busy}
                            onChange={(event) => moveTo(id, event.target.value)}
                          >
                            {cards.map((option) => (
                              <option key={option.key} value={option.key}>
                                {`${label(option)} (${option.ids.length})`}
                              </option>
                            ))}
                          </NativeSelect>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <Button
              ref={addRef}
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={busy || empty}
              onClick={add}
            >
              Aggiungi un invito
            </Button>
            <p role="status" className="text-muted-foreground text-sm empty:hidden">
              {status}
            </p>
            {empty ? <p className="text-base">{EMPTY_HINT}</p> : null}
            {error ? (
              <p role="alert" className="text-destructive text-base">
                {error}
              </p>
            ) : null}
          </div>
          <SheetFooter>
            {retryOrder ? (
              <Button type="button" disabled={busy} onClick={() => void saveOrder(retryOrder)}>
                {busy ? "Un attimo…" : "Riprova"}
              </Button>
            ) : (
              <Button type="button" disabled={busy || empty} onClick={save}>
                {busy ? "Un attimo…" : "Salva la divisione"}
              </Button>
            )}
            <Button type="button" variant="outline" disabled={busy} onClick={tryClose}>
              Annulla
            </Button>
          </SheetFooter>
        </PanelContent>
      </Sheet>
      <AlertDialog
        open={confirmSave !== null}
        onOpenChange={(open) => (open ? undefined : setConfirmSave(null))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Salvare la divisione?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmSave ? changeImpactText(confirmSave) : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Non ora</AlertDialogCancel>
            <Button type="button" onClick={() => void commit()}>
              Cambia
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? undefined : setRemoving(null))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Togliere l&apos;invito?</AlertDialogTitle>
            <AlertDialogDescription>
              Il suo link smette di funzionare. Le risposte date restano alle persone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Non ora</AlertDialogCancel>
            <Button type="button" onClick={() => (removing ? remove(removing) : undefined)}>
              Togli
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={discarding}
        onOpenChange={(open) => (open ? undefined : setDiscarding(false))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Chiudere senza salvare?</AlertDialogTitle>
            <AlertDialogDescription>
              La divisione che hai fatto qui non viene salvata.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continua</AlertDialogCancel>
            <Button type="button" onClick={() => onOpenChange(false)}>
              Chiudi
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
