import { OPTION_CARD } from "@/features/settings/card";
import { CollectionCard, QrCard, TrialCard } from "./CollectionCards";
import type { SettingsPage } from "./data";
import { DeleteCard } from "./DeleteCard";
import { LimitsCard } from "./LimitsCard";
import { ServicesCard } from "./ServicesCard";
import { WhoSeesCard } from "./WhoSeesCard";

/**
 * Two columns from 1280 px, one below, with one DOM order (the phone's). The QR and the trial are a
 * column of their own beside the other cards; the last row takes the height that is left.
 */
const PAIR = "grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-2";
const COLUMNS = `${PAIR} xl:grid-rows-[repeat(4,auto)_1fr]`;
const STACK = "flex min-w-0 flex-col gap-4";
const LEFT = "min-w-0 xl:col-start-1";
const CODES = `${STACK} xl:col-start-2 xl:row-span-5 xl:row-start-1`;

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
  // Before the collection is ever switched on there is no code to show: the two columns are then
  // the spaces and the rest, in the same order.
  if (!page.qr && !page.trial && page.trialFiles === 0) {
    return (
      <div className={PAIR}>
        <div className={STACK}>
          <CollectionCard page={page} />
          <ServicesCard page={page} />
        </div>
        <div className={STACK}>
          <WhoSeesCard page={page} />
          <LimitsCard page={page} />
          <DeleteCard page={page} />
        </div>
      </div>
    );
  }
  return (
    <div className={COLUMNS}>
      <div className={LEFT}>
        <CollectionCard page={page} />
      </div>
      <div className={LEFT}>
        <ServicesCard page={page} />
      </div>
      <div className={CODES}>
        <QrCard page={page} />
        <TrialCard page={page} />
      </div>
      {page.viewing ? (
        <div className={LEFT}>
          <WhoSeesCard page={page} />
        </div>
      ) : null}
      <div className={LEFT}>
        <LimitsCard page={page} />
      </div>
      <div className={LEFT}>
        <DeleteCard page={page} />
      </div>
    </div>
  );
}
