"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Progress } from "@/components/ui/progress";
import { plural } from "@/components/format";
import { useHydrated } from "@/components/use-hydrated";
import { OPTION_CARD } from "@/features/settings/card";
import { cn } from "@/lib/utils";
import { disconnectService, pauseService } from "./actions";
import type { Page } from "./CollectionCards";
import { ConfirmDialog } from "./ConfirmDialog";
import { checkPath, explain, guidePath, SERVICE_NAME } from "./codes";
import type { ServiceView } from "./data";
import { Field, WarningBox, WRAP } from "./parts";
import { useAct } from "./use-act";

export const RELAY_WARNING =
  "Le foto passeranno dal nostro spazio: al massimo 5 GB in 30 giorni. Collegate anche Backblaze.";

const GB = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });
export const gigabytes = (bytes: number) => GB.format(bytes / 1_000_000_000);

/** The quiet actions of a connected space: words on the card's edge, no padding of their own. */
const QUIET = { variant: "link" as ButtonProps["variant"], className: `${WRAP} px-0` };

const OFFER: Record<ServiceView["kind"], string> = {
  drive: "15 GB gratis, insieme a Gmail e Google Foto.",
  r2: "Facoltativo: 10 GB gratis in più. Può chiedere una carta anche per la parte gratuita.",
  b2: "10 GB gratis in più, senza carta di credito.",
};

/** Said before "Scollega": what stays valid on the other side. */
const STILL_VALID: Record<ServiceView["kind"], string> = {
  drive: "Chiediamo anche a Google di togliere il permesso dato all’app.",
  r2: "La chiave resta valida su Cloudflare: cancellatela anche lì, nella pagina delle chiavi (“API Tokens”).",
  b2: "La chiave resta valida su Backblaze: cancellatela anche lì, in Application Keys.",
};

function status(service: ServiceView): { text: string; dot: string } {
  if (service.state === "off") return { text: "Non collegato", dot: "bg-muted-foreground" };
  if (service.failedCode) return { text: "Da ricontrollare", dot: "bg-destructive" };
  if (service.state === "paused") return { text: "Non lo usiamo più", dot: "bg-warning" };
  return { text: "Collegato", dot: "bg-success" };
}

/** A full page load: the check page has its own content policy, which belongs to the document. */
function CheckLink({ kind, label }: { kind: ServiceView["kind"]; label: string }) {
  return (
    <Button asChild variant="outline" className={WRAP}>
      <a href={checkPath(kind)}>{label}</a>
    </Button>
  );
}

function Disconnect({ service }: { service: ServiceView }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const { pending, act, notice } = useAct();
  const name = SERVICE_NAME[service.kind];
  return (
    <>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setCode("");
        }}
      >
        <AlertDialogTrigger asChild>
          <Button type="button" {...QUIET} className={`${QUIET.className} sm:ml-auto`}>
            Scollega
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Scollegare {name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {service.files > 0
                ? `Ha ${plural(service.files, "file", "file")}: restano lì, ma spariscono dall’app finché non ricollegate lo stesso account.`
                : "Cancelliamo la chiave che abbiamo salvato. Nessun file viene toccato."}{" "}
              {STILL_VALID[service.kind]}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <form
            method="post"
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              act(
                "lo scollegamento",
                () => disconnectService(service.kind, service.version, code),
                () => setOpen(false),
              );
              setCode("");
            }}
          >
            <Field
              id={`scollega-${service.kind}`}
              label="Il vostro codice di accesso"
              type="password"
              autoComplete="current-password"
              value={code}
              onChange={setCode}
            />
            <AlertDialogFooter>
              <AlertDialogCancel type="button">Annulla</AlertDialogCancel>
              <Button type="submit" disabled={pending}>
                Scollega
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
      {notice}
    </>
  );
}

function ServiceRow({
  service,
  number,
  canWrite,
}: {
  service: ServiceView;
  number: number;
  canWrite: boolean;
}) {
  const hydrated = useHydrated();
  const { pending, act, notice } = useAct();
  const name = SERVICE_NAME[service.kind];
  const { text, dot } = status(service);
  const connected = service.state !== "off";
  const relayed = service.way === "relay" && service.state === "on" && !service.failedCode;
  const percent =
    service.total && service.used !== null ? (service.used / service.total) * 100 : null;
  return (
    <li
      className="border-border flex min-w-0 flex-col gap-2 border-t pt-4"
      data-kind={service.kind}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          <span className="tabular-nums">{number}.</span> {name}
        </h3>
        <span className="bg-muted inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold">
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dot)} />
          {text}
        </span>
      </div>

      {connected ? (
        <>
          <div className="flex flex-wrap justify-between gap-x-3 text-sm tabular-nums">
            <span>
              {service.total !== null && service.used !== null
                ? `${gigabytes(service.used)} di ${gigabytes(service.total)} GB occupati`
                : "Spazio senza un limite noto"}
            </span>
            <span className="text-muted-foreground">{service.files} file</span>
          </div>
          {percent !== null ? (
            <Progress value={percent} aria-label={`Spazio occupato su ${name}`} className="h-2" />
          ) : null}
          {service.failedCode ? (
            <div className="flex flex-col gap-1 text-sm" role="alert">
              <p className="font-semibold">{explain(service.failedCode).what}</p>
              <p>{explain(service.failedCode).todo}</p>
              <p className="tabular-nums">Codice {service.failedCode}</p>
            </div>
          ) : null}
          {service.way === "relay" ? (
            <WarningBox>
              <p className="text-sm">{RELAY_WARNING}</p>
            </WarningBox>
          ) : null}
        </>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">{OFFER[service.kind]}</p>
          {service.left > 0 ? (
            <p className="text-sm">
              Ha {plural(service.left, "file", "file")} di prima: tornano se ricollegate lo stesso
              account.
            </p>
          ) : null}
        </>
      )}
      {service.checkCode ? (
        <p className="text-destructive text-sm">
          L’ultima prova non è riuscita. Codice {service.checkCode}.{" "}
          {explain(service.checkCode).todo}
        </p>
      ) : null}

      {canWrite && connected && (service.state === "paused" || service.failedCode || relayed) ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {service.state === "paused" ? (
            <CheckLink kind={service.kind} label="Usalo di nuovo" />
          ) : null}
          {service.failedCode ? <CheckLink kind={service.kind} label="Controlla di nuovo" /> : null}
          {relayed ? <CheckLink kind={service.kind} label="Riprova l'invio diretto" /> : null}
        </div>
      ) : null}
      {canWrite ? (
        <div className="flex flex-wrap items-center gap-x-4">
          {!connected ? (
            <Button asChild className={WRAP}>
              <Link href={guidePath(service.kind)}>Collega {name}</Link>
            </Button>
          ) : (
            <>
              {service.state === "on" ? (
                <ConfirmDialog
                  trigger={
                    <Button type="button" {...QUIET} disabled={pending || !hydrated}>
                      Non usarlo più
                    </Button>
                  }
                  title={`Non usare più ${name}?`}
                  description="I file nuovi non andranno più lì. Quelli già arrivati restano e si vedono."
                  confirm="Non usarlo più"
                  onConfirm={() =>
                    act("la modifica allo spazio", () =>
                      pauseService(service.kind, service.version),
                    )
                  }
                />
              ) : null}
              <Button asChild {...QUIET}>
                <Link href={guidePath(service.kind)}>Ricollega</Link>
              </Button>
              <Disconnect service={service} />
            </>
          )}
        </div>
      ) : null}
      {canWrite && connected ? (
        <p className="text-muted-foreground text-sm">
          “Ricollega” vale per lo stesso account. Per cambiarlo, prima “Scollega”.
        </p>
      ) : null}
      {notice}
    </li>
  );
}

/** "Dove stanno le foto": one list, one order, the same for photos and videos. */
export function ServicesCard({ page }: { page: Page }) {
  return (
    <section aria-labelledby="spazi" className={OPTION_CARD}>
      <div>
        <h2 id="spazi" className="text-section">
          Dove stanno le foto
        </h2>
        <p className="text-muted-foreground text-sm">
          Ogni foto e ogni video va al primo di questi che è collegato e ha posto. L’ordine non si
          cambia. Gli ospiti non lo vedono.
        </p>
      </div>
      <ol className="flex flex-col gap-4">
        {page.services.map((service, i) => (
          <ServiceRow
            key={service.kind}
            service={service}
            number={i + 1}
            canWrite={page.canWrite}
          />
        ))}
      </ol>
    </section>
  );
}
