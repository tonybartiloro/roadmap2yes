"use client";

import { useEffect, useId, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { stampText } from "@/domain/day";
import { todayInRome } from "@/lib/dates/plain-date";
import {
  copyState,
  copySupported,
  forgetCopy,
  keepCopy,
  renewCopy,
  type CopyState,
} from "../device-copy";

const LABEL = "Tieni una copia per quando non c'è rete";

export function savedText(savedAt: number, now = new Date()): string {
  const saved = new Date(savedAt);
  const { time, day } = stampText(saved);
  return todayInRome(saved) === todayInRome(now)
    ? `Salvata oggi alle ${time}`
    : `Salvata il ${day} alle ${time}`;
}

/** iPhone or iPad in Safari itself, not opened from the Home screen. */
function inSafariOnIos(): boolean {
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed =
    (navigator as { standalone?: boolean }).standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches === true;
  return ios && !installed;
}

/** "Su questo telefono": the switch of the copy. */
export function DeviceCopyCard({ over = false }: { over?: boolean }) {
  const id = useId();
  const [state, setState] = useState<CopyState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [supported, setSupported] = useState(true);
  const [safari, setSafari] = useState(false);

  useEffect(() => {
    void (async () => {
      setSupported(copySupported());
      setSafari(inSafariOnIos());
      setState(await copyState());
      // the page was just opened with network: a good moment to save again
      if (await renewCopy()) setState(await copyState());
    })();
  }, []);

  async function change(next: boolean) {
    if (busy) return;
    setBusy(true);
    setError(false);
    if (next) setError(!(await keepCopy()));
    else await forgetCopy();
    setState(await copyState());
    setBusy(false);
  }

  const on = state?.on ?? false;
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="bg-card shadow-card flex flex-col gap-3 rounded-lg p-4 lg:rounded-xl lg:p-5"
    >
      <h2 id={`${id}-title`} className="text-section">
        Su questo telefono
      </h2>
      {over ? (
        <p>Il matrimonio è passato: il telefono non ne tiene più una copia.</p>
      ) : supported ? (
        <div className="flex items-center justify-between gap-4">
          <label htmlFor={id} className="min-w-0 font-semibold">
            {LABEL}
          </label>
          <Switch
            id={id}
            className="relative after:absolute after:-inset-2 after:content-['']"
            checked={on}
            disabled={state === null}
            aria-disabled={busy || state === null}
            onCheckedChange={(next) => void change(next)}
          />
        </div>
      ) : (
        <p>Questo browser non può tenere una copia.</p>
      )}
      <p role="status" className="text-muted-foreground text-sm empty:hidden">
        {over ? "" : busy ? "Un momento…" : state?.savedAt ? savedText(state.savedAt) : ""}
      </p>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          Non è stato possibile salvare la copia. Controllate la rete e riprovate.
        </p>
      ) : null}
      {over ? null : (
        <>
          <p className="text-muted-foreground text-sm">
            La copia contiene programma, numeri dei fornitori, tavoli e nomi. Si cancella se uscite,
            se la spegnete e dopo il matrimonio.
          </p>
          {safari ? (
            <p className="bg-gold-soft rounded-md p-3 text-sm">
              Aggiungete l&apos;app alla schermata Home: in Safari la copia può sparire dopo 7
              giorni senza aprirla.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
