"use client";

import { GiftSection } from "@/features/rsvp/public/GiftSection";
import { GIFT_IDLE, type PublicGifts } from "@/features/rsvp/public/gifts";

/** The real guests' section, with its commands switched off: nothing here can reserve a gift. */
export function GuestPreview({
  couple,
  gifts,
}: {
  couple: [string | null, string | null];
  gifts: PublicGifts;
}) {
  return (
    <div className="border-border rounded-lg border p-4 text-lg" data-testid="guest-preview">
      <GiftSection
        preview
        action={async () => GIFT_IDLE}
        couple={couple}
        gifts={gifts}
        esito={null}
        closed={false}
        warnUnsaved={false}
      />
    </div>
  );
}
