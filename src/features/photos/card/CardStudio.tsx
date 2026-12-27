"use client";

import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { Segmented } from "@/components/Segmented";
import { useHydrated } from "@/components/use-hydrated";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { inviteFontClassName, inviteFonts } from "@/features/invites/fonts";
import { readChoices, saveChoices, type Choices } from "./choices";
import type { CardData } from "./data";
import { cardStyle, DEFAULT_TITLE, defaultLine, LINE_MAX, TITLE_MAX } from "./layout";
import { cardPdf, drawSheet, loadCardFonts, pdfName, type CardOptions } from "./sheet";

export type CardPage = Extract<CardData, { kind: "ok" }> & { url: string };

const PANEL = "bg-card shadow-card rounded-xl";

/** Title, what is left of it, and the field. */
function Field({
  id,
  label,
  left,
  children,
}: {
  id: string;
  label: string;
  left: number;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        <span id={`${id}-left`} className="text-muted-foreground text-sm tabular-nums">
          {left === 1 ? "Resta 1 carattere" : `Restano ${left} caratteri`}
        </span>
      </div>
      {children}
    </div>
  );
}

const Group = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-1.5">
    <p className="text-sm font-semibold" aria-hidden>
      {label}
    </p>
    {children}
  </div>
);

function Studio({ page }: { page: CardPage }) {
  const [choices, setChoices] = useState<Choices>(() => readChoices(page.weddingId));
  const [fault, setFault] = useState(false);
  const [making, setMaking] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { format, event, light } = choices;
  const title = choices.title[event];
  const line = choices.line[event];
  const proposed = { title: DEFAULT_TITLE[event], line: defaultLine(page.videos) };
  const shown = { title: title.trim() || proposed.title, line: line.trim() || proposed.line };

  const change = (next: Partial<Choices>) => {
    const all = { ...choices, ...next };
    setChoices(all);
    saveChoices(page.weddingId, all);
  };

  const options = (): CardOptions => ({
    format,
    event,
    url: page.url,
    style: cardStyle(event, page[event].style, page[event].palette, light),
    words: { names: page.names, ...shown },
  });

  useEffect(() => {
    let stale = false;
    const now = options();
    void loadCardFonts(inviteFonts, now.words).then(() => {
      if (!stale && canvas.current) drawSheet(canvas.current, inviteFonts, now);
    });
    return () => {
      stale = true;
    };
    // `options` only reads what is listed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format, event, light, shown.title, shown.line, page]);

  const download = async () => {
    setFault(false);
    setMaking(true);
    try {
      const now = options();
      await loadCardFonts(inviteFonts, now.words);
      const file = new Blob([cardPdf(inviteFonts, now)], { type: "application/pdf" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = pdfName(format);
      link.click();
      // Safari reads the address after the click
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    } catch {
      setFault(true);
    } finally {
      setMaking(false);
    }
  };

  return (
    <div
      className={`${inviteFontClassName} grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]`}
      // every choice is kept on the device as it is made: nothing here is ever unsaved (REV-9)
      data-saved
    >
      <div className="bg-muted flex min-w-0 flex-col items-center gap-3 rounded-xl p-3 md:p-6 lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1">
        {/* As large as fits whole on the screen beside the choices. */}
        <canvas
          ref={canvas}
          role="img"
          aria-label={`Anteprima del foglio A4: ${shown.title}. ${shown.line} Codice QR.`}
          className="shadow-card aspect-[210/297] w-full max-w-[420px] bg-white lg:max-w-[min(100%,calc((100dvh-13.5rem)*210/297))]"
        />
        <p className="text-muted-foreground max-w-[520px] text-center text-sm">
          Stampate a dimensioni reali. Provatene uno col telefono prima di stamparli tutti. Se
          cambiate il codice, questi non funzionano più.
        </p>
      </div>

      <div className={`${PANEL} flex min-w-0 flex-col gap-5 p-5 lg:col-start-1 lg:row-start-1`}>
        <Group label="Formato">
          <Segmented
            label="Formato"
            value={format}
            onChange={(value) => change({ format: value })}
            options={[
              { value: "four", label: "4 piccoli" },
              { value: "one", label: "1 grande" },
            ]}
            className="w-full"
          />
        </Group>
        <Group label="Stile">
          <Segmented
            label="Stile"
            value={event}
            onChange={(value) => change({ event: value })}
            options={[
              { value: "wedding", label: "Come l'invito del matrimonio" },
              { value: "party", label: "Come quello del party" },
            ]}
            className="w-full flex-col"
          />
        </Group>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <div className="min-w-0">
            <Label htmlFor="sfondo-chiaro">Sfondo chiaro</Label>
            <p id="sfondo-chiaro-nota" className="text-muted-foreground text-sm">
              Usa meno inchiostro.
            </p>
          </div>
          {/* the box around the switch gives it a target of 44 px */}
          <Switch
            id="sfondo-chiaro"
            aria-describedby="sfondo-chiaro-nota"
            checked={light}
            onCheckedChange={(value) => change({ light: value })}
            className="relative after:absolute after:-inset-2"
          />
        </div>
        <Field id="titolo" label="Titolo" left={TITLE_MAX - title.length}>
          <Input
            id="titolo"
            aria-describedby="titolo-left"
            maxLength={TITLE_MAX}
            value={title}
            placeholder={proposed.title}
            onChange={(e) => change({ title: { ...choices.title, [event]: e.target.value } })}
          />
        </Field>
        <Field id="riga" label="Riga" left={LINE_MAX - line.length}>
          <textarea
            id="riga"
            aria-describedby="riga-left"
            rows={3}
            maxLength={LINE_MAX}
            value={line}
            placeholder={proposed.line}
            onChange={(e) =>
              change({
                line: { ...choices.line, [event]: e.target.value.replace(/\s*\n\s*/g, " ") },
              })
            }
            className="border-input bg-surface text-foreground placeholder:text-muted-foreground focus-visible:ring-ring focus-visible:ring-offset-background w-full min-w-0 resize-none rounded-md border px-3 py-2 text-base focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          />
        </Field>
        <p className="text-muted-foreground -mt-2 text-sm">
          Se lasciate vuoto, usiamo il testo in grigio.
        </p>
        <Button type="button" className="w-full" disabled={making} onClick={() => void download()}>
          <Download aria-hidden />
          Scarica il PDF
        </Button>
        {fault ? (
          <p role="alert" className="text-destructive text-sm">
            Il PDF non è riuscito. Riprovate.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The choices are in the browser: the server draws only the room they take. */
export function CardStudio({ page }: { page: CardPage }) {
  return useHydrated() ? (
    <Studio page={page} />
  ) : (
    <div role="status" aria-label="Sto preparando il cartoncino" className={`${PANEL} h-96`} />
  );
}
