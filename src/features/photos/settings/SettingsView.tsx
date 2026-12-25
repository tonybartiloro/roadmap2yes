import { OPTION_CARD } from "@/features/settings/card";
import { CollectionCard, QrCard, TrialCard } from "./CollectionCards";
import type { SettingsPage } from "./data";
import { DeleteCard } from "./DeleteCard";
import { LimitsCard } from "./LimitsCard";
import { ServicesCard } from "./ServicesCard";

/** Two columns from 1280 px, as the approved mock-up; one below. */
export const COLUMNS = "grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-2";
export const COLUMN = "flex min-w-0 flex-col gap-4";

export function SettingsView({ page }: { page: SettingsPage }) {
  if (page.kind !== "ok") {
    return (
      <p className={OPTION_CARD}>
        {page.kind === "no_access"
          ? "Non avete accesso agli invitati, quindi nemmeno alle loro foto."
          : "Questa pagina è in arrivo: riprovate tra qualche minuto."}
      </p>
    );
  }
  return (
    <div className={COLUMNS}>
      <div className={COLUMN}>
        <CollectionCard page={page} />
        <ServicesCard page={page} />
      </div>
      <div className={COLUMN}>
        <QrCard page={page} />
        <TrialCard page={page} />
        <LimitsCard page={page} />
        <DeleteCard page={page} />
      </div>
    </div>
  );
}
