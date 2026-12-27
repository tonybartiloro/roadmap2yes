"use client";

import { useRef, type KeyboardEvent, type PointerEvent, type MouseEvent } from "react";
import type { MapDrawing } from "@/domain/page/contract";
import { fromFrame, toFrame, type MapPoint } from "@/domain/page/map/frame";
import { MapView } from "@/features/page/map/MapView";

/** The pin stays where it can be seen whole and taken again. */
const clampX = (percent: number) => Math.min(96, Math.max(4, percent));
const clampY = (percent: number) => Math.min(97, Math.max(14, percent));

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * The drawing with the pin to move: tap or click the spot, drag the pin with a finger or the mouse,
 * or the arrows (with Shift, longer steps). Only the pin takes the touch, so the sheet still scrolls.
 */
export function PinMap({
  drawing,
  pin,
  placeName,
  onMove,
}: {
  drawing: MapDrawing;
  pin: MapPoint;
  placeName: string;
  /** Absent = read only. */
  onMove?: ((point: MapPoint) => void) | undefined;
}) {
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const at = toFrame(drawing, pin);
  const x = (at.x / drawing.w) * 100;
  const y = (at.y / drawing.h) * 100;

  const moveTo = (px: number, py: number) => onMove?.(fromFrame(drawing, clampX(px), clampY(py)));

  function fromEvent(event: PointerEvent | MouseEvent) {
    const rect = box.current!.getBoundingClientRect();
    moveTo(
      ((event.clientX - rect.left) / rect.width) * 100,
      ((event.clientY - rect.top) / rect.height) * 100,
    );
  }

  function keys(event: KeyboardEvent) {
    const arrow = ARROWS[event.key];
    if (!arrow) return;
    event.preventDefault();
    const step = event.shiftKey ? 5 : 1;
    moveTo(x + arrow[0] * step, y + arrow[1] * step);
  }

  if (!onMove) return <MapView drawing={drawing} pin={pin} placeName={placeName} />;
  return (
    <div
      ref={box}
      className="relative cursor-crosshair"
      data-testid="pin-map"
      onClick={(event) => {
        // the attribution link and the pin itself are not a new spot
        if (!(event.target as HTMLElement).closest("a, button")) fromEvent(event);
      }}
    >
      <MapView drawing={drawing} pin={pin} placeName={placeName} />
      <button
        type="button"
        aria-label="Il segno sulla mappa: trascinatelo, o spostatelo con le frecce"
        className="focus-visible:ring-ring absolute h-14 w-12 -translate-x-1/2 -translate-y-[46px] cursor-grab touch-none rounded-2xl focus-visible:ring-2 focus-visible:outline-none active:cursor-grabbing"
        style={{ left: `${x}%`, top: `${y}%` }}
        onKeyDown={keys}
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          event.currentTarget.focus();
          dragging.current = true;
        }}
        onPointerMove={(event) => {
          if (!dragging.current) return;
          // the finger holds the head of the pin: the point stays 30 px below it
          const rect = box.current!.getBoundingClientRect();
          moveTo(
            ((event.clientX - rect.left) / rect.width) * 100,
            ((event.clientY + 30 - rect.top) / rect.height) * 100,
          );
        }}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      />
    </div>
  );
}
