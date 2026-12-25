"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { attempt, lostMessage, readAgain } from "@/components/lost-write";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { OPTION_CARD } from "@/features/settings/card";
import { setPreferenceAction } from "./actions";
import type { PreferenceKind, Preferences } from "./data";

const ROWS: ReadonlyArray<{
  kind: PreferenceKind;
  label: string;
  description: string;
}> = [
  {
    kind: "reminders",
    label: "Promemoria delle scadenze",
    description:
      "Ti scriviamo 7 giorni prima e il giorno stesso, per i compiti tuoi o di entrambi con il promemoria attivo e per i pagamenti da fare.",
  },
  {
    kind: "digest",
    label: "Riepilogo del lunedì",
    description:
      "Compiti in scadenza o da recuperare, pagamenti in arrivo e novità del tuo partner. Se non c'è nulla, non ti scriviamo.",
  },
];

/**
 * The two independent switches. A change shows at once; if saving fails the switch goes back and a
 * toast says so (design §4, "l'interruttore torna indietro").
 */
export function PreferenceSwitches({ initial }: { initial: Preferences }) {
  const [values, setValues] = useState<Preferences>(initial);
  const [pending, setPending] = useState<PreferenceKind | null>(null);
  const router = useRouter();
  // Fresh data wins (read again after a lost answer), but never over a write in progress.
  const [seen, setSeen] = useState(initial);
  if (
    pending === null &&
    (seen.reminders !== initial.reminders || seen.digest !== initial.digest)
  ) {
    setSeen(initial);
    setValues(initial);
  }

  async function change(kind: PreferenceKind, label: string, enabled: boolean) {
    const before = values[kind];
    const revert = () => setValues((current) => ({ ...current, [kind]: before }));
    setValues((current) => ({ ...current, [kind]: enabled }));
    setPending(kind);
    const result = await attempt(() => setPreferenceAction({ kind, enabled }));
    setPending(null);
    if (result === "lost") {
      revert();
      toast.error(lostMessage(`la scelta «${label}»`));
      readAgain(() => router.refresh());
    } else if (!result.ok) {
      revert();
      toast.error(result.message, { description: label });
    }
  }

  return (
    <div className={OPTION_CARD}>
      <div className="divide-border flex flex-col divide-y">
        {ROWS.map(({ kind, label, description }) => (
          <div
            key={kind}
            className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor={`pref-${kind}`} className="text-base font-semibold">
                {label}
              </Label>
              <p id={`pref-${kind}-hint`} className="text-muted-foreground text-sm">
                {description}
              </p>
            </div>
            <Switch
              id={`pref-${kind}`}
              data-testid={`pref-${kind}`}
              aria-describedby={`pref-${kind}-hint`}
              checked={values[kind]}
              disabled={pending === kind}
              onCheckedChange={(checked) => void change(kind, label, checked)}
            />
          </div>
        ))}
      </div>
      <p className="text-muted-foreground text-sm">
        Le email di accesso e di invito non si possono disattivare.
      </p>
    </div>
  );
}
