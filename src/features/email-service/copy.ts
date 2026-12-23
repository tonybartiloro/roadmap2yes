import { GUEST_CAPS } from "@/lib/email/guest-cap";
import type { ServiceName } from "./types";

/** Italian texts of "Servizio email" (design §2.8). Never holds or builds a secret. */
export const SERVICE_LABEL: Record<ServiceName, string> = { gmail: "Gmail", resend: "Resend" };

export const COPY = {
  title: "Servizio email",
  menuDescription: "Da dove partono le email dell'app.",
  help: "Aiuto",
  choose: "Da dove partono le email",
  chooseGmail: "Gmail",
  chooseResend: "Resend, con un dominio vostro",
  off: "Le email sono spente.",
  unknown: "Non riesco a leggere le impostazioni. Riprova.",
  managed: "Le email sono gestite da chi ha installato l'app.",
  inviteOnlyTitle: "Questo spazio è su invito",
  inviteOnlyBody: "Il servizio email lo gestiscono gli sposi.",
  readOnly: "Puoi leggere queste impostazioni, ma non cambiarle.",
  unreadable: "Non riesco più a leggere la password salvata. Scrivila di nuovo.",
  unreadableKey: "Non riesco più a leggere la chiave salvata. Scrivila di nuovo.",
  refusedGmail: "Le email non partono più: Google rifiuta la password. Scrivine una nuova.",
  refusedResend: "Le email non partono più: Resend rifiuta la chiave. Scrivine una nuova.",
  refusedResendDomain:
    "Le email non partono più: il dominio non è verificato in Resend. Controllalo e rifai la prova.",
  saved: "Salvato.",
  testing: "Mando la prova…",
  working: "Un attimo…",
  stays: "Resta tutto com'era.",
  fields: {
    gmail: { address: "Indirizzo Gmail", secret: "Password per le app" },
    resend: { address: "Indirizzo sul vostro dominio", secret: "Chiave di Resend" },
    replyTo: "Indirizzo a cui rispondono",
    senderName: "Nome di chi scrive",
    guestCap: "Email agli invitati al giorno",
    code: "Il tuo codice d'accesso",
  },
  guestCapHelp: {
    gmail: `Al massimo ${GUEST_CAPS.gmail.max}. Se lo lasci vuoto vale ${GUEST_CAPS.gmail.default}.`,
    resend: `Al massimo ${GUEST_CAPS.resend.max}. Se lo lasci vuoto vale ${GUEST_CAPS.resend.default}, giusto per Resend gratuito.`,
  },
  secretHelp: {
    gmail: "Sono 16 lettere e le crea Google. Non è la password della tua casella.",
    resend: "La crei nel tuo account Resend e non si può rivedere dopo.",
  },
  codeHelp: "Serve per cambiare password, chiave o indirizzi.",
  newSecret: "Scrivine una nuova",
  keepSecret: "Tieni quella salvata",
  test: "Mandami una prova",
  save: "Salva",
  turnOff: "Spegni le email",
  clearSecret: { gmail: "Togli la password", resend: "Togli la chiave" },
  cancel: "Non ora",
  confirm: {
    switchTitle: "Cambiare servizio?",
    switchBody: (to: string, from: string) =>
      `Da adesso le email partono da ${to}. I dati di ${from} restano salvati.`,
    switchOk: (to: string) => `Passa a ${to}`,
    offTitle: "Spegnere le email?",
    offBody: "Niente promemoria, e «Hai dimenticato il codice?» non manderà il link.",
    clearTitle: "Togliere la password?",
    clearTitleKey: "Togliere la chiave?",
    clearBody: "La cancello dall'app. Se è il servizio in uso, le email si spengono.",
    clearOk: "Togli",
  },
  conflict: {
    title: "Il tuo partner ha cambiato il servizio email",
    body: "Mentre lavoravi sono cambiate le impostazioni. Guarda quelle nuove e rifai la modifica, se serve.",
    ok: "Vedi le nuove",
  },
  errors: {
    gmailAuth: "Google non accetta questa password: ricontrolla le 16 lettere.",
    resendAuth: "Resend non accetta questa chiave.",
    resendDomain: "Il dominio non è ancora verificato in Resend.",
    network: "Non riesco a collegarmi. Riprova.",
    uncertain: "Non so se è partita. Guarda la posta e riprova.",
    tooMany: "Troppe prove di fila. Riprova tra qualche minuto.",
    wrongCode: "Il codice attuale non è corretto.",
    codeNeeded: "Scrivi il tuo codice d'accesso per cambiare password, chiave o indirizzi.",
    gmailAddress: "Per Gmail serve un indirizzo che finisce con @gmail.com.",
    gmailPassword:
      "La password per le app è di 16 lettere. Copiala da Google, senza la password della casella.",
    secretNeeded: "Scrivi la password o la chiave.",
    session: "La sessione è scaduta. Entra di nuovo.",
    generic: "Non è andata a buon fine. Riprova.",
    forbidden: "Non hai il permesso di cambiare il servizio email.",
    invalidAddress: "Questo indirizzo non si può usare.",
    invalidName: "Questo nome non si può usare.",
    replyNeeded: "Scrivi l'indirizzo a cui rispondono.",
    guestCap: {
      gmail: `Scrivi un numero da 1 a ${GUEST_CAPS.gmail.max}.`,
      resend: `Scrivi un numero da 1 a ${GUEST_CAPS.resend.max}.`,
    },
    testNeeded: "Per questa modifica serve una prova: premi «Mandami una prova».",
    switchTestNeeded: "Serve una prova riuscita di meno di un giorno fa: mandane una.",
    notConfigured: "Prima salva la password o la chiave con una prova.",
  },
} as const;

export function savedOn(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Salvata";
  const text = new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Rome",
  }).format(date);
  return `Salvata il ${text}`;
}

export function testedTo(email: string): string {
  return `Prova mandata a ${email}. Se è arrivata, accendi; guarda anche nello spam.`;
}

export function runningFrom(service: ServiceName, address: string | null): string {
  return `Le email partono da ${SERVICE_LABEL[service]}${address ? `, da ${address}` : ""}.`;
}
