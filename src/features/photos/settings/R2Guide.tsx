"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { attempt } from "@/components/lost-write";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/components/use-hydrated";
import { OPTION_CARD } from "@/features/settings/card";
import { parseR2 } from "@/lib/storage/r2-address";
import { connectCloudflare, type ConnectFailure } from "./actions";
import { checkPath } from "./codes";
import { Drawing, En, Out, Step } from "./Guide";
import { CopyValue, FailureBox, Field, WarningBox, WRAP } from "./parts";
import { r2CorsText } from "./r2-cors";

const SIGN_UP = "https://dash.cloudflare.com/sign-up";
const SIGN_IN = "https://dash.cloudflare.com/login";

/** "Collega Cloudflare": the card said first, then a European bucket, its CORS text and a key for it alone. */
export function R2Guide({ origin }: { origin: string }) {
  const hydrated = useHydrated();
  const [address, setAddress] = useState("");
  const [bucket, setBucket] = useState("");
  const [keyId, setKeyId] = useState("");
  const [key, setKey] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ConnectFailure | null>(null);
  const error = (field: ConnectFailure["field"]) =>
    failure?.field === field ? failure?.message : undefined;

  /** An address pasted with the bucket after the slash fills the second field too. */
  function typedAddress(value: string) {
    setAddress(value);
    const parsed = parseR2(value);
    if (parsed.ok) setBucket(parsed.bucket);
  }

  async function submit() {
    setBusy(true);
    setFailure(null);
    const result = await attempt(() =>
      connectCloudflare({ address, bucket, keyId, key, accessCode }),
    );
    setAccessCode("");
    if (result !== "lost" && result.ok) {
      setKey("");
      // A full page load: the check page has its own content policy.
      window.location.assign(checkPath("r2"));
      return;
    }
    setBusy(false);
    setFailure(
      result === "lost"
        ? { ok: false, message: "Nessuna risposta. Controllate la connessione e riprovate." }
        : result,
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className={OPTION_CARD}>
        <h2 className="text-section">Prima di tutto</h2>
        <WarningBox>
          <p>
            <strong>
              Cloudflare può chiedere una carta o un altro metodo di pagamento anche per la parte
              gratuita.
            </strong>{" "}
            L’app si ferma a 9,5 GB, ma è un conto nostro: Cloudflare non ha un tetto di spesa. Se
            preferite di no, bastano Google Drive e Backblaze.
          </p>
        </WarningBox>
        <p>
          Usate un account Cloudflare solo per le foto: i 10 GB gratis sono di tutto l’account, e
          noi vediamo solo quello che mettiamo noi.
        </p>
        <p>
          Servono quindici minuti, meglio da un computer. Tenete questa pagina aperta in una scheda
          e fate i passi su Cloudflare in un’altra. Le schermate di Cloudflare sono in inglese e i
          nomi possono cambiare un poco.
        </p>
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
          <Step n={1} title="Iscrivetevi a Cloudflare">
            <p>
              <Out href={SIGN_UP}>dash.cloudflare.com/sign-up</Out>
            </p>
            <p>
              Scrivete email e password, poi confermate l’email. Se avete già un account,{" "}
              <Out href={SIGN_IN}>entrate</Out>.
            </p>
          </Step>
          <Step n={2} title="Accendete R2">
            <p>
              R2 è il deposito di file di Cloudflare. Nel menu a sinistra premete{" "}
              <En>R2 object storage</En> e seguite la richiesta per attivarlo (aggiunge l’
              <En>R2 subscription</En>). È qui che può chiedere la carta.
            </p>
            <Drawing
              title="il menu di Cloudflare"
              pieces={[{ menu: "R2 object storage", press: true }]}
            />
          </Step>
          <Step n={3} title="Create il contenitore delle foto, in Europa">
            <p>
              Cloudflare lo chiama <En>bucket</En>. Premete <En>Create bucket</En> e scrivete un
              nome: solo lettere minuscole, numeri e trattini, per esempio “foto-matrimonio”.
            </p>
            <WarningBox>
              <p>
                In <En>Location</En> scegliete <En>Specify jurisdiction</En> e poi{" "}
                <En>European Union</En>. <strong>Non si può cambiare dopo.</strong>
              </p>
            </WarningBox>
            <p>Lasciate spento l’accesso pubblico: le foto restano private.</p>
            <Drawing
              title="il nuovo bucket"
              pieces={[
                { field: "Bucket name", value: "foto-matrimonio" },
                { label: "Location" },
                { choice: "Specify jurisdiction", on: true },
                { field: "Jurisdiction", value: "European Union" },
                { button: "Create bucket", press: true },
              ]}
            />
          </Step>
          <Step n={4} title="Incollate il testo CORS">
            <p>
              È la regola che permette alle pagine della nostra app di mandare e rileggere i file.
              Aprite il bucket, poi <En>Settings</En>, alla voce <En>CORS Policy</En> premete{" "}
              <En>Add CORS policy</En>, scegliete <En>JSON</En>, cancellate quello che c’è,
              incollate questo testo e premete <En>Save</En>.
            </p>
            <CopyValue title="Il testo CORS, da incollare intero" value={r2CorsText(origin)} code />
          </Step>
          <Step n={5} title="Create la chiave di accesso">
            <p>
              Tornate alla pagina di <En>R2 object storage</En> e aprite <En>Manage API tokens</En>.
              Premete <En>Create Account API token</En> (quella dell’account resta valida anche se
              una persona se ne va).
            </p>
            <p>
              Come permesso scegliete <En>Object Read & Write</En>, limitato al solo bucket che
              avete creato, senza scadenza. Poi confermate.
            </p>
            <Drawing
              title="la nuova chiave"
              pieces={[
                { choice: "Object Read & Write", on: true },
                { choice: "Apply to specific buckets only", on: true },
                { field: "Bucket", value: "foto-matrimonio" },
                { field: "TTL", value: "Forever" },
                { button: "Create Account API token", press: true },
              ]}
            />
          </Step>
          <Step n={6} title="Copiate qui i quattro valori">
            <p>
              Cloudflare mostra adesso <En>Access Key ID</En> e <En>Secret Access Key</En>.{" "}
              <strong>La seconda si vede solo questa volta:</strong> non chiudete quella pagina
              prima di averle incollate. Più sotto c’è l’indirizzo per l’Europa, che comincia con
              “https://” e contiene “.eu.”: lo trovate anche nella pagina iniziale di R2.
            </p>
            <Field
              id="r2-address"
              label="Indirizzo"
              help="Finisce con “.eu.r2.cloudflarestorage.com”."
              type="text"
              inputMode="url"
              value={address}
              onChange={typedAddress}
              error={error("address")}
            />
            <Field
              id="r2-bucket"
              label="Nome del bucket"
              help="Quello scritto al passo 3."
              value={bucket}
              onChange={setBucket}
              error={error("bucket")}
            />
            <Field
              id="r2-key-id"
              label="Access Key ID"
              value={keyId}
              onChange={setKeyId}
              error={error("first")}
            />
            <Field
              id="r2-secret"
              label="Secret Access Key"
              value={key}
              onChange={setKey}
              error={error("second")}
              masked
            />
          </Step>
          <Step n={7} title="Accendete gli avvisi (consigliato)">
            <p>
              Se Cloudflare vi offre un avviso sui consumi o sulla spesa, di solito nel menu{" "}
              <En>Notifications</En> o <En>Billing</En>, accendetelo: vi scrive se qualcosa supera
              la parte gratuita.
            </p>
          </Step>
          <Step n={8} title="Collegate">
            <p>
              Controlliamo che la chiave apra il vostro bucket, poi parte la prova da sola. La
              chiave la conserviamo chiusa a chiave, e la potete cancellare su Cloudflare quando
              volete.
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
            {failure?.code ? <FailureBox code={failure.code} /> : null}
            {failure && !failure.field && !failure.code ? (
              <p role="alert" className="text-destructive font-semibold">
                {failure.message}
              </p>
            ) : null}
            <Button type="submit" className={`${WRAP} sm:self-start`} disabled={!hydrated || busy}>
              {busy ? <Loader2 aria-hidden className="motion-safe:animate-spin" /> : null}
              Collega Cloudflare
            </Button>
          </Step>
        </ol>
      </form>
    </div>
  );
}
