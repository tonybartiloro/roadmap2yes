"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useWide } from "@/components/SideColumn";
import { RoomView, VistaSwitch } from "./RoomView";
import type { TablesPaneProps } from "./screen-types";
import { TableList } from "./TableList";
import { orderTables, useChosenTable } from "./TableOrder";
import { TableOverStrip } from "./TableOverStrip";
import { TablePanel } from "./TablePanel";
import { TablesTab } from "./TablesTab";

/**
 * From 1024 px "Elenco · Sala" sits next to the tabs, in the row of the title: a node right after the
 * tab list, so the keyboard order follows the eye. `null` below, where it stays in the pane.
 */
function useSlotByTabs(wide: boolean) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // a ref callback: it runs when the pane is in the document, and again when the width class changes
  const root = useCallback(
    (pane: HTMLElement | null) => {
      const list = wide
        ? pane
            ?.closest('[role="tabpanel"]')
            ?.parentElement?.querySelector(':scope > [role="tablist"]')
        : null;
      if (!list) return;
      const node = document.createElement("div");
      node.className = "lg:order-2 print:hidden";
      list.after(node);
      setSlot(node);
      return () => {
        node.remove();
        setSlot(null);
      };
    },
    [wide],
  );
  return [root, slot] as const;
}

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
  canWrite,
  roomReady,
  actions,
  vista,
  onVista,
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
  const [root, slot] = useSlotByTabs(wide);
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
  const vistaSwitch = <VistaSwitch vista={vista} onChange={onVista} />;

  return (
    <div ref={root} className="flex flex-col gap-4">
      {slot ? createPortal(vistaSwitch, slot) : vistaSwitch}
      {sala ? (
        <RoomView
          tables={tables}
          guests={guests}
          canWrite={canWrite}
          ready={roomReady}
          onOpen={onOpen}
          onCreate={() => onForm(null)}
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
          onOpen={onOpen}
          chosenId={chosenId}
          strip={strip}
          panel={panel}
          panelTitleId={titleId}
        />
      )}
    </div>
  );
}
