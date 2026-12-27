import { joinNames, TEXT_LIMITS, type InviteEvent, type Placeholder } from "@/domain/invites";
import {
  saveTheDateChanges,
  saveTheDateChangeText,
  type SaveTheDateField,
  type SaveTheDateTextProblem,
  type SentSaveTheDate,
} from "@/domain/invites/save-the-date";
import type { Channel, Note } from "../test/copy";

/** The words of the save the date (FEAT-2026-028). */

export const COPY = {
  title: "Save the date",
  open: "Prepara il save the date",
  view: "Vedi il save the date",
  optional: "Facoltativo",
  sameForAll: "La cartolina è uguale per tutti: può andare a più chat e nelle chat di gruppo.",
  notTheParty: "Non mandare quella del matrimonio in una chat dove c'è chi è solo al party.",
  unknownReach: "L'app non sa a chi è arrivata: questo è solo l'elenco di chi la riguarda.",
  music: "Accompagna l'apertura nel video da mandare in chat.",
  noCouple: "Senza il nome di almeno uno sposo non posso preparare la cartolina.",
  noDate: "Senza la data non posso preparare la cartolina da mandare.",
  periodDate: "La data è ancora un periodo: per mandare serve il giorno.",
  noTown: "Il comune non è indicato nella location: la cartolina esce senza.",
  slow: "Ci sta mettendo troppo. Puoi mandare solo il messaggio.",
  unsupported: "Questo browser non riesce a creare il video. Puoi mandare solo il messaggio.",
  videoFailed: "Non sono riuscito a creare il video. Riprova, oppure manda solo il messaggio.",
  stopped: "Video annullato.",
  shareFailed: "Non è partito. Riprova o scarica il video.",
  messageFailed: "Non è partito. Riprova, oppure usa Copia messaggio.",
  pasteBefore: "Se sotto il video manca il testo, incollalo: lo copio quando tocchi Manda in chat.",
  pasteAfter: "Se sotto il video manca il testo, incollalo: è già copiato.",
  pasteByHand: "Se sotto il video manca il testo, tocca Copia messaggio e incollalo.",
  downloaded: "Manda il video in chat con il testo, che è già copiato. Poi tocca L'ho mandato.",
  downloadedByHand: "Manda il video in chat, poi tocca Copia messaggio e incolla il testo. Alla fine tocca L'ho mandato.",
  copied: "Copiato.",
  copyFailed: "Non sono riuscito a copiare. Selezionalo e copialo da qui.",
  copyNotCounted: "Copiare il testo non segna l'invio.",
  marked: "Segnato come mandato: lo trovi in «Save the date mandati».",
  markedOpened:
    "Ho aperto WhatsApp e l'ho segnato come mandato. Se non l'hai mandato, tocca Annulla in «Save the date mandati».",
  fix: "Per mandare, correggi il testo segnato qui sopra.",
  loadError: "Non sono riuscito a caricare il save the date. Riprova.",
  stale: "Non riesco a controllare se qualcosa è cambiato. Riprovo da solo.",
  stepAction: "Segna la tappa come fatta",
  stepDone: "Tappa segnata come fatta.",
  stepOpen: "La tappa è di nuovo da fare.",
  stepFailed: "Non sono riuscito a salvare la tappa. L'invio resta segnato. Riprova.",
  stepChanged: "La tappa è cambiata nel frattempo: l'ho riletta.",
} as const;

// ---------------------------------------------------------------- "Manda una prova" (FEAT-2026-033)

export type TestChannelId = "video" | "whatsapp" | "copy";

/** No email, the card leaves by chat only; no Telegram button, which wants a link. */
export const TEST_CHANNELS: readonly Channel<TestChannelId>[] = [
  { id: "video", name: "Video in chat", detail: "Video e testo, come quello vero" },
  { id: "whatsapp", name: "WhatsApp", detail: "Senza video" },
  { id: "copy", name: "Copia", detail: "Solo il testo" },
];

export const TEST_WORDS = {
  open: "Manda una prova",
  hint: "Mandatela a voi stessi. Non conta come invio.",
  closed: "Ho chiuso la prova: la cartolina è cambiata e così non si può mandare.",
  asOnScreen: "Come la vedete adesso, con gli stessi testi.",
  testOnlyRest: "Non finisce tra i save the date mandati e la tappa resta com'è.",
  whatsappNote: "Solo il testo: questo pulsante non può allegare il video.",
  copyNote: "Solo il testo, senza video.",
  copy: "Copia messaggio",
} as const;

export const TEST_VIDEO = {
  slow: "Ci sta mettendo troppo. Potete provare solo il testo.",
  unsupported: "Questo browser non riesce a creare il video. Potete provare solo il testo.",
  failed: "Non sono riuscito a creare il video.",
  stopped: "Video annullato.",
} as const;

const NOT_COUNTED = "Non l'ho segnata tra i save the date mandati.";

export const TEST_NOTES = {
  shared: (copied: boolean): Note => ({
    tone: "ok",
    title: "Ho aperto la condivisione: la chat la scegliete voi.",
    body: `${copied ? "Se sotto il video manca il testo, incollatelo: è già copiato. " : ""}${NOT_COUNTED}`,
  }),
  downloaded: (copied: boolean): Note => ({
    tone: "ok",
    title: copied
      ? "Video scaricato. Allegatelo in chat con il testo, che è già copiato."
      : "Video scaricato. Allegatelo in chat, poi scegliete Copia e incollate il testo.",
    body: NOT_COUNTED,
  }),
  opened: { tone: "ok", title: "Ho aperto WhatsApp: la chat la scegliete voi.", body: NOT_COUNTED },
  copied: { tone: "ok", title: "Copiato.", body: NOT_COUNTED },
} as const satisfies Record<string, Note | ((copied: boolean) => Note)>;

export const EVENT_NAME: Readonly<Record<InviteEvent, string>> = { wedding: "Matrimonio", party: "Party" };

const NOUN: Partial<Record<Placeholder, string>> = {
  "{sposi}": "il nome degli sposi",
  "{data}": "la data",
  "{luogo}": "il comune",
};

const SUBJECT: Readonly<Record<SaveTheDateField, string>> = { phrase: "La frase", message: "Il messaggio" };

const limitOf = (field: SaveTheDateField): number => TEXT_LIMITS[field === "phrase" ? "phrase" : "chat"];

export function textProblemWords(problem: SaveTheDateTextProblem, field: SaveTheDateField): string {
  switch (problem.reason) {
    case "guest_link":
      return "Qui c'è il link personale di un invito: toglilo. Il save the date non porta link.";
    case "unknown_placeholder":
      return problem.token === "{ora}"
        ? "Il save the date non dice l'ora: togli «{ora}»."
        : problem.token === "{nomi}" || problem.token === "{vi}"
          ? `La cartolina è uguale per tutti: togli «${problem.token}».`
          : `«${problem.token ?? ""}» non lo conosco: scegli dai pulsanti.`;
    case "too_long":
      return `Troppo lungo: massimo ${limitOf(field)} caratteri.`;
    case "multi_line":
      return "La frase sta su una sola riga: togli gli a capo.";
    case "control_char":
      return "C'è un carattere che non posso salvare: toglilo.";
  }
}

export const missingWords = (missing: readonly Placeholder[], field: SaveTheDateField): string =>
  `${SUBJECT[field]} usa ${joinNames(missing.map((token) => NOUN[token] ?? token))}, che non c'è: toglilo per mandare.`;

export const countWords = (event: InviteEvent, count: number): string =>
  `${EVENT_NAME[event]}: ${count === 1 ? "1 persona" : `${count} persone`}`;

/** One line for every version whose last card is not true any more (AC10). */
export function changeLines(
  cards: readonly SentSaveTheDate[],
  events: readonly InviteEvent[],
  now: Readonly<{ date: string | null; town: string | null }>,
): { event: InviteEvent; text: string }[] {
  const found = events.flatMap((event) => {
    const text = saveTheDateChangeText(saveTheDateChanges(cards, event, now));
    return text ? [{ event, text }] : [];
  });
  return found.map(({ event, text }) => ({ event, text: found.length > 1 ? `${EVENT_NAME[event]}: ${text}` : text }));
}
