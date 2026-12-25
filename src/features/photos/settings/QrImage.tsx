"use client";

import { useEffect, useRef } from "react";
import { encodeQr, QR_MARGIN } from "@/lib/qr";

/** Pixels of one module in the saved picture: large enough to print on a table card. */
const MODULE = 16;

function paint(canvas: HTMLCanvasElement, text: string) {
  const { size, modules } = encodeQr(text);
  const side = (size + QR_MARGIN * 2) * MODULE;
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext("2d");
  if (!context) return;
  // Always dark on white with its margin, in both themes: a camera must read it.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, side, side);
  context.fillStyle = "#1c1012";
  modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark)
        context.fillRect((x + QR_MARGIN) * MODULE, (y + QR_MARGIN) * MODULE, MODULE, MODULE);
    }),
  );
}

export function QrImage({ text, label }: { text: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) paint(ref.current, text);
  }, [text]);
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label}
      className="aspect-square w-full max-w-56 rounded-lg bg-white [image-rendering:pixelated]"
    />
  );
}

export function saveQr(text: string, fileName: string): void {
  const canvas = document.createElement("canvas");
  paint(canvas, text);
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = fileName;
  link.click();
}
