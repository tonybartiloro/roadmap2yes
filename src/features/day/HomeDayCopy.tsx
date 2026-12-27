"use client";

import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { NoticeRow } from "@/components/NoticeRow";
import { copyState, copySupported, renewCopy } from "./device-copy";

/** The row is offered this close to the wedding. */
export const OFFER_FROM_DAYS = 30;

/**
 * On the Home: keeps the copy of this phone fresh, and near the day offers to switch it on while there is none.
 * `daysLeft`: to a chosen date, `null` otherwise.
 */
export function HomeDayCopy({
  daysLeft,
  className,
}: {
  daysLeft: number | null;
  className?: string;
}) {
  const [offer, setOffer] = useState(false);
  const near = daysLeft !== null && daysLeft > 0 && daysLeft <= OFFER_FROM_DAYS;
  useEffect(() => {
    void copyState().then(({ on }) => {
      if (on) void renewCopy();
      else setOffer(near && copySupported());
    });
  }, [near]);
  if (!offer) return null;
  return (
    <NoticeRow
      {...(className ? { className } : {})}
      icon={<Smartphone />}
      title="Il giorno senza rete"
      detail="Tenete su questo telefono programma, numeri e tavoli"
      href="/altro/giorno"
    />
  );
}
