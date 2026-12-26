/**
 * Our short codes, said in words (plan "Codes"): what happened and what to do. Pure: page and tests.
 * A code is `{D|B|R}{step}-{word or HTTP status}`; the words come from the closed list of `lib/storage`.
 */
export type CheckKind = "drive" | "r2" | "b2";
/** The first letter of a code. */
export const CODE_LETTER: Record<CheckKind, "D" | "R" | "B"> = { drive: "D", r2: "R", b2: "B" };

/** The check file: 5 MiB + 64 KiB, so that it always travels in two parts. */
export const TEST_BYTES = 5 * 1024 * 1024 + 64 * 1024;

export const SERVICE_NAME: Record<CheckKind, string> = {
  drive: "Google Drive",
  r2: "Cloudflare",
  b2: "Backblaze",
};
/** The address part: `/altro/foto-ospiti/{slug}` and `prova?s={slug}`. */
export const SERVICE_SLUG: Record<CheckKind, "drive" | "cloudflare" | "backblaze"> = {
  drive: "drive",
  r2: "cloudflare",
  b2: "backblaze",
};
/** `?s=` of the check page; anything else is Google Drive. */
export const kindOfSlug = (slug: string | undefined): CheckKind =>
  slug === "cloudflare" ? "r2" : slug === "backblaze" ? "b2" : "drive";
export const guidePath = (kind: CheckKind) => `/altro/foto-ospiti/${SERVICE_SLUG[kind]}`;
export const checkPath = (kind: CheckKind) => `/altro/foto-ospiti/prova?s=${SERVICE_SLUG[kind]}`;

export const CODE_SHAPE = /^[DBR][1-7]-([A-Z]+(-[A-Z]+)*|\d{3})$/;

/** The step of a code (1-7); null when it is not one of ours. */
export function codeStep(code: string): number | null {
  return CODE_SHAPE.test(code) ? Number(code[1]) : null;
}

export type Explanation = { what: string; todo: string };

const SCREENSHOT =
  "Se si ripete, fate uno screenshot di questo riquadro: il codice dice che cosa non va.";

const CORS_AGAIN =
  "Su Cloudflare aprite il bucket, poi “Settings” e “CORS Policy”: cancellate il testo che c’è, incollate quello della guida, intero, e premete “Save”. Aspettate un minuto e premete “Riprova”.";
const NEW_TOKEN =
  "Su Cloudflare create una nuova chiave di accesso come al passo della guida, con “Object Read & Write” e il vostro bucket, e incollate di nuovo i due valori.";

/** What is said differently for Cloudflare. null = as for the others. */
function cloudflare(detail: string, step: number | null): Explanation | null {
  switch (detail) {
    case "CHIAVE":
    case "401":
      return {
        what: "Cloudflare non riconosce le due chiavi.",
        todo: "Controllate di aver copiato intere “Access Key ID” e “Secret Access Key”, nei campi giusti. La seconda si vede una volta sola: se non l’avete, create una nuova chiave.",
      };
    case "PERMESSO":
    case "403":
      return {
        what: "Cloudflare ha rifiutato l’operazione: la chiave non ha il permesso su questo bucket.",
        todo: `Controllate il nome del bucket. ${NEW_TOKEN}`,
      };
    case "NON-TROVATO":
    case "404":
      return {
        what: "Cloudflare non trova il bucket, cioè il contenitore delle foto.",
        todo: `Controllate che il nome sia scritto come su Cloudflare e che il bucket sia in “European Union”. ${SCREENSHOT}`,
      };
    case "INDIRIZZO":
      return {
        what: "L’indirizzo o il nome del bucket non sono scritti come li dà Cloudflare.",
        todo: "L’indirizzo comincia con “https://” e finisce con “.eu.r2.cloudflarestorage.com”. Il nome del bucket ha solo lettere minuscole, numeri e trattini. Copiateli di nuovo dalla guida.",
      };
    case "REGIONE":
      return {
        what: "Il bucket non è nella giurisdizione europea: nell’indirizzo manca “.eu”.",
        todo: "La scelta si fa solo quando si crea il bucket e non si cambia: create un nuovo bucket scegliendo “European Union” e una chiave per quello.",
      };
    case "PIENO":
      return {
        what: "Lo spazio di Cloudflare è pieno: ci fermiamo a 9,5 GB per restare nella parte gratuita.",
        todo: "Cancellate dei file dal vostro bucket, poi riprovate.",
      };
    case "LIMITE":
      return {
        what: "Cloudflare ha raggiunto un suo limite di richieste o di traffico per ora.",
        todo: `Riprovate tra qualche ora. ${SCREENSHOT}`,
      };
    case "CORS":
      return {
        what:
          step === 6
            ? "Il vostro browser non è riuscito a rileggere il file da Cloudflare: il testo CORS (la regola che lo permette) non è quello giusto."
            : "Il vostro browser non è riuscito a mandare il file a Cloudflare: il testo CORS (la regola che lo permette) manca o non è quello giusto.",
        todo: `${CORS_AGAIN} Provate anche senza estensioni che bloccano contenuti.`,
      };
    default:
      return null;
  }
}

export function explain(code: string): Explanation {
  const kind: CheckKind = code.startsWith("B") ? "b2" : code.startsWith("R") ? "r2" : "drive";
  const name = SERVICE_NAME[kind];
  const step = codeStep(code);
  const detail = code.slice(3);
  const drive = kind === "drive";
  const redo = drive
    ? "Rifate il collegamento dalla guida, incollando di nuovo Client ID e Client secret."
    : "Generate una nuova chiave principale su Backblaze e incollatela di nuovo dalla guida.";

  // Cloudflare's bucket and keys are made by the couple: what to do differs.
  const ours = kind === "r2" ? cloudflare(detail, step) : null;
  if (ours) return ours;

  switch (detail) {
    case "API-SPENTA":
      return {
        what: "Nel vostro progetto Google la “Google Drive API” non è attiva.",
        todo: "Nella guida, al passo “Attivate Google Drive”, premete “Enable”. Aspettate un paio di minuti, poi premete “Riprova”.",
      };
    case "NEGATO":
      return {
        what: "Google non ci ha dato il permesso: è stato premuto “Cancel”, oppure la casella di Google Drive è rimasta senza spunta.",
        todo: "Premete di nuovo “Collega con Google” e nella finestra di Google accettate, spuntando la casella di Drive se c’è.",
      };
    case "RICOLLEGA":
      return {
        what: "Il consenso dato a Google non vale più.",
        todo: "Rifate il collegamento dalla guida con lo stesso account e lo stesso progetto: le foto restano dove sono.",
      };
    case "CHIAVE":
    case "401":
      return {
        what: drive
          ? "Google non riconosce il Client ID o il Client secret."
          : "Backblaze non riconosce la chiave.",
        todo: drive
          ? "Controllate di averli copiati interi. Il Client secret non si rivede: se non l’avete, createne uno nuovo (la guida dice come)."
          : "Controllate di aver copiato interi keyID e applicationKey, nei campi giusti. Se avete un dubbio generatene una nuova: la applicationKey si vede una volta sola.",
      };
    case "PERMESSO":
    case "403":
      return {
        what: `${name} ha rifiutato l’operazione.`,
        todo: drive
          ? "Rifate il collegamento accettando il permesso su Google Drive. Se l’account è di lavoro o di scuola, usate un account personale."
          : "Controllate di aver incollato la chiave principale (Master Application Key), non una chiave normale, e che l’account non abbia avvisi in attesa.",
      };
    case "ALTRO-ACCOUNT":
      return {
        what: `Questo non è lo stesso account di prima: nel ${name} di prima ci sono dei file, che sparirebbero dall’app.`,
        todo: "Rifate il collegamento con l’account di prima. Per cambiare davvero, premete prima “Scollega” nella pagina delle impostazioni.",
      };
    case "PIENO":
      return {
        what: `Lo spazio di ${name} è pieno (teniamo libero un piccolo margine).`,
        todo: drive
          ? "Liberate spazio su quell’account Google (Drive, Gmail e Foto contano insieme) e vuotate il cestino, poi riprovate."
          : "Cancellate dei file da Backblaze, poi riprovate.",
      };
    case "LIMITE":
      return {
        what: `${name} ha raggiunto un suo limite di richieste o di traffico per ora.`,
        todo: `Riprovate tra qualche ora${drive ? "" : " (i limiti di Backblaze ripartono il giorno dopo)"}. ${SCREENSHOT}`,
      };
    case "429":
      return {
        what:
          step === 5
            ? "Troppe richieste, oppure il nostro spazio di passaggio del mese è finito."
            : `${name} chiede di rallentare.`,
        todo: `Riprovate tra qualche minuto. ${SCREENSHOT}`,
      };
    case "REGIONE":
      return {
        what: "L’account Backblaze non è nella regione europea.",
        todo: "La regione si sceglie solo all’iscrizione e non si cambia: create un nuovo account con un’altra email, scegliendo “EU Central”.",
      };
    case "SESSIONE":
      return step === 1
        ? {
            what: "Il ritorno da Google non è stato riconosciuto: sono passati più di dieci minuti, oppure la guida era aperta in un altro browser o a un altro indirizzo.",
            todo: "Premete “Torna alla guida” e incollate di nuovo i due codici: sono ancora validi. Se non avete più il secret, la guida dice come crearne un altro senza rifare il progetto. Poi fate tutto nella stessa scheda.",
          }
        : { what: "L’invio di prova è scaduto.", todo: `Premete “Riprova”. ${SCREENSHOT}` };
    case "CORS":
      if (step === 6) {
        return {
          what: `Il vostro browser non è riuscito a rileggere il file da ${name}: senza, non potreste scaricare tutte le foto insieme.`,
          todo: "Aspettate un minuto e premete “Riprova”. Se resta, rifate il collegamento dalla guida.",
        };
      }
      return {
        what: `Il vostro browser non è riuscito a mandare il file a ${name}.`,
        todo: drive
          ? `Provate senza estensioni che bloccano contenuti, o con un altro browser. ${SCREENSHOT}`
          : "Aspettate un minuto e premete “Riprova”: le regole appena scritte possono tardare. Provate anche senza estensioni che bloccano contenuti.",
      };
    case "CSP":
      return {
        what: "È un errore nostro, non di Google o Backblaze: la pagina ha bloccato l’invio.",
        todo: "Ricaricate la pagina. Se resta, fate uno screenshot di questo riquadro, con il codice.",
      };
    case "RETE":
    case "TEMPO":
      return {
        what:
          detail === "RETE"
            ? `Non è arrivata risposta da ${name}.`
            : `${name} ci ha messo troppo a rispondere.`,
        todo: `Controllate la connessione e premete “Riprova”. ${SCREENSHOT}`,
      };
    case "INCOMPLETO":
      return {
        what: "Il file di prova non è arrivato tutto.",
        todo: `Premete “Riprova” e tenete aperta la pagina. ${SCREENSHOT}`,
      };
    case "DIMENSIONE":
    case "HASH":
      return {
        what: "Il file riletto non è uguale a quello mandato.",
        todo: `Premete “Riprova”. ${SCREENSHOT}`,
      };
    case "RIMASTO":
      return {
        what: "Il file di prova risulta ancora presente dopo la cancellazione.",
        todo: `Premete “Riprova”. ${SCREENSHOT} Il file si chiama “roadmap2yes-prova.bin” e potete cancellarlo a mano.`,
      };
    case "NON-TROVATO":
    case "404":
      return {
        what: `${name} non trova più quello che avevamo creato.`,
        todo: `${redo} ${SCREENSHOT}`,
      };
    case "INDIRIZZO":
    case "RISPOSTA":
      return {
        what: `${name} ha risposto in un modo che non riconosciamo.`,
        todo: `Premete “Riprova” tra qualche minuto. ${SCREENSHOT}`,
      };
    default:
      return {
        what: `${name} ha risposto con un errore.`,
        todo: `Premete “Riprova” tra qualche minuto. ${SCREENSHOT}`,
      };
  }
}
