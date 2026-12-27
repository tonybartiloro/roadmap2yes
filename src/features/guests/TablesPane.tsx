"use client";

import { useEffect, useId, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles, UtensilsCrossed } from "lucide-react";
import { useWide } from "@/components/SideColumn";
import { Button } from "@/components/ui/button";
import { ProposalSheet } from "./ProposalSheet";
import { RoomView } from "./RoomView";
import type { TablesPaneProps } from "./screen-types";
import { TableList } from "./TableList";
import { orderTables, useChosenTable } from "./TableOrder";
import { TableOverStrip } from "./TableOverStrip";
import { TablePanel } from "./TablePanel";
import { TablesTab } from "./TablesTab";
import { useSeatProposal } from "./use-seat-proposal";

/**
 * After a delete the focus would be lost: it goes to the table now chosen (its card, on the map or
 * in "Da posizionare"), else to "Crea tavolo".
 */
function focusReplacement(id: string | null) {
  setTimeout(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const chosen = id
      ? document.querySelector<HTMLElement>(
          `[data-table-card="${id}"], [data-table-id="${id}"], [data-unplaced-id="${id}"]`,
        )
      : null;
    (chosen ?? document.querySelector<HTMLElement>("[data-create-table]"))?.focus();
  }, 100);
}

/** "Tavoli": the list of the tables or the room, with the chosen table on the right on a computer. */
export function TablesPane({
  tables,
  guests,
  groups,
  occupancies,
  presence = null,
  canWrite,
  roomReady,
  actions,
  vista,
  tableId,
  onTable,
  onOpen,
  onForm,
  onDelete,
  onMove,
  focusRequest,
  moveRequest,
  onFocusHandled,
  onMoveHandled,
}: TablesPaneProps) {
  const router = useRouter();
  const wide = useWide();
  const titleId = useId();
  const ordered = orderTables(tables);
  const chosenId = useChosenTable(
    ordered.map((t) => t.id),
    tableId,
    onTable,
    focusReplacement,
  );
  const chosen = ordered.find((t) => t.id === chosenId);

  // A table just created from the Sala is the one in the column.
  const created = focusRequest && ordered.some((t) => t.id === focusRequest.id) && focusRequest;
  useEffect(() => {
    if (created) onTable(created.id);
    // once for each request
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [created ? created.n : 0]);

  const sala = vista === "sala";
  const panel = chosen ? (
    <TablePanel
      key={chosen.id}
      titleId={titleId}
      table={chosen}
      occupancy={occupancies.get(chosen.id) ?? null}
      tables={tables}
      guests={guests}
      groups={groups}
      actions={actions}
      canWrite={canWrite}
      onDelete={onDelete}
      onStale={() => router.refresh()}
      onEdit={() => onForm(chosen)}
      // only a table that is on the map can be moved
      onMove={sala && chosen.posX != null && chosen.posY != null ? onMove : undefined}
    />
  ) : null;
  const strip = <TableOverStrip tables={ordered} occupancies={occupancies} onOpen={onOpen} />;
  const seats = useSeatProposal({ guests, groups, tables, presence });
  const proposeRef = useRef<HTMLButtonElement>(null);
  const propose = (
    <>
      {canWrite && roomReady ? (
        <Button ref={proposeRef} type="button" variant="outline" onClick={seats.open}>
          <Sparkles aria-hidden />
          Proponi i posti
        </Button>
      ) : null}
      {/* not in the Sala: its row of buttons has no room for one more */}
      {sala ? null : (
        <Button asChild variant="outline">
          <Link href="/invitati/catering">
            <UtensilsCrossed aria-hidden />
            Foglio per il catering
          </Link>
        </Button>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      {sala ? (
        <RoomView
          tables={tables}
          guests={guests}
          canWrite={canWrite}
          ready={roomReady}
          onOpen={onOpen}
          onCreate={() => onForm(null)}
          proposeButton={propose}
          focusRequest={focusRequest}
          onFocusHandled={onFocusHandled}
          moveRequest={moveRequest}
          onMoveHandled={onMoveHandled}
          chosenId={wide ? chosenId : null}
          strip={strip}
          panel={panel}
          panelTitleId={titleId}
          list={
            <TableList
              tables={ordered}
              occupancies={occupancies}
              chosenId={wide ? chosenId : null}
              onOpen={onOpen}
              className="lg:hidden min-[105rem]:order-first min-[105rem]:block min-[105rem]:w-[260px] min-[105rem]:shrink-0"
            />
          }
        />
      ) : (
        <TablesTab
          tables={tables}
          occupancies={occupancies}
          readOnly={!canWrite}
          onCreate={() => onForm(null)}
          proposeButton={propose}
          onOpen={onOpen}
          chosenId={chosenId}
          strip={strip}
          panel={panel}
          panelTitleId={titleId}
        />
      )}
      <ProposalSheet seats={seats} openerRef={proposeRef} onCreate={() => onForm(null)} />
    </div>
  );
}
