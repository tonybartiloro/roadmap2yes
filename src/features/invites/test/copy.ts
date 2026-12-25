import type { PrepareTestResult, TestEmailReply } from "./contract";

/** Words of the sheet "Manda una prova" (FEAT-2026-030, design 4). */

export type ChannelId = "email" | "video" | "copy" | "whatsapp" | "telegram";

export type Channel<Id extends ChannelId = ChannelId> = Readonly<{ id: Id; name: string; detail: string }>;

/** In the order of the tiles. */
export const CHANNELS: readonly Channel[] = [
  { id: "email", name: "Email", detail: "A un indirizzo scritto da voi" },
  { id: "video", name: "Video in chat", detail: "Video, testo e link" },
  { id: "copy", name: "Copia", detail: "Testo e link" },
  { id: "whatsapp", name: "WhatsApp", detail: "Senza video" },
  { id: "telegram", name: "Telegram", detail: "Senza video" },
];

const LINK_72 = "Il link si apre per 72 ore e dice: «È una prova: le risposte non vengono salvate.»";
const NO_LINK_ONLY = "Solo testo e link: questo pulsante non può allegare il video.";

export const WORDS = {
  title: "Manda una prova",
  eventGroup: "Invito per",
  names: "Con i nomi di",
  where: "Dove",
  whereGroup: "Dove mandare la prova",
  address: "A quale indirizzo",
  arrives: "Che cosa arriva",
  emailBody: "L'invito animato, il testo dell'email e il pulsante",
  emailButton: "Apri l'invito",
  videoShare: "Si apre la condivisione del telefono: la chat la scegliete voi.",
  videoDownload: "Il computer non condivide video: lo scaricate e lo allegate in chat. Il testo viene copiato.",
  noLinkOnly: NO_LINK_ONLY,
  copyNote: "Solo testo e link, senza video.",
  testOnly: "È solo una prova.",
  testOnlyRest: "Non conta come invito mandato, nessun invitato riceve nulla e le risposte non vengono salvate.",
  wait: "Un attimo…",
  send: "Manda la prova",
  sendAnother: "Manda un'altra prova",
  retry: "Riprova",
  share: "Condividi la prova",
  download: "Scarica il video",
  openWhatsApp: "Apri WhatsApp",
  openTelegram: "Apri Telegram",
  copy: "Copia messaggio e link",
  textToCopy: "Messaggio da copiare",
  copyFailed: "Non sono riuscito a copiare. Selezionatelo e copiatelo da qui.",
  noDate: "Senza la data non ci sono né email né video: restano testo e link.",
  noDateLink: "Vai a Data e location",
} as const;

export const VIDEO_WORDS = {
  slow: "Ci sta mettendo troppo. Potete mandare testo e link.",
  unsupported: "Questo browser non riesce a creare il video. Potete mandare testo e link.",
  failed: "Non sono riuscito a creare il video.",
  stopped: "Video annullato.",
} as const;

export type Note = Readonly<{
  tone: "ok" | "bad" | "wait" | "draft";
  title: string;
  body?: string;
  link?: Readonly<{ href: string; label: string }>;
}>;

export const DRAFT_NOTE: Note = {
  tone: "draft",
  title: "Testi non ancora salvati",
  body: "La prova usa quello che vedete. Gli invitati ricevono quelli salvati.",
};

/** One text for the two limits: the counter does not say which one, nor when (plan, "Scostamenti" 1). */
export const LIMIT_NOTE: Note = {
  tone: "wait",
  title: "Per ora le prove per email sono finite (5 in 10 minuti, 20 al giorno).",
  body: "Riprovate fra 10 minuti o domani. In chat potete provare subito.",
};
export const LIMIT_WAIT_MS = 10 * 60 * 1000;

export const sentNote = (to: string): Note => ({
  tone: "ok",
  title: `Prova mandata a ${to}`,
  body: `Guardate anche nello spam. ${LINK_72}`,
});

export const openedNote = (app: "WhatsApp" | "Telegram"): Note => ({
  tone: "ok",
  title: `Ho aperto ${app}: la chat la scegliete voi.`,
  body: LINK_72,
});

export const COPIED_NOTE: Note = { tone: "ok", title: "Copiato.", body: LINK_72 };

export const sharedNote = (copied: boolean): Note => ({
  tone: "ok",
  title: "Ho aperto la condivisione: la chat la scegliete voi.",
  body: `${copied ? "Se sotto il video manca il testo, incollatelo: è già copiato. " : ""}${LINK_72}`,
});

export const downloadedNote = (copied: boolean): Note => ({
  tone: "ok",
  title: copied
    ? "Video scaricato. Allegatelo in chat con il testo, che è già copiato."
    : "Video scaricato. Allegatelo in chat, poi scegliete Copia e incollate il testo.",
  body: LINK_72,
});

export const failedNote = (reason: string, link?: Note["link"]): Note => ({
  tone: "bad",
  title: "La prova non è partita",
  body: `${reason} Non è cambiato niente.`,
  ...(link ? { link } : {}),
});

export const UNSURE_EMAIL: Note = { tone: "wait", title: "Non so se è partita: guarda la casella." };
export const UNSURE_SHARE: Note = { tone: "wait", title: "Non so se è partita: guarda la chat." };
export const SHARE_NOT_OPEN = "La condivisione non si è aperta.";

const TO_ACCESS = { href: "/accesso", label: "Vai all'accesso" };
const TO_OPTIONS = { href: "/altro/profili", label: "Vai a Opzioni" };
const TO_SERVICE = { href: "/altro/servizio-email", label: "Vai a Servizio email" };

type Refusal = Exclude<Extract<TestEmailReply, { kind: "refused" }>["why"], "limit">;

const REFUSED: Readonly<Record<Refusal, Readonly<{ reason: string; link?: Note["link"] }>>> = {
  session: { reason: "La sessione è scaduta: entrate di nuovo.", link: TO_ACCESS },
  forbidden: { reason: "Non avete il permesso di mandare gli inviti." },
  address: { reason: "L'indirizzo non è scritto bene." },
  off: { reason: "Le email non sono più accese, o il servizio ha un problema.", link: TO_SERVICE },
  expired: { reason: "La prova era rimasta aperta troppo a lungo: l'ho preparata di nuovo." },
  bad_request: { reason: "Qualcosa non ha funzionato. Chiudete e riaprite la prova." },
  too_big: { reason: "L'animazione è troppo pesante per un'email: provate un altro stile o altri colori." },
  rejected: { reason: "Il servizio di posta non ha accettato l'indirizzo o il messaggio." },
  unavailable: { reason: "Il servizio di posta non risponde." },
};

export const refusedNote = (why: Refusal): Note => failedNote(REFUSED[why].reason, REFUSED[why].link);

export type PrepareFailure = Extract<PrepareTestResult, { ok: false }>["why"];

/** Why there is nothing to send yet; `again` = asking once more can change the answer. */
export const PREPARE_FAILURES: Readonly<Record<PrepareFailure, Readonly<{ note: Note; again: boolean }>>> = {
  session: { note: { tone: "bad", title: "La sessione è scaduta: entrate di nuovo.", link: TO_ACCESS }, again: false },
  forbidden: { note: { tone: "bad", title: "Non avete il permesso di mandare gli inviti." }, again: false },
  no_couple: { note: { tone: "bad", title: "Mancano i vostri nomi.", link: TO_OPTIONS }, again: false },
  too_many_names: { note: { tone: "bad", title: "Troppi nomi per una prova: scegliete un altro invito." }, again: false },
  changed: { note: { tone: "bad", title: "Nel frattempo gli invitati sono cambiati." }, again: true },
  unavailable: { note: { tone: "bad", title: "Non sono riuscito a preparare la prova." }, again: true },
};
