"use client";

import { useEffect, useRef } from "react";
import { Burst } from "./Burst";
import { claimNewYes } from "./new-yes";

/** A small celebration when there is a "sì" of a guest not seen before on this device. */
export function NewYes({
  ids,
  radius,
  arc,
  className,
}: {
  /** The people who said yes by themselves. */
  ids: readonly string[];
  radius: number;
  arc?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const signature = ids.join();
  useEffect(() => {
    if (claimNewYes(signature ? signature.split(",") : []))
      ref.current?.setAttribute("data-play", "");
  }, [signature]);
  return (
    <Burst
      ref={ref}
      radius={radius}
      {...(arc ? { arc } : {})}
      className={`burst-waiting ${className ?? ""}`}
    />
  );
}
