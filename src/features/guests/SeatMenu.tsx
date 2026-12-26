"use client";

import { Ellipsis } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Button } from "@/components/ui/button";

const ITEM =
  "data-[highlighted]:bg-muted flex min-h-11 cursor-pointer items-center rounded-md px-3 text-base outline-none";

/** "⋯" of one person in the right column: "Cambia posto", "Rimuovi dal tavolo". */
export function SeatMenu({
  id,
  name,
  onChangeSeat,
  onRemove,
}: {
  id: string;
  name: string;
  /** Absent without numbered seats. */
  onChangeSeat?: (() => void) | undefined;
  /** Absent for the spouses. */
  onRemove?: (() => void) | undefined;
}) {
  if (!onChangeSeat && !onRemove) return null;
  return (
    // not modal: the item can open a dialog without two focus traps
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Azioni per ${name}`}
          data-seat-more={id}
          className="text-foreground -mr-3 shrink-0"
        >
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenu.Trigger>
      {/* no portal: the menu stays in the page's landmark; it is `fixed`, so nothing clips it. Only in the
          panel of a computer: in the sheet of a phone the two actions are buttons */}
      <DropdownMenu.Content
        align="end"
        collisionPadding={8}
        className="glass-sheet border-border z-50 min-w-52 rounded-lg border p-1"
      >
        {onChangeSeat ? (
          <DropdownMenu.Item
            className={ITEM}
            aria-label={`Cambia posto ${name}`}
            onSelect={onChangeSeat}
          >
            Cambia posto
          </DropdownMenu.Item>
        ) : null}
        {onRemove ? (
          <DropdownMenu.Item
            className={ITEM}
            aria-label={`Rimuovi dal tavolo ${name}`}
            onSelect={onRemove}
          >
            Rimuovi dal tavolo
          </DropdownMenu.Item>
        ) : null}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
