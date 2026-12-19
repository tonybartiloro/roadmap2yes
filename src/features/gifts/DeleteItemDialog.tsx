"use client";

import type { GiftItem, GiftReservation } from "@/domain/gifts";
import { ConfirmDialog } from "@/features/guests/RecentlyDeleted";
import { recipientOf } from "./recipient";

/** What the confirmation says about the received gifts that stay (BR4). */
export function receivedStay(count: number): string {
  return count === 1
    ? "Il regalo ricevuto resta, come fuori lista."
    : `I ${count} regali ricevuti restano, come fuori lista.`;
}

/** What the confirmation says about the guests' choices that go with the item (AC10), naming them. */
export function choicesGo(item: GiftItem, choices: readonly GiftReservation[]): string {
  if (item.kind === "item") {
    const who = recipientOf(choices[0]!);
    return `${who.charAt(0).toUpperCase()}${who.slice(1)} l'ha prenotato: sparirà dalla sua pagina.`;
  }
  return choices.length === 1
    ? "1 invitato partecipa: sparirà dalla sua pagina."
    : `${choices.length} invitati partecipano: sparirà dalle loro pagine.`;
}

export interface DeleteTarget {
  item: GiftItem;
  /** Live received gifts that point at the item. */
  receivedCount: number;
  /** The guests' choices on it. */
  choices: readonly GiftReservation[];
}

/**
 * Confirmation to delete an item that has live received gifts or guests' choices (AC10). The focus
 * starts on the safe "Annulla" (Radix AlertDialog) and returns to the control that opened it.
 */
export function DeleteItemDialog({
  target,
  onConfirm,
  onClose,
}: {
  target: DeleteTarget | null;
  onConfirm: (item: GiftItem) => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      request={
        target && {
          title: `Eliminare «${target.item.name}»?`,
          description: [
            target.choices.length > 0 ? choicesGo(target.item, target.choices) : "",
            target.receivedCount > 0 ? receivedStay(target.receivedCount) : "",
          ]
            .filter(Boolean)
            .join(" "),
          confirmLabel: "Elimina",
          returnFocusTo: [`Altre azioni: ${target.item.name}`],
          onConfirm: () => onConfirm(target.item),
        }
      }
      onClose={onClose}
    />
  );
}
