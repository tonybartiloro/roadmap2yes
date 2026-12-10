"use client";

import { costChangedText, costUpdatedText } from "@/domain/other-costs";
import { ChangedNotice, type HintItem } from "@/features/location-costs/EstimateChangedHint";
import { formatEuroBig } from "@/lib/money";
import { updatePlannedFromCostAction } from "./actions";

/**
 * "La stima è cambiata: € Y (nel Budget € X)" + "Aggiorna il previsto" (AC12), for a linked item
 * whose cost is `stale`: the caller checked it, so `cents` fits a number within the Budget cap.
 * Same asking dialog and Budget conflict dialog as the location's notice.
 */
export function CostChangedHint({
  item,
  cents,
  partnerName,
}: {
  item: HintItem;
  /** The amount the cost has now. */
  cents: bigint;
  partnerName: string;
}) {
  const plannedCents = Number(cents);
  return (
    <ChangedNotice
      item={item}
      freshCents={plannedCents}
      fresh={formatEuroBig(cents)}
      message={costChangedText(cents, item.plannedCents)}
      testId="cost-changed"
      update={(version) => updatePlannedFromCostAction({ itemId: item.id, version, plannedCents })}
      toastText={costUpdatedText(cents)}
      partnerName={partnerName}
      // The server recomputes: a different amount or a cost no longer countable (BR4) shows the truth.
      refreshCodes={[
        "amount_changed",
        "cost_not_countable",
        "not_counted",
        "no_people",
        "unavailable",
        "too_large",
      ]}
    />
  );
}
