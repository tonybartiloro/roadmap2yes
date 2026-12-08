"use client";

import type { GiftItem } from "@/domain/gifts";
import { ConfirmDialog } from "@/features/guests/RecentlyDeleted";

/** What the confirmation says about the received gifts that stay (BR4). */
export function receivedStay(count: number): string {
  return count === 1
    ? "Il regalo ricevuto resta, come fuori lista."
    : `I ${count} regali ricevuti restano, come fuori lista.`;
}

/**
 * Confirmation to delete an item that has live received gifts (AC10). The focus starts on the safe
 * "Annulla" (Radix AlertDialog) and returns to the control that opened it.
 */
export function DeleteItemDialog({
  target,
  onConfirm,
  onClose,
}: {
  /** The item and how many live received gifts point at it; `null` = closed. */
  target: { item: GiftItem; receivedCount: number } | null;
  onConfirm: (item: GiftItem) => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      request={
        target && {
          title: `Eliminare «${target.item.name}»?`,
          description: receivedStay(target.receivedCount),
          confirmLabel: "Elimina",
          returnFocusTo: [`Altre azioni: ${target.item.name}`],
          onConfirm: () => onConfirm(target.item),
        }
      }
      onClose={onClose}
    />
  );
}
