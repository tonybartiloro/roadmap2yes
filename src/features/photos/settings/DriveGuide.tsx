"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { attempt } from "@/components/lost-write";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/components/use-hydrated";
import { OPTION_CARD } from "@/features/settings/card";
import { startDrive, type ConnectFailure } from "./actions";
import { Drawing, En, Out, Step } from "./Guide";
import { CopyValue, Field, WarningBox, WRAP, noAnswer } from "./parts";

const PERSONAL = "https://console.cloud.google.com/auth/overview/personal";
const LIBRARY = "https://console.cloud.google.com/apis/library/drive.googleapis.com";
const CLIENTS = "https://console.cloud.google.com/auth/clients";

/** "Collega Google Drive": one step at a time, with Google's own English words, and the form in the middle. */
export function DriveGuide({ returnAddress }: { returnAddress: string }) {
  const hydrated = useHydrated();
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ConnectFailure | null>(null);
  const error = (field: ConnectFailure["field"]) =>
    failure?.field === field ? failure?.message : undefined;

  async function submit() {
    setBusy(true);
    setFailure(null);
    const result = await attempt(() => startDrive({ clientId, clientSecret, accessCode }), {
      quiet: true,
    });
    setAccessCode("");
    if (result !== "lost" && result.ok) {
      // Leaving for Google: the button stays busy.
      window.location.assign(result.url);
      return;
    }
    setBusy(false);
    setFailure(result === "lost" ? { ok: false, message: noAnswer() } : result);
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className={OPTION_CARD}>
        <h2 className="text-section">Prima di cominciare</h2>
        <p>
          Serve un quarto d’ora, meglio da un computer.{" "}
          <strong>I passi da 1 a 6 si fanno sul sito di Google</strong>, in un’altra scheda: tenete
          aperta anche questa. I riquadri “Solo un disegno” mostrano che cosa cercare là. Google
          cambia ogni tanto i nomi: se un pulsante non si trova, cercatene uno simile lì vicino.
        </p>
        <WarningBox>
          <p>
            Si collega <strong>solo l’account Google che crea il progetto</strong>. La scelta{" "}
            <En>Personal mode</En> <strong>non si può annullare</strong>.
          </p>
          <p>
            Lo spazio gratuito di Google (15&nbsp;GB) è diviso con Gmail e Google Foto: meglio un
            account nuovo, usato solo per le nozze.
          </p>
        </WarningBox>
      </div>

      <form
        method="post"
        noValidate
        className={OPTION_CARD}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <ol className="flex min-w-0 flex-col gap-6">
          <Step n={1} title="Aprite la pagina di Google">
            <p>
              Apritela da qui, si apre in un’altra scheda:{" "}
              <Out href={PERSONAL}>console.cloud.google.com/auth/overview/personal</Out>
            </p>
            <p>
              Con la ricerca di Google Cloud non si trova. Se vedete “Ti diamo il benvenuto” o un
              pulsante <En it="Inizia">Get started</En>, siete in un’altra pagina: non premete nulla
              e riaprite il collegamento qui sopra.
            </p>
            <p>
              Controllate, dal tondino in alto a destra, che l’account sia quello scelto. Se è la
              prima volta Google mostra i suoi termini: leggeteli e, se vi vanno bene, accettateli.
            </p>
          </Step>
          <Step n={2} title="Su Google: un progetto nuovo">
            <p>
              Il nome proposto è <En>personal-mode-app</En>: lasciatelo. Se avete già altri progetti
              non usateli, scegliete di crearne uno nuovo.
            </p>
            <p>
              Se c’è il pulsante <En it="Crea">Create</En> premetelo e aspettate. Altrimenti andate
              avanti nella stessa pagina: il progetto nasce alla fine.
            </p>
            <Drawing
              title="la pagina Personal mode di Google"
              pieces={[
                { field: "Project name", value: "personal-mode-app" },
                { button: "Create", press: true },
              ]}
            />
          </Step>
          <Step n={3} title="Su Google: il tipo di applicazione">
            <p>
              Alla voce <En it="Tipo di applicazione">Application type</En> scegliete{" "}
              <En it="Applicazione web">Web application</En>. Se c’è una casella sugli agenti di
              intelligenza artificiale, lasciatela vuota.
            </p>
            <Drawing
              title="il tipo di applicazione"
              pieces={[
                { label: "Application type" },
                { choice: "Web application", on: true },
                { choice: "Desktop app" },
              ]}
            />
          </Step>
          <Step n={4} title="Su Google: incollate il nostro indirizzo">
            <p>
              Serve a Google per riportarvi qui: senza, il collegamento non riesce. Sotto{" "}
              <En it="URI di reindirizzamento autorizzati">Authorized redirect URIs</En> (non quella
              con “JavaScript”) premete <En it="Aggiungi URI">Add URI</En> e incollate l’indirizzo
              qui sotto, tale e quale.
            </p>
            <CopyValue title="Indirizzo di ritorno da incollare in Google" value={returnAddress} />
            <Drawing
              title="l’indirizzo di ritorno"
              pieces={[
                { label: "Authorized redirect URIs" },
                { field: "URIs 1", value: returnAddress },
                { button: "+ Add URI" },
              ]}
            />
            <p>
              Poi leggete le condizioni e, se vi vanno bene, spuntate la loro casella. Premete{" "}
              <En it="Continua">Continue</En>, oppure <En it="Crea">Create</En>.
            </p>
            <p>
              Se poi Google scrive <En>redirect_uri_mismatch</En>, l’indirizzo incollato non è
              identico: tornate qui e correggetelo.
            </p>
          </Step>
          <Step n={5} title="Copiate i due codici, da Google a qui">
            <p>
              Compare una finestra con <En it="ID client">Client ID</En> e <En>Client secret</En>.{" "}
              <strong>Il secret si vede solo questa volta.</strong> Non chiudete la finestra:
              copiate uno alla volta con il simbolo di copia e incollate qui.
            </p>
            <Drawing
              title="la finestra con i due codici"
              pieces={[
                { label: "OAuth client created" },
                { field: "Client ID", value: "123456-abc.apps.googleusercontent.com" },
                { field: "Client secret", value: "GOCSPX-…" },
              ]}
            />
            <Field
              id="client-id"
              label="Client ID"
              value={clientId}
              onChange={setClientId}
              error={error("first")}
            />
            <Field
              id="client-secret"
              label="Client secret"
              value={clientSecret}
              onChange={setClientSecret}
              error={error("second")}
              masked
            />
            <p className="text-muted-foreground text-sm">
              Avete perso il secret? Aprite <Out href={CLIENTS}>la pagina Clients</Out>, entrate nel
              client e premete <En it="Aggiungi secret">Add secret</En>.
            </p>
          </Step>
          <Step n={6} title="Su Google: attivate Google Drive">
            <p>
              Aprite <Out href={LIBRARY}>Google Drive API nella API Library</Out>. In alto deve
              esserci il progetto <En>personal-mode-app</En>. Premete <En it="Abilita">Enable</En> e
              aspettate che compaia <En it="Gestisci">Manage</En>.
            </p>
            <Drawing
              title="la pagina di Google Drive API"
              pieces={[{ label: "Google Drive API" }, { button: "Enable", press: true }]}
            />
          </Step>
          <Step n={7} title="Qui: collegate">
            <p>
              Scrivete il codice con cui entrate in roadmap2yes, poi premete il pulsante: andate su
              Google.
            </p>
            <Field
              id="access-code"
              label="Il vostro codice di accesso"
              type="password"
              autoComplete="current-password"
              value={accessCode}
              onChange={setAccessCode}
              error={error("code")}
            />
            {failure && !failure.field ? (
              <p role="alert" className="text-destructive font-semibold">
                {failure.message}
              </p>
            ) : null}
            <Button type="submit" className={`${WRAP} sm:self-start`} disabled={!hydrated || busy}>
              {busy ? <Loader2 aria-hidden className="motion-safe:animate-spin" /> : null}
              Collega con Google
            </Button>
          </Step>
          <Step n={8} title="Su Google, accettate">
            <p>
              Scegliete <strong>lo stesso account</strong>. Se c’è una casella accanto a Google
              Drive, spuntatela, poi premete <En it="Continua">Continue</En> o{" "}
              <En it="Consenti">Allow</En>. Se Google scrive che non ha verificato l’app, premete{" "}
              <En it="Avanzate">Advanced</En> e poi il collegamento con il nome del progetto: l’app
              è la vostra.
            </p>
            <Drawing
              title="il consenso di Google"
              pieces={[
                { label: "wants access to your Google Account" },
                { choice: "See, edit, create, and delete only the specific files", on: true },
                { button: "Cancel" },
                { button: "Continue", press: true },
              ]}
            />
          </Step>
          <Step n={9} title="La prova parte da sola">
            <p>
              Tornate qui e l’app manda un file di prova, lo rilegge e lo cancella. Vede solo i file
              che mette lei. Se manca qualcosa, la prova lo dice: leggete che cosa fare.
            </p>
          </Step>
        </ol>
      </form>
    </div>
  );
}
