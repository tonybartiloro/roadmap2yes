"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { clientIp } from "@/features/auth/limiter-keys";
import { getNow } from "@/lib/clock";
import { rsvpGiftChoose } from "./public-rpc";
import {
  esitoAnchor,
  esitoOfOutcome,
  isGiftUuid,
  type Esito,
  type GiftFormState,
  type PublicGifts,
} from "./public/gifts";
import { isRsvpTokenShape } from "./token";

export type { GiftFormState };

/**
 * Guest gift choice (FEAT-2026-016, ADR-0008). Bound to the token like `submitRsvp`. With JS it
 * returns the state; without JS it answers 303 to `/rsvp/{token}?esito={code}#voce-{id}` (PRG: a
 * reload never re-sends the POST). A dead link never redirects: the page renders the neutral
 * content. Nothing from Postgres, and never the token or an id, is logged or returned.
 */
export async function chooseGift(
  token: string,
  _previous: GiftFormState,
  formData: FormData,
): Promise<GiftFormState> {
  if (typeof token !== "string" || !isRsvpTokenShape(token) || !(formData instanceof FormData)) {
    return { status: "unavailable" };
  }
  const item = formData.get("item");
  const op = formData.get("op");
  const kind = formData.get("kind");
  const enhanced = formData.get("js") === "1";
  const itemId = isGiftUuid(item) ? item : null;

  // Item and op are checked inside the wrapper BEFORE the DB; bad values arrive as `invalid`.
  const result = await rsvpGiftChoose({
    token,
    ip: clientIp(await headers()),
    itemId: typeof item === "string" ? item : "",
    op: typeof op === "string" ? op : "",
    kind: typeof kind === "string" ? kind : "",
    now: await getNow(),
  });

  let esito: Esito;
  let gifts: PublicGifts | null | undefined;
  switch (result.state) {
    case "neutral":
      return { status: "unavailable" };
    case "ok":
      esito = esitoOfOutcome(result.outcome);
      gifts = result.gifts;
      break;
    case "blocked":
      esito = "troppi";
      break;
    case "invalid":
    case "retry":
      esito = "riprova";
      break;
  }

  if (enhanced) {
    return { status: "result", esito, itemId, ...(gifts !== undefined ? { gifts } : {}) };
  }
  // Outside any try: `redirect` works by throwing. The token is 43 base64url characters.
  redirect(`/rsvp/${token}?esito=${esito}${esitoAnchor(esito, itemId)}`);
}
