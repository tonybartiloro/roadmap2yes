"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { attempt } from "@/components/lost-write";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/components/use-hydrated";
import { OPTION_CARD } from "@/features/settings/card";
import { connectB2, type ConnectFailure } from "./actions";
import { checkPath } from "./codes";
import { Drawing, En, Out, Step } from "./Guide";
import { FailureBox, Field, WarningBox, WRAP } from "./parts";

const SIGN_UP = "https://www.backblaze.com/sign-up/cloud-storage";
const SIGN_IN = "https://secure.backblaze.com/user_signin.htm";

/** "Collega Backblaze": the European region at sign-up, then the master key, used once and not kept. */
export function B2Guide() {
  const hydrated = useHydrated();
  const [keyId, setKeyId] = useState("");
  const [key, setKey] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ConnectFailure | null>(null);
  const error = (field: ConnectFailure["field"]) =>
    failure?.field === field ? failure?.message : undefined;

  async function submit() {
    setBusy(true);
    setFailure(null);
    const result = await attempt(() => connectB2({ keyId, key, accessCode }));
    setAccessCode("");
    if (result !== "lost" && result.ok) {
      setKey("");
      // A full page load: the check page has its own content policy.
      window.location.assign(checkPath("b2"));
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
        <h2 className="text-section">Prima di cominciare</h2>
        <p>
          Servono dieci minuti, meglio da un computer. Non chiede la carta di credito. Tenete questa
          pagina aperta in una scheda e fate i passi su Backblaze in un’altra.
        </p>
        <WarningBox>
          <p>
            All’iscrizione scegliete la regione <En>EU Central</En>.{" "}
            <strong>Non si può cambiare dopo:</strong> con un’altra regione serve un nuovo account.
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
          <Step n={1} title="Iscrivetevi">
            <p>
              <Out href={SIGN_UP}>backblaze.com/sign-up/cloud-storage</Out>
            </p>
            <p>
              Scrivete email e password. Alla voce <En>Region</En> scegliete <En>EU Central</En>,
              poi confermate l’iscrizione. Leggete <En>No credit card required</En>: non date
              nessuna carta.
            </p>
            <Drawing
              title="l’iscrizione"
              pieces={[
                { field: "Email Address" },
                { field: "Password" },
                { field: "Region", value: "EU Central" },
                { label: "No credit card required" },
              ]}
            />
          </Step>
          <Step n={2} title="Confermate l’email ed entrate">
            <p>
              Se Backblaze manda un’email o chiede altre conferme, fatele. Poi entrate da{" "}
              <Out href={SIGN_IN}>la pagina di accesso</Out>.
            </p>
          </Step>
          <Step n={3} title="Aprite le chiavi">
            <p>
              Nel menu a sinistra premete <En>Application Keys</En>.
            </p>
            <Drawing
              title="il menu di Backblaze"
              pieces={[{ menu: "Buckets" }, { menu: "Application Keys", press: true }]}
            />
          </Step>
          <Step n={4} title="Generate la chiave principale">
            <p>
              Nel riquadro <En>Master Application Key</En> premete{" "}
              <En>Generate New Master Application Key</En> e confermate. Se avevate già una chiave
              principale usata altrove, quella smette di funzionare e non si recupera.
            </p>
            <Drawing
              title="il riquadro della chiave principale"
              pieces={[
                { label: "Master Application Key" },
                { button: "Generate New Master Application Key", press: true },
              ]}
            />
          </Step>
          <Step n={5} title="Copiate i due valori: si vedono adesso">
            <p>
              Compaiono <En>keyID</En> e <En>applicationKey</En>.{" "}
              <strong>La applicationKey si vede solo questa volta:</strong> copiatela subito qui. Se
              la perdete, generatene un’altra.
            </p>
            <Drawing
              title="i due valori"
              pieces={[
                { field: "keyID", value: "0034f…" },
                { field: "applicationKey", value: "K003…" },
              ]}
            />
            <Field
              id="key-id"
              label="keyID"
              value={keyId}
              onChange={setKeyId}
              error={error("first")}
            />
            <Field
              id="application-key"
              label="applicationKey"
              value={key}
              onChange={setKey}
              error={error("second")}
              masked
            />
          </Step>
          <Step n={6} title="Collegate">
            <p>
              Usiamo la chiave principale una volta sola, per creare uno spazio privato e una chiave
              che apre solo quello. La chiave principale non la conserviamo. Poi parte la prova da
              sola.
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
              Collega Backblaze
            </Button>
          </Step>
        </ol>
      </form>
    </div>
  );
}
