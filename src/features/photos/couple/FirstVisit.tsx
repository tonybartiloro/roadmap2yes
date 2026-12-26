import Link from "next/link";
import { Cloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fromDay, untilDay } from "@/domain/photos";
import { Cover } from "@/features/photos/public/Cover";
import { cn } from "@/lib/utils";
import type { Page } from "./Cards";
import { CARD } from "./model";
import { Scenes } from "./Scenes";

const longDate = new Intl.DateTimeFormat("it-IT", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** Nothing connected yet: what this is, the three steps, and what the guests will see. */
export function FirstVisit({ page, couple }: { page: Page; couple: string[] }) {
  const { opensOn, closesOn } = page;
  const window_ =
    opensOn && closesOn
      ? `Si carica ${fromDay(opensOn)} ${untilDay(closesOn).replace(/^fino /, "")} ${closesOn.slice(0, 4)}.`
      : "Si caricherà dal giorno prima del matrimonio, quando avrete scelto la data.";
  const steps = [
    ["Collegate uno spazio gratuito", "Google Drive dà 15\u00a0GB senza spendere."],
    ["Accendete la raccolta", window_],
    [
      "Mettete il QR sui tavoli",
      "Lo salvate come immagine e lo stampate: nessuno deve iscriversi.",
    ],
  ];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px] min-[80rem]:grid-cols-[minmax(0,1fr)_380px]">
      <section aria-labelledby="foto-prima" className={cn(CARD, "flex min-w-0 flex-col gap-4")}>
        <Scenes />
        <h2 id="foto-prima" className="font-heading text-3xl text-balance">
          Le foto di tutti, in un posto solo
        </h2>
        <p className="text-muted-foreground max-w-prose">
          Gli invitati inquadrano un codice e mandano foto e video. Li ritrovate qui, in qualità
          originale, con il nome di chi li ha scattati.
        </p>
        <ol className="flex flex-col gap-3">
          {steps.map(([title, text], index) => (
            <li key={title} className="flex items-start gap-3">
              <span
                aria-hidden
                className="bg-muted text-primary grid size-8 shrink-0 place-items-center rounded-full font-semibold"
              >
                {index + 1}
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">{title}</span>
                <span className="text-muted-foreground block text-sm">{text}</span>
              </span>
            </li>
          ))}
        </ol>
        {page.canWrite ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            {/* with very large text the words go on two lines instead of out of the button */}
            <Button
              asChild
              size="lg"
              className="h-auto min-h-12 py-2 text-center whitespace-normal"
            >
              <Link href="/altro/foto-ospiti/drive">
                <Cloud aria-hidden className="max-[359px]:hidden" />
                Collega Google Drive
              </Link>
            </Button>
            <Button asChild variant="ghost" size="lg">
              <Link href="/altro/foto-ospiti">Un altro spazio</Link>
            </Button>
          </div>
        ) : null}
      </section>
      <section
        aria-labelledby="foto-ospiti-vedono"
        className={cn(CARD, "flex min-w-0 flex-col gap-3")}
      >
        <h2 id="foto-ospiti-vedono" className="font-semibold">
          Cosa vedranno gli ospiti
        </h2>
        {/* a picture of their page: nothing here can be used */}
        <div inert aria-hidden className="bg-background flex flex-col gap-3 rounded-lg p-3">
          <div className="overflow-hidden rounded-lg">
            <Cover
              style={page.look.style}
              palette={page.look.palette}
              names={couple}
              date={
                page.look.date ? longDate.format(new Date(`${page.look.date}T00:00:00Z`)) : null
              }
            />
          </div>
          <p className="font-heading text-center text-xl">Mandaci le tue foto e i video</p>
          <span className="border-input bg-surface text-muted-foreground flex h-11 items-center rounded-md border px-3">
            Come ti chiami?
          </span>
          <span className="bg-primary text-primary-foreground flex h-11 items-center justify-center rounded-full font-semibold">
            Ho capito, continua
          </span>
        </div>
        <p className="text-muted-foreground text-sm">Con i colori e lo stile dei vostri inviti.</p>
      </section>
    </div>
  );
}
