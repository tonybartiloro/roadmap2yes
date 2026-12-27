"use client";

import { useMemo, useState } from "react";
import { ConflictDialog } from "@/components/ConflictDialog";
import { STYLES, defaultText, isStyleId, musicName, type StyleId } from "@/domain/invites";
import type { InviteSettings } from "../data";
import { TEXT_NAMES } from "./copy";
import { applyPatch, type Conflict } from "./useInvitesSave";

const SETTING_LABELS = {
  wedding: "Matrimonio",
  party: "Party",
  ceremony_time: "Ora della cerimonia",
  party_time: "Ora del party",
  first_partner: "Chi viene per primo",
  wedding_music: "Musica del matrimonio",
  party_music: "Musica del party",
  save_the_date_music: "Musica del save the date",
} as const;

function look(style: string, palette: number): string {
  if (!isStyleId(style)) return "—";
  const def = STYLES[style as StyleId];
  return `${def.name} · ${def.palettes[palette - 1]?.name ?? "—"}`;
}

/** The choices in words, one entry per row of the dialog (what differs is shown, the rest is not). */
function describe(s: InviteSettings): Record<keyof typeof SETTING_LABELS, string | null> {
  return {
    wedding: look(s.weddingStyle, s.weddingPalette),
    party: look(s.partyStyle, s.partyPalette),
    ceremony_time: s.ceremonyTime,
    party_time: s.partyTime,
    first_partner: s.firstPartner === 1 ? "Il primo" : "Il secondo",
    wedding_music: musicName(s.weddingMusic),
    party_music: musicName(s.partyMusic),
    save_the_date_music: musicName(s.saveTheDateMusic),
  };
}

/**
 * The partner saved first (BR13): "Salva comunque" puts this change on top of theirs, "Annulla" shows theirs. Only
 * the rows that differ are listed, as in every other conflict of the app.
 */
export function TabConflict({ conflict, saving, resolve }: { conflict: Conflict; saving: boolean; resolve: (force: boolean) => void }) {
  const rows = useMemo(() => {
    if (conflict.kind === "settings") {
      return {
        labels: SETTING_LABELS as Record<string, string>,
        mine: describe(applyPatch(conflict.theirs.settings, conflict.patch)),
        theirs: describe(conflict.theirs.settings),
        layout: "table" as const,
        subject: "l'aspetto degli inviti",
      };
    }
    const { event, field } = conflict;
    const { label, subject } = TEXT_NAMES[field];
    return {
      labels: { text: label } as Record<string, string>,
      mine: { text: conflict.value ?? defaultText(event, field) },
      theirs: { text: conflict.theirs.texts[event][field].value ?? defaultText(event, field) },
      layout: "stacked" as const,
      subject,
    };
  }, [conflict]);
  const [at] = useState(() => new Date());
  return (
    <ConflictDialog
      open
      partnerName="Il tuo partner"
      changedAt={at}
      labels={rows.labels}
      mine={rows.mine}
      theirs={rows.theirs}
      layout={rows.layout}
      subject={rows.subject}
      saving={saving}
      onForceSave={() => resolve(true)}
      onCancel={() => resolve(false)}
    />
  );
}
