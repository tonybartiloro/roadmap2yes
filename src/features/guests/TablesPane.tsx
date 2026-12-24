import { RoomView, VistaSwitch } from "./RoomView";
import type { TablesPaneProps } from "./screen-types";
import { TablesTab } from "./TablesTab";

/** "Tavoli": the list of the tables or the room. */
export function TablesPane({
  tables,
  guests,
  occupancies,
  canWrite,
  roomReady,
  vista,
  onVista,
  onOpen,
  onForm,
  focusRequest,
  moveRequest,
  onFocusHandled,
  onMoveHandled,
}: TablesPaneProps) {
  return (
    <div className="flex flex-col gap-4">
      <VistaSwitch vista={vista} onChange={onVista} />
      {vista === "sala" ? (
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
        />
      ) : (
        <TablesTab
          tables={tables}
          occupancies={occupancies}
          readOnly={!canWrite}
          onCreate={() => onForm(null)}
          onOpen={onOpen}
        />
      )}
    </div>
  );
}
