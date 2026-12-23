"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { setNameOrderAction } from "./actions";
import { RSVP_STALE_CODES } from "./constants";

/** One person of an invitation, for the order of the names (BR1). */
export interface OrderedPerson {
  id: string;
  /** What the row shows and the buttons name: "Marta". */
  label: string;
}

/**
 * The order after moving `id` one place up (-1) or down (1), or `null` at the ends. The order the
 * server gives is the truth and a move may cross age (a child the couple puts first stays first):
 * the database takes any order of the same people (REV2-4).
 */
export function moveName(ids: readonly string[], id: string, direction: -1 | 1): string[] | null {
  const from = ids.indexOf(id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  next[from] = ids[to]!;
  next[to] = id;
  return next;
}

/**
 * "Sposta su" / "Sposta giù" next to a name. A button that cannot move is `aria-disabled` and stays
 * focusable, so the focus never falls off it after a move. 44 px targets.
 */
export function MoveButtons({
  label,
  canUp,
  canDown,
  onMove,
}: {
  label: string;
  canUp: boolean;
  canDown: boolean;
  onMove: (direction: -1 | 1) => void;
}) {
  const button = (direction: -1 | 1, enabled: boolean) => (
    <Button
      type="button"
      variant="outline"
      className={`size-11 shrink-0 ${enabled ? "" : "opacity-50"}`}
      aria-label={`${direction === -1 ? "Sposta su" : "Sposta giù"}: ${label}`}
      aria-disabled={!enabled}
      data-move={direction === -1 ? "up" : "down"}
      onClick={() => (enabled ? onMove(direction) : undefined)}
    >
      {direction === -1 ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
    </Button>
  );
  return (
    <span className="flex shrink-0 gap-1">
      {button(-1, canUp)}
      {button(1, canDown)}
    </span>
  );
}

/** The two buttons of one person inside an ordered list. */
export function personMoves(order: readonly string[], person: OrderedPerson) {
  return {
    canUp: moveName(order, person.id, -1) !== null,
    canDown: moveName(order, person.id, 1) !== null,
  };
}

/**
 * "Sposta i nomi" of one invitation of any kind (a group that answers together, a person with
 * others behind the link, an invitation of a divided group). Mount it while open.
 */
export function NameOrderSheet({
  title,
  ids,
  people,
  returnFocusLabels,
  onOpenChange,
}: {
  /** The names as the invitation reads them: "Marta, Luca e Sofia". */
  title: string;
  ids: readonly string[];
  people: ReadonlyMap<string, OrderedPerson>;
  returnFocusLabels: readonly string[];
  onOpenChange: (open: boolean) => void;
}) {
  const returnFocus = useFocusReturn(true, returnFocusLabels);
  return (
    <Sheet open onOpenChange={onOpenChange}>
      <PanelContent aria-describedby={undefined} onCloseAutoFocus={returnFocus}>
        <SheetHeader>
          <SheetTitle>Sposta i nomi</SheetTitle>
          <SheetDescription>{title}</SheetDescription>
        </SheetHeader>
        <NameOrderList ids={ids} people={people} canWrite />
      </PanelContent>
    </Sheet>
  );
}

/**
 * The names of ONE saved invitation with "Sposta su / giù" (design §2.5). Each move is saved at once
 * with the order that was seen (`expected`): a partner who moved names first gets the message and a
 * reload, never a silent overwrite. `ids` is the saved order; read-only people see the names only.
 */
export function NameOrderList({
  ids,
  people,
  canWrite,
}: {
  ids: readonly string[];
  people: ReadonlyMap<string, OrderedPerson>;
  canWrite: boolean;
}) {
  const router = useRouter();
  const key = ids.join(",");
  const [seen, setSeen] = useState(key);
  const [order, setOrder] = useState<string[]>([...ids]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);

  // The saved order arrives again (after the refresh, or from a partner): the list follows it.
  if (key !== seen) {
    setSeen(key);
    setOrder([...ids]);
  }

  async function move(id: string, direction: -1 | 1) {
    if (busy) return;
    const next = moveName(order, id, direction);
    if (!next) return;
    setError(null);
    setStatus("");
    const before = order;
    setOrder(next);
    setBusy(true);
    let result: Awaited<ReturnType<typeof setNameOrderAction>>;
    try {
      result = await setNameOrderAction({ expected: before, order: next });
    } catch {
      setBusy(false);
      setOrder(before);
      setError("Non sono riuscito a spostare il nome. Controlla la connessione e riprova.");
      return;
    }
    setBusy(false);
    if (result.ok) {
      setStatus(
        `${people.get(id)?.label ?? "Il nome"} è ora al posto ${next.indexOf(id) + 1} di ${next.length}.`,
      );
      router.refresh();
      return;
    }
    setOrder(before);
    setError(result.message);
    if (result.code === "order_changed" || RSVP_STALE_CODES.has(result.code)) router.refresh();
  }

  return (
    <div className="flex flex-col gap-1">
      <ul className="flex flex-col gap-1">
        {order.map((id) => {
          const person = people.get(id);
          if (!person) return null;
          return (
            <li key={id} className="flex min-h-11 items-center justify-between gap-2">
              <span className="min-w-0 text-base [overflow-wrap:anywhere]">{person.label}</span>
              {canWrite ? (
                <MoveButtons
                  label={person.label}
                  {...personMoves(order, person)}
                  onMove={(direction) => void move(id, direction)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      <p role="status" className="text-muted-foreground text-sm empty:hidden">
        {status}
      </p>
      {error ? (
        <p role="alert" className="text-destructive text-base">
          {error}
        </p>
      ) : null}
    </div>
  );
}
