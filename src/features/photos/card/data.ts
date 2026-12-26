import "server-only";
import { photoUrl } from "@/features/photos/tokens";
import { MISSING } from "@/features/photos/couple/data";
import { displayName } from "@/lib/display-name";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;
type Look = { style: string | null; palette: number | null };

export type CardData =
  | { kind: "unavailable" }
  | {
      kind: "ok";
      weddingId: string;
      /** Null until the collection has been switched on for the first time. */
      url: string | null;
      videos: boolean;
      names: string[];
      wedding: Look;
      party: Look;
    };

/**
 * What the card needs, with the partner's own session (RLS). The caller has already checked `guests/read`: a
 * read-only partner may make the card (R3-9). Throws on a failed read.
 */
export async function loadCard(db: Db, weddingId: string): Promise<CardData> {
  const [settings, invite, partners] = await Promise.all([
    db.from("photo_settings").select("qr_id, allow_videos").maybeSingle(),
    db
      .from("invite_settings")
      .select("wedding_style, wedding_palette, party_style, party_palette, first_partner")
      .maybeSingle(),
    db.from("wedding_partners").select("first_name, label, slot").order("slot"),
  ]);
  if (settings.error) {
    if (MISSING.has(settings.error.code ?? "")) return { kind: "unavailable" };
    throw settings.error;
  }
  if (invite.error) throw invite.error;
  if (partners.error) throw partners.error;
  const id = settings.data?.qr_id;
  let url: string | null = null;
  try {
    url = id ? photoUrl("qr", id) : null;
  } catch {
    url = null;
  }
  return {
    kind: "ok",
    weddingId,
    url,
    videos: settings.data?.allow_videos ?? true,
    // "Chi viene per primo", as on the invitations.
    names: (invite.data?.first_partner === 2 ? partners.data.toReversed() : partners.data)
      .map((p) => displayName({ firstName: p.first_name, label: p.label }, ""))
      .filter(Boolean),
    wedding: {
      style: invite.data?.wedding_style ?? null,
      palette: invite.data?.wedding_palette ?? null,
    },
    party: { style: invite.data?.party_style ?? null, palette: invite.data?.party_palette ?? null },
  };
}
