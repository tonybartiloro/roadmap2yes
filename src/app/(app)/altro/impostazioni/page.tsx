import type { Metadata } from "next";
import { pageContext } from "@/features/onboarding/server";
import { loadSettings } from "@/features/settings/data";
import { SettingsForm } from "@/features/settings/SettingsForm";
import { OptionPage } from "../OptionPage";

export const metadata: Metadata = { title: "Impostazioni nozze" };

/**
 * Opzioni > Impostazioni nozze (AC16, AC48): the answers of the onboarding, editable by either partner.
 * A changed rite shows up as "Suggerimenti da rivedere" in Percorso; nothing is added or deleted.
 */
export default async function SettingsPage() {
  const { db, userId } = await pageContext();
  const view = await loadSettings(db, userId);
  return (
    <OptionPage title="Impostazioni nozze">
      <p className="text-muted-foreground">
        Le risposte che hai dato all&apos;inizio. Puoi cambiarle quando vuoi: nessuna tappa viene
        aggiunta o tolta da sola.
      </p>
      <SettingsForm view={view} scope={`${userId}:${view.weddingId}`} />
    </OptionPage>
  );
}
