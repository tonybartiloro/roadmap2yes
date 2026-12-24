import { joinNames, type InviteEvent, type Placeholder } from "@/domain/invites";
import { formatSharedDay } from "@/features/rsvp/view";
import { addDays, todayInRome } from "@/lib/dates/plain-date";
import type { EmailAnswer, EmailBlocked, SkipReason, StopReason } from "../email/answer";
import type { ChangedPart } from "../email/seen";
import { TEXT_NAMES } from "./copy";
import type { VideoFailure } from "../files/runner";

/** Words of the emails (design 3.4). Never an address, never what the service says. */

export type Fix = Readonly<{ href: string; label: string }>;
/** What went wrong and, when there is a place to fix it, the way there. */
export type Trouble = Readonly<{ text: string; fix?: Fix }>;

const SERVICE: Fix = { href: "/altro/servizio-email", label: "Vai a Servizio email" };
export const EMAIL_OFF: Trouble = {
  text: "Le email agli invitati non sono accese. Puoi mandare il link in chat; le accendi in Opzioni.",
  fix: SERVICE,
};
export const EMAIL_UNKNOWN: Trouble = {
  text: "Non riesco a leggere le impostazioni delle email. Riprova fra poco.",
};
export const NO_DATE: Trouble = {
  text: "Senza data le email non partono: scegli la data.",
  fix: { href: "/scelte/date", label: "Vai a Data e location" },
};
export const TWICE = "Potrebbe riceverla due volte. Mandare di nuovo?";
/** Closing, or "Indietro", while one email leaves. */
export const WAIT_TO_CLOSE = "Sto mandando l'email: aspetta che finisca, poi puoi chiudere.";
export const KEEP_OPEN = "Tieni questa pagina aperta e in primo piano.";
export const DROPPED: Trouble = {
  text: "La connessione è caduta. Quando torna, controllo che cosa è partito prima di riprendere.",
};

const SKIP: Readonly<Record<SkipReason, string>> = {
  changed: "Nel frattempo l'invito è cambiato",
  no_address: "Non ha più un indirizzo",
  invalid_address: "L'indirizzo non è scritto bene",
  link: "Il link non funziona più: serve Nuovo link",
  too_many_people: "Ci sono troppe persone in un solo invito: dividi il gruppo",
  bad_gif: "L'animazione non è venuta bene",
  too_big: "L'animazione è troppo pesante",
};

const STOP: Readonly<Record<StopReason, Trouble>> = {
  session: {
    text: "La sessione è scaduta. Entra di nuovo: quello che è partito resta segnato.",
    fix: { href: "/accesso", label: "Vai all'accesso" },
  },
  forbidden: { text: "Non hai il permesso di mandare gli inviti." },
  off: { text: "Le email non sono più accese, o il servizio ha un problema.", fix: SERVICE },
  unknown: EMAIL_UNKNOWN,
  no_date: NO_DATE,
  no_couple: {
    text: "Scrivi almeno il nome di uno sposo per mandare gli inviti.",
    fix: { href: "/altro/profili", label: "Vai a Opzioni" },
  },
  archive_full: { text: "Avete già 5000 inviti in archivio, il massimo: per email non ne partono altri." },
  not_migrated: { text: "Le email agli invitati non sono ancora pronte. Riprova fra qualche minuto." },
  unavailable: { text: "Adesso non riesco a mandare. Riprova fra poco: prima controllo che cosa è partito." },
  bad_request: { text: "Qualcosa non ha funzionato. Ricarica la pagina e riprova." },
};

const NOUN: Readonly<Record<Placeholder, string>> = {
  "{nomi}": "i nomi",
  "{vi}": "ti o vi",
  "{sposi}": "il nome degli sposi",
  "{data}": "la data",
  "{ora}": "l'ora",
  "{luogo}": "il luogo",
};

export function textTrouble(input: Omit<Extract<EmailBlocked, { why: "text" }>, "kind" | "why">): Trouble {
  const name = TEXT_NAMES[input.field].subject;
  const where = `${input.field === "phrase" ? "Cosa c'è scritto" : "Messaggi"}, nella scheda Inviti (${input.event === "wedding" ? "Matrimonio" : "Party"})`;
  const subject = name.charAt(0).toUpperCase() + name.slice(1);
  return {
    text:
      input.missing.length > 0
        ? `${subject} usa ${joinNames(input.missing.map((token) => NOUN[token]))}, che non c'è ancora. Togli quel dato in ${where}, o aggiungilo.`
        : `${subject} non si può mandare così: correggilo in ${where}.`,
  };
}

const clock = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
/** "dopo le 18.40 di domani", in Italy. */
export function resumeText(at: string, now: Date): string {
  const when = new Date(at);
  const day = todayInRome(when);
  const today = todayInRome(now);
  const word =
    day === today ? "oggi" : day === addDays(today, 1) ? "domani" : null;
  return `dopo le ${clock.format(when).replace(":", ".")} ${word ? `di ${word}` : `del ${formatSharedDay(at)}`}`;
}

/** What does not leave today: the rest fits tomorrow, or it takes more days and no date is promised (AC13). */
export function laterText(input: { left: number; cap: number; now: Date }): string {
  const { left, cap, now } = input;
  const who = left === 1 ? "l'altra" : `le altre ${left}`;
  return left > cap
    ? `${who} nei giorni dopo, al massimo ${cap} al giorno`
    : `${who} ${resumeText(new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(), now)}`;
}

/** Our own limit (BR8): `left` = who still has to get it. */
export function limitText(input: { used: number; cap: number; resumeAt: string; left: number; now: Date }): string {
  const { used, cap, left } = input;
  const sent = used === 1 ? "Oggi ne è partita 1" : `Oggi ne sono partite ${used}`;
  const when = resumeText(input.resumeAt, input.now);
  if (left > cap) return `${sent} su ${cap}. Puoi riprendere ${when}: ne restano ${left}, al massimo ${cap} al giorno.`;
  const rest =
    left <= 0
      ? `Puoi riprendere ${when}.`
      : left === 1
        ? `L'altra la puoi mandare ${when}.`
        : `Le altre ${left} le puoi mandare ${when}.`;
  return `${sent} su ${cap}. ${rest}`;
}

/** The service itself said stop: it gives no time, so neither do we. */
export const SERVICE_LIMIT: Trouble = {
  text: "Il servizio di posta dice che per ora basta. Non so da che ora si può riprendere: riprova più tardi, o domani.",
};
export const SERVICE_REFUSED: Trouble = {
  text: "Il servizio di posta non accetta più le nostre email: controlla password, chiave o dominio.",
  fix: SERVICE,
};

export const GIF_TROUBLE: Readonly<Record<VideoFailure, string>> = {
  unsupported: "Questo browser non riesce a creare l'animazione. Prova da un altro telefono o dal computer.",
  "too-slow": "Su questo telefono l'animazione ci mette troppo. Prova da un altro telefono o dal computer.",
  "too-big": "L'animazione è troppo pesante per un'email. Prova un altro stile o altri colori.",
  error: "Non sono riuscito a creare l'animazione.",
};

const CHANGED: Readonly<Record<ChangedPart, string>> = {
  subject: "è cambiato l'oggetto dell'email",
  email: "è cambiato il testo dell'email",
  deadline: "è cambiato il giorno entro cui rispondere",
  address: "è cambiato l'indirizzo",
};
/** One person: what is not as it was on screen. It has been prepared again, to be looked at. */
export const changedText = (what: ChangedPart | undefined): string =>
  `Nel frattempo ${what ? CHANGED[what] : "è cambiato l'invito"}: ho preparato di nuovo l'email. Guardala e mandala.`;
/** Everybody: the words are not the ones that were on screen. The new ones are shown under this. */
export const wordsChanged = (what: ChangedPart, retry = false): Trouble => ({
  text: `Nel frattempo ${CHANGED[what]}, ${
    retry ? "quindi non ho ancora riprovato." : "quindi mi sono fermato. A chi manca non è ancora partito niente."
  } Qui sotto vedi l'email com'è adesso: se va bene, tocca ${retry ? "Riprova chi non è partito" : "Riprendi"}.`,
});
export const SEE_FIRST = "Puoi andare avanti quando l'email qui sopra è pronta.";
/** It is not ready and will not be by itself: a link that is gone, a connection that dropped. */
export const SEE_BLOCKED =
  "Così non posso andare avanti: tocca Riprova qui sopra, oppure togli la spunta a chi riceve questa email.";
/** The new words lack a datum: they wait, the others do not (BR5). */
export const withoutThem = (event: InviteEvent, others: boolean, retry: boolean): string =>
  `Se tocchi ${retry ? "Riprova chi non è partito" : "Riprendi"}${others ? " partono gli altri:" : ","} gli inviti ${
    event === "party" ? "del party" : "del matrimonio"
  } restano fuori.`;
/** Under the preview: its button opens nothing, on purpose. */
export const PREVIEW_BUTTON = "Qui il pulsante dell'email è solo da vedere: funziona nell'email che arriva.";
/** The new email was closed before it was ready. */
export const openFirst = (names: string): string => `Prima guarda l'email: tocca Anteprima email di ${names}.`;
/** The person on screen is not to be sent to any more: nobody else takes the place. */
export const NOBODY_CHOSEN = "Questa email non si può più mandare: è cambiato l'indirizzo o il gruppo. Scegli a chi mandare.";
export const ADDRESS_CHANGED = "Nel frattempo è cambiato l'indirizzo: guardalo e mandala dalla sua riga";

export const skipText = (why: SkipReason): string => SKIP[why];

/** Everything that stops everybody, but for our own limit (`limitText`). */
export function stopTrouble(answer: Exclude<Extract<EmailAnswer, { kind: "stop" }>, { why: "limit" }>): Trouble {
  if (answer.why === "text") return textTrouble(answer);
  if (answer.why === "service_limit") return SERVICE_LIMIT;
  if (answer.why === "service_refused") return SERVICE_REFUSED;
  return STOP[answer.why];
}
