/** The thin band of "Guardala come un ospite": who is looking, and what is switched off. Plain links. */
import Link from "next/link";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Preview, PreviewOptions } from "./data";

export function previewHref({ view, answered, showOff }: PreviewOptions) {
  const query = new URLSearchParams({ come: view });
  if (answered) query.set("risposta", "si");
  if (showOff) query.set("spente", "1");
  return `/anteprima/pagina?${query}`;
}

const LIST = new Intl.ListFormat("it-IT", { style: "long", type: "conjunction" });
const LINK = "inline-flex min-h-11 items-center font-semibold underline underline-offset-4";

function Choice({
  label,
  choices,
}: {
  label: string;
  choices: { text: string; href: string; on: boolean }[];
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="border-input bg-surface grid grid-cols-2 gap-1 rounded-full border p-1"
    >
      {choices.map((choice) => (
        <Link
          key={choice.text}
          href={choice.href}
          replace
          aria-current={choice.on ? "true" : undefined}
          className={cn(
            "focus-visible:ring-ring flex min-h-11 items-center justify-center rounded-full px-2 text-center text-sm leading-4 font-semibold focus-visible:ring-2 focus-visible:outline-none",
            choice.on ? "bg-primary text-primary-foreground" : "hover:bg-muted",
          )}
        >
          {choice.text}
        </Link>
      ))}
    </div>
  );
}

export function PreviewBand({
  options,
  off,
  offWithContent,
  placeToConfirm,
}: { options: PreviewOptions } & Pick<Preview, "off" | "offWithContent" | "placeToConfirm">) {
  const to = (change: Partial<PreviewOptions>) => previewHref({ ...options, ...change });
  return (
    <nav
      aria-label="Anteprima"
      data-testid="preview-band"
      className="bg-card border-border border-b px-4 py-2 text-base"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <p className="text-sm leading-5">
            <strong className="block">Anteprima</strong>
            Famiglia di esempio, niente viene salvato.
          </p>
          <Link href="/invitati/pagina" className={cn(LINK, "gap-1 text-base")}>
            <X className="size-4" aria-hidden />
            Chiudi
          </Link>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          <Choice
            label="Chi guarda"
            choices={[
              {
                text: "Invitato a tutto",
                href: to({ view: "tutto" }),
                on: options.view === "tutto",
              },
              { text: "Solo al party", href: to({ view: "party" }), on: options.view === "party" },
            ]}
          />
          <Choice
            label="Quando guarda"
            choices={[
              {
                text: "Prima di rispondere",
                href: to({ answered: false }),
                on: !options.answered,
              },
              { text: "Dopo il sì", href: to({ answered: true }), on: options.answered },
            ]}
          />
        </div>
        {placeToConfirm ? (
          <p className="text-warning text-sm font-semibold">
            Luogo e mappa: nascosti finché non confermate il luogo.
          </p>
        ) : null}
        {off.length > 0 ? (
          <p className="text-muted-foreground text-sm" data-testid="preview-off">
            {options.showOff ? "Spente per gli ospiti" : "Spente"}: {LIST.format(off)}.{" "}
            {offWithContent ? (
              <Link href={to({ showOff: !options.showOff })} replace className={LINK}>
                {options.showOff ? "Nascondile" : "Mostra anche le parti spente"}
              </Link>
            ) : null}
          </p>
        ) : null}
      </div>
    </nav>
  );
}
