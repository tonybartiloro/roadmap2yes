"use client";

import type { GiftItem, GiftReservation } from "@/domain/gifts";
import { ConfirmDialog } from "@/features/guests/RecentlyDeleted";
import { recipientOf } from "./recipient";

export interface RemoveTarget {
  item: GiftItem;
  reservation: GiftReservation;
}

/**
 * "Togli prenotazione" confirmation (AC9, D7): says that nobody is told. The focus starts on "Annulla"
 * (Radix AlertDialog) and returns to the row's "Altre azioni".
 */
export function RemoveReservationDialog({
  target,
  onConfirm,
  onClose,
}: {
  target: RemoveTarget | null;
  onConfirm: (target: RemoveTarget) => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      request={
        target && {
          title: "Togliere la prenotazione?",
          description:
            `Togliere la prenotazione di ${recipientOf(target.reservation)}? ` +
            "Non riceverà nessun avviso: diglielo tu." +
            (target.reservation.active === false
              ? " Non ha più un link attivo: la voce resta presa finché non la togli."
              : ""),
          confirmLabel: "Togli prenotazione",
          returnFocusTo: [`Altre azioni: ${target.item.name}`],
          onConfirm: () => onConfirm(target),
        }
      }
      onClose={onClose}
    />
  );
}
