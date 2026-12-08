import { ROOM } from "@/domain/guests";
import type { RoomItem } from "./MapTable";
import { SeatMarks } from "./SeatMarks";
import { fullName } from "./view";

const pct = (value: number, of: number) => `${(value / of) * 100}%`;

function seatsLine(item: RoomItem): string {
  return item.capacity === null
    ? `${item.seated} ${item.seated === 1 ? "persona" : "persone"}`
    : `${item.seated} / ${item.capacity} posti`;
}

/**
 * What the browser prints (AC13): page 1 the whole room in black on white (2 px outlines, seat
 * numbers, "!" with the words "Oltre la capienza"), then one list per table, seat by seat and
 * "Senza posto" last, the tables with no position too ("non posizionato"). Hidden on screen. The
 * page is A4 landscape; nothing else of the app is printed.
 */
export function RoomPrint({ items }: { items: readonly RoomItem[] }) {
  const placed = items.filter((i) => i.rect);
  const byName = items.toSorted(
    (a, b) =>
      Number(b.spouses) - Number(a.spouses) ||
      a.label.localeCompare(b.label, "it", { sensitivity: "base" }),
  );
  return (
    <div data-testid="room-print" className="hidden text-black print:block">
      <style>{"@media print { @page { size: A4 landscape; margin: 10mm; } }"}</style>
      <h2 className="mb-2 text-lg font-semibold">Sala</h2>
      <div className="relative aspect-[8/5] w-full border-2 border-black bg-white">
        {placed.map((item) => {
          const r = item.rect!;
          return (
            <div
              key={item.table.id}
              style={{
                left: pct(r.x, ROOM.cols),
                top: pct(r.y, ROOM.rows),
                width: pct(r.w, ROOM.cols),
                height: pct(r.h, ROOM.rows),
              }}
              className="absolute"
            >
              <div
                className={`absolute inset-px flex flex-col items-center justify-center overflow-hidden border-2 border-black bg-white text-center text-[8px] leading-[10px] ${item.table.shape === "rect" || item.table.shape === "rect_v" ? "rounded-md" : "rounded-full"}`}
              >
                <span className="max-w-[80%] truncate font-semibold">{item.label}</span>
                <span>{seatsLine(item)}</span>
                {item.over > 0 ? <span className="font-bold">! Oltre la capienza</span> : null}
                {item.touching.length > 0 ? (
                  <span className="font-bold">! Tocca un altro tavolo</span>
                ) : null}
              </div>
              <SeatMarks
                print
                shape={item.table.shape ?? "round"}
                fp={item.fp}
                seats={item.seats}
                taken={item.takenSeats}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-4 break-before-page">
        {byName.map((item) => (
          <section key={item.table.id} className="mb-3 break-inside-avoid">
            <h3 className="text-base font-semibold">
              {`${item.label} · ${seatsLine(item)}`}
              {item.rect ? "" : " · non posizionato"}
              {item.over > 0 ? " · Oltre la capienza" : ""}
            </h3>
            {item.people.length === 0 ? (
              <p className="text-sm">Nessuno seduto</p>
            ) : (
              <ul className="text-sm">
                {item.people
                  .filter((p) => p.seat !== null && p.seat !== undefined && p.seat <= item.seats)
                  .toSorted((a, b) => a.seat! - b.seat!)
                  .map((p) => (
                    <li key={p.id}>{`${p.seat} · ${fullName(p)}`}</li>
                  ))}
                {item.noSeat > 0 ? (
                  <li>
                    {`Senza posto: ${item.people
                      .filter((p) => !p.seat || p.seat > item.seats)
                      .map(fullName)
                      .join(", ")}`}
                  </li>
                ) : null}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
