"use client";

import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { BellOff, Monitor, Smartphone, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  deviceKind,
  deviceName,
  isPhoneOrTablet,
  possibility,
  thisDevice,
  type DeviceKind,
  type Possibility,
} from "../device";
import {
  currentSubscription,
  forgetAlerts,
  readBrowser,
  rememberAlerts,
  rememberedDevice,
  subscribeHere,
} from "../subscription";
import type { TestResult } from "../run";
import { alertText } from "../texts";
import {
  removeDeviceAction,
  saveDeviceAction,
  seenAction,
  setNamesAction,
  testAlertAction,
} from "./actions";
import type { Device } from "./data";
import { InstallGuide } from "./InstallGuide";

type View = "checking" | Exclude<Possibility, "available"> | "ready" | "on" | "broken" | "unknown";

const CARD = "bg-card shadow-card flex flex-col gap-4 rounded-lg p-4 lg:rounded-xl lg:p-5";

const FAILED = "Non è stato possibile. Controllate la rete e riprovate.";

const TEST_ANSWER: Record<TestResult, string> = {
  sent: "Mandato: dovrebbe arrivare tra pochi secondi.",
  limit: "Ne avete già mandati cinque: riprovate tra qualche minuto.",
  refused: "Il servizio di notifica non lo ha accettato.",
  gone: "Questo dispositivo non era più collegato.",
  unreachable: "Non sono riuscito a mandarlo. Riprovate tra poco.",
};

const since = new Intl.DateTimeFormat("it-IT", {
  day: "numeric",
  month: "long",
  timeZone: "Europe/Rome",
});

function deniedHelp(kind: DeviceKind): string {
  if (kind === "iPhone" || kind === "iPad") {
    return "Aprite Impostazioni, poi Notifiche, poi roadmap2yes e accendete “Consenti notifiche”.";
  }
  if (kind === "Android") {
    return "Tenete premuta l'icona di roadmap2yes, oppure toccate il lucchetto accanto all'indirizzo, poi Notifiche, e consentitele.";
  }
  return "Cliccate l'icona a sinistra dell'indirizzo, poi Notifiche, e scegliete Consenti. Controllate anche che il computer lasci passare le notifiche del browser.";
}

/** A row with its switch at the right, the whole text its label. */
function SwitchRow({
  label,
  detail,
  checked,
  busy,
  onChange,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  busy: boolean;
  onChange: (next: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="block font-semibold">
          {label}
        </label>
        {detail ? (
          <p id={`${id}-detail`} className="text-muted-foreground text-sm">
            {detail}
          </p>
        ) : null}
      </div>
      <Switch
        id={id}
        className="relative after:absolute after:-inset-2 after:content-['']"
        checked={checked}
        aria-disabled={busy}
        {...(detail ? { "aria-describedby": `${id}-detail` } : {})}
        onCheckedChange={(next) => (busy ? undefined : onChange(next))}
      />
    </div>
  );
}

/** How an alert reads on the lock screen, with the names on or off. */
function Example({ names }: { names: boolean }) {
  const text = alertText(
    names ? { invites: 3, yes: 6, no: 1, who: "Famiglia Rossi" } : { invites: 3, yes: 6, no: 1 },
  );
  return (
    <figure>
      <figcaption className="text-muted-foreground mb-1.5 text-sm">
        Così lo leggete a schermo bloccato
      </figcaption>
      <div className="bg-soft flex items-center gap-3 rounded-lg p-3">
        <Image
          src="/icons/icon-192.png"
          alt=""
          width={40}
          height={40}
          unoptimized
          className="size-10 shrink-0 rounded-md"
        />
        <p className="min-w-0 leading-snug">
          <span className="text-muted-foreground block text-sm">roadmap2yes</span>
          <span className="block font-semibold">{text}</span>
        </p>
      </div>
    </figure>
  );
}

function Notice({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden
        className="bg-wine-soft text-destructive grid size-[42px] shrink-0 place-items-center rounded-full [&_svg]:size-5"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        <div className="text-muted-foreground text-sm">{children}</div>
      </div>
    </div>
  );
}

export function AlertsScreen({ publicKey, devices }: { publicKey: string; devices: Device[] }) {
  const [view, setView] = useState<View>("checking");
  const [kind, setKind] = useState<DeviceKind>("Computer");
  const [here, setHere] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);

  const heading = useRef<HTMLHeadingElement>(null);

  const check = useCallback(async () => {
    const browser = readBrowser();
    setKind(deviceKind(browser));
    const can = possibility(browser);
    if (can !== "available") {
      setView(can);
      return;
    }
    const subscription = await currentSubscription();
    const seen = await seenAction(subscription?.endpoint ?? null).catch(() => null);
    if (!seen) {
      setView(subscription && rememberedDevice() ? "unknown" : "ready");
      return;
    }
    const known = subscription && browser.permission === "granted" ? seen.id : null;
    setHere(seen.id);
    if (known) {
      rememberAlerts(known);
      setView("on");
    } else {
      setView(rememberedDevice() ? "broken" : "ready");
    }
  }, []);

  useEffect(() => {
    void (async () => check())();
    // back from the settings of the phone: the permission may have changed
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [check]);

  async function turnOn(fresh: boolean) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setAnswer(null);
    try {
      // first thing in the tap: an iPhone refuses a question asked later
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setView(permission === "denied" ? "denied" : "ready");
        return;
      }
      const subscribed = await subscribeHere(publicKey, fresh);
      const saved = await saveDeviceAction({ ...subscribed, kind });
      if (!saved.ok) throw new Error("not_saved");
      // a new address is a new row: the one this browser had goes, or it would be called for ever
      const old = here ?? rememberedDevice();
      if (old && devices.some((device) => device.id === old) && old !== saved.id) {
        await removeDeviceAction(old).catch(() => false);
      }
      rememberAlerts(saved.id);
      setHere(saved.id);
      setView("on");
      // the button just tapped is gone
      if (fresh) heading.current?.focus();
    } catch {
      setError(FAILED);
      if (!fresh) await forgetAlerts();
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setAnswer(null);
    const removed = await removeDeviceAction(id).catch(() => false);
    if (!removed) setError(FAILED);
    else if (id === here) {
      await forgetAlerts();
      setHere(null);
      setView("ready");
    }
    // the row, and its button, are gone
    if (removed) heading.current?.focus();
    setBusy(false);
  }

  async function names(next: boolean) {
    if (busy || !here) return;
    setBusy(true);
    setError(null);
    if (!(await setNamesAction(here, next).catch(() => false))) setError(FAILED);
    setBusy(false);
  }

  async function test() {
    if (busy || !here) return;
    setBusy(true);
    setAnswer(null);
    setError(null);
    const result = await testAlertAction(here).catch((): TestResult => "unreachable");
    setAnswer(TEST_ANSWER[result]);
    if (result === "refused" || result === "gone") setView("broken");
    setBusy(false);
  }

  const what = thisDevice(kind);
  const mine = devices.find((device) => device.id === here);
  const DeviceIcon = isPhoneOrTablet(kind) ? Smartphone : Monitor;
  // a refused device reads as broken until it is switched on again
  const shown: View = view === "on" && mine?.refused ? "broken" : view;
  return (
    <>
      <p>
        Quando un invitato risponde ve lo diciamo con un avviso, anche con l&apos;app chiusa. Ognuno
        li accende sui suoi dispositivi.
      </p>
      <section aria-label={`Su questo ${what}`} className={CARD} data-state={shown}>
        <h2 ref={heading} tabIndex={-1} className="text-section outline-none">
          Su questo {what}
        </h2>
        {shown === "checking" ? (
          <p role="status" className="text-muted-foreground">
            Un momento…
          </p>
        ) : null}
        {shown === "install" ? (
          <>
            <p>
              Su {what === "iPad" ? "iPad" : "iPhone"} gli avvisi arrivano solo dall&apos;app
              aggiunta alla schermata Home. Si fa una volta, in tre passi.
            </p>
            <InstallGuide />
          </>
        ) : null}
        {shown === "old" || shown === "unsupported" ? (
          <Notice icon={<BellOff />} title={`Su questo ${what} gli avvisi non ci sono`}>
            {shown === "old"
              ? "Servono almeno iOS 16.4: aggiornate da Impostazioni, Generali, Aggiornamento software."
              : "Questo browser non sa riceverli. Provate con una versione recente di Chrome, Edge, Firefox o Safari, fuori dalla navigazione privata e non da dentro un'altra app."}
          </Notice>
        ) : null}
        {shown === "denied" ? (
          <Notice icon={<BellOff />} title="Gli avvisi sono bloccati">
            {deniedHelp(kind)} Poi tornate in questa pagina.
          </Notice>
        ) : null}
        {shown === "unknown" ? (
          <Notice icon={<TriangleAlert />} title="Non riesco a controllare gli avvisi">
            Controllate la rete e riaprite la pagina.
          </Notice>
        ) : null}
        {shown === "broken" ? (
          <>
            <Notice
              icon={<TriangleAlert />}
              title={`Gli avvisi non arrivano più su questo ${what}`}
            >
              Riaccendeteli con un tocco.
            </Notice>
            <Button className="self-start" aria-disabled={busy} onClick={() => void turnOn(true)}>
              Riaccendi
            </Button>
          </>
        ) : null}
        {shown === "ready" || shown === "on" ? (
          <SwitchRow
            label={`Avvisami su questo ${what}`}
            {...(shown === "ready"
              ? { detail: `Vi verrà chiesto il permesso di mandare notifiche.` }
              : {})}
            checked={shown === "on"}
            busy={busy}
            onChange={(next) => void (next ? turnOn(false) : here ? remove(here) : undefined)}
          />
        ) : null}
        {shown === "on" && mine ? (
          <>
            <div className="border-border border-t pt-4">
              <SwitchRow
                label="Scrivi chi ha risposto"
                detail="Il nome si legge anche a schermo bloccato. Diete e allergie non compaiono mai."
                checked={mine.showNames}
                busy={busy}
                onChange={(next) => void names(next)}
              />
            </div>
            <Example names={mine.showNames} />
            <Button
              variant="outline"
              className="self-stretch sm:self-start"
              aria-disabled={busy}
              onClick={() => void test()}
            >
              Manda un avviso di prova
            </Button>
          </>
        ) : null}
        <p role="status" className="text-sm empty:hidden">
          {answer}
        </p>
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </section>
      {devices.length > 0 ? (
        <section aria-labelledby="push-devices" className={CARD}>
          <h2 id="push-devices" className="text-section">
            I vostri dispositivi
          </h2>
          <ul className="divide-border -my-2 divide-y">
            {devices.map((device, index) => {
              const Icon =
                device.id === here
                  ? DeviceIcon
                  : isPhoneOrTablet(device.kind as DeviceKind)
                    ? Smartphone
                    : Monitor;
              const name = deviceName(device.kind);
              const date = since.format(new Date(device.since));
              // two alike would have buttons with the same name
              const alike = devices
                .slice(0, index)
                .filter(
                  (one) =>
                    one.id !== here &&
                    deviceName(one.kind) === name &&
                    since.format(new Date(one.since)) === date,
                ).length;
              const which =
                device.id === here
                  ? `${name} (questo dispositivo), acceso dal ${date}`
                  : `${name}, acceso dal ${date}${alike ? `, n. ${alike + 1}` : ""}`;
              return (
                <li key={device.id} className="flex items-center gap-3 py-3">
                  <Icon aria-hidden className="size-6 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{name}</p>
                    <p className="text-muted-foreground text-sm">
                      {device.id === here ? "Questo dispositivo, acceso" : "Acceso"} dal {date}
                      {device.refused ? ". Gli avvisi non arrivano" : ""}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Togli ${which}`}
                    aria-disabled={busy}
                    onClick={() => void remove(device.id)}
                  >
                    Togli
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}
