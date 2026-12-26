"use client";

import { Circle, CircleCheck } from "lucide-react";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { useHydrated } from "@/components/use-hydrated";
import { dayText, untilDay } from "@/domain/photos";
import { lastGalleryDay, untilChoices } from "@/domain/photos/gallery";
import { OPTION_CARD } from "@/features/settings/card";
import { cn } from "@/lib/utils";
import { saveSettings, type SettingsFields } from "./actions";
import type { Page } from "./CollectionCards";
import { useAct } from "./use-act";

/** A title with its switch on the first line, at the right; the words below, as wide as the card. */
function SwitchRow({
  id,
  title,
  checked,
  disabled,
  onChange,
  children,
}: {
  id: string;
  title: string;
  checked: boolean;
  disabled: boolean;
  onChange: (on: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="border-border flex min-w-0 flex-col gap-1 border-t pt-4">
      <div className="flex items-start justify-between gap-3">
        <h3 id={`${id}-title`} className="min-w-0 font-semibold">
          {title}
        </h3>
        <Switch
          checked={checked}
          disabled={disabled}
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-help`}
          className="-my-0.5"
          onCheckedChange={onChange}
        />
      </div>
      <div id={`${id}-help`} className="text-muted-foreground flex flex-col gap-1 text-sm">
        {children}
      </div>
    </div>
  );
}

const withYear = (day: string) => `${dayText(day)} ${day.slice(0, 4)}`;

/** "Fino a quando" (BR2): buttons, not radios, because an arrow key must not write anything. */
function Until({
  page,
  disabled,
  onChoose,
}: {
  page: Page;
  disabled: boolean;
  onChoose: (day: string | null) => void;
}) {
  const heading = (
    <h3 id="fino-title" className="font-semibold">
      Fino a quando si possono guardare
    </h3>
  );
  if (!page.closesOn) {
    return (
      <div className="border-border flex flex-col gap-1 border-t pt-4">
        {heading}
        <p className="text-muted-foreground text-sm">Si sceglie quando avrete deciso la data.</p>
      </div>
    );
  }
  // The uploads end 30 days after the wedding.
  const wedding = new Date(Date.parse(`${page.closesOn}T00:00:00Z`) - 30 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const last = lastGalleryDay({
    wedding,
    closesOn: page.closesOn,
    guestsUntil: page.viewing!.guestsUntil,
  });
  const choices = untilChoices(wedding);
  return (
    <div className="border-border flex min-w-0 flex-col gap-2 border-t pt-4">
      {heading}
      <div role="group" aria-labelledby="fino-title" className="flex flex-col gap-2">
        {choices.map((choice) => {
          const chosen = choice.day === last;
          const Mark = chosen ? CircleCheck : Circle;
          return (
            <button
              key={choice.key}
              type="button"
              aria-pressed={chosen}
              disabled={disabled}
              onClick={() => {
                if (!chosen) onChoose(choice.key === "30d" ? null : choice.day);
              }}
              className={cn(
                "border-input focus-visible:ring-ring flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg border px-3 text-left focus-visible:ring-2 focus-visible:outline-none disabled:cursor-default",
                chosen ? "border-primary bg-muted font-semibold" : "disabled:opacity-60",
              )}
            >
              <Mark aria-hidden className={cn("size-5 shrink-0", chosen && "text-primary")} />
              <span className="min-w-0 flex-1 whitespace-nowrap">{choice.label}</span>
              <span className="text-muted-foreground text-right text-sm font-normal tabular-nums">
                {withYear(choice.day)}
              </span>
            </button>
          );
        })}
      </div>
      {choices.some((choice) => choice.day === last) ? null : (
        <p className="text-muted-foreground text-sm">Adesso {untilDay(last)}.</p>
      )}
    </div>
  );
}

const GIGA = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });

/** "3,1 di 8 GB"; a month with a little traffic is not "0". */
function trafficText(total: number, limit: number): string {
  const used = total > 0 && total < 1e8 ? "meno di 0,1" : GIGA.format(total / 1e9);
  return `${used} di ${GIGA.format(limit / 1e9)} GB`;
}

function Traffic({ traffic }: { traffic: NonNullable<Page["traffic"]> }) {
  const { total, limit } = traffic;
  return (
    <div className="border-border flex min-w-0 flex-col gap-2 border-t pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="font-semibold">Traffico del mese</h3>
        <p className="whitespace-nowrap tabular-nums" data-testid="traffic">
          {trafficText(total, limit)}
        </p>
      </div>
      <Progress
        value={Math.min(100, (total / limit) * 100)}
        aria-label="Traffico usato negli ultimi 30 giorni"
        className="h-2"
      />
      <p className="text-muted-foreground text-sm">
        Quanto è passato dall’app negli ultimi 30 giorni, gratis. Se finisce, gli ospiti per un po’
        non vedono le foto; una parte resta sempre per voi.
      </p>
    </div>
  );
}

/** "Chi le vede" (design "Uscita 2"). Not shown on a database of the first release. */
export function WhoSeesCard({ page }: { page: Page }) {
  const hydrated = useHydrated();
  const { pending, act, notice } = useAct();
  const { viewing, traffic } = page;
  if (!viewing) return null;
  const disabled = pending || !hydrated || !page.canWrite;
  const save = (fields: SettingsFields, done?: string) =>
    act(
      "la modifica a chi vede le foto",
      () => saveSettings(page.version, fields),
      done ? () => toast.success(done) : undefined,
    );
  const drive = page.services.find((s) => s.kind === "drive" && s.state !== "off");
  return (
    <section aria-labelledby="chi" className={OPTION_CARD}>
      <h2 id="chi" className="text-section">
        Chi le vede
      </h2>
      <SwitchRow
        id="galleria"
        title="Gli ospiti vedono le foto di tutti"
        checked={viewing.gallery}
        disabled={disabled}
        onChange={(gallery) => save({ gallery })}
      >
        <p>
          Se lo accendete, chi apre la pagina vede foto e video di tutti, con il nome di chi li ha
          mandati. Da spento, ognuno vede solo i suoi.
        </p>
        <p>Fate prima una prova con i vostri telefoni (“Fai una prova”): lì si vede già tutto.</p>
        {viewing.gallery && !page.enabled ? (
          <p className="text-foreground font-semibold">
            La raccolta è spenta: per ora gli ospiti non vedono niente.
          </p>
        ) : null}
      </SwitchRow>
      <Until
        page={page}
        disabled={disabled}
        onChoose={(day) => save({ guests_until: day }, "Salvato.")}
      />
      <SwitchRow
        id="prima"
        title="Prima le guardiamo noi"
        checked={viewing.reviewFirst}
        disabled={disabled}
        onChange={(on) => save({ review_first: on })}
      >
        <p>
          Ogni foto nuova la vedono gli altri solo dopo il vostro sì, in Invitati, scheda Foto.
          Spegnendo, quelle in attesa restano in attesa.
        </p>
      </SwitchRow>
      {!drive ? null : drive.way === "relay" ? (
        <p className="border-border text-muted-foreground border-t pt-4 text-sm">
          Con Google Drive, da qui gli ospiti non possono guardare i video: ne vedono solo
          l’immagine.
        </p>
      ) : (
        <SwitchRow
          id="video-drive"
          title="Video salvati su Google Drive"
          checked={viewing.driveVideos}
          disabled={disabled}
          onChange={(on) => save({ drive_videos: on })}
        >
          <p>Se lo accendete, gli ospiti possono guardare anche questi video.</p>
          <p>Accendetelo se nella prova si vedono su iPhone e Android.</p>
        </SwitchRow>
      )}
      {traffic ? <Traffic traffic={traffic} /> : null}
      {notice}
    </section>
  );
}
