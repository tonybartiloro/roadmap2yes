import {
  FIELD_LIMITS,
  PLACEHOLDERS,
  type EmailField,
  type EmailKind,
  type TextReason,
} from "@/domain/email-texts";
import { PARTNER_FALLBACK_NAME } from "@/lib/display-name";
import { EMAIL_TEXT_FIELD_LABELS } from "./field-labels";
import type { PreviewKind } from "./types";

/**
 * Every visible string of "Testi delle email" (design section 1). T10 and T11 import from here and never rewrite
 * a text in a component. Plain data and pure functions: usable on server and client.
 */

// --- The six emails -----------------------------------------------------------------------------------------

export type EmailEntry = {
  slug: string;
  kind: PreviewKind;
  name: string;
  /** "Quando parte". */
  when: string;
  group: "editable" | "fixed";
};

export const EMAIL_ENTRIES: readonly EmailEntry[] = [
  {
    slug: "invito",
    kind: "invite",
    name: "Invito al partner",
    when: "Quando inviti il partner o rimandi l'invito.",
    group: "editable",
  },
  {
    slug: "promemoria",
    kind: "reminder",
    name: "Promemoria",
    when: "7 giorni prima di una scadenza e il giorno stesso.",
    group: "editable",
  },
  {
    slug: "riepilogo",
    kind: "digest",
    name: "Riepilogo del lunedì",
    when: "Ogni lunedì, se c'è qualcosa da dire.",
    group: "editable",
  },
  {
    slug: "recupero-codice",
    kind: "recovery",
    name: "Recupero del codice",
    when: 'Quando qualcuno tocca "Hai dimenticato il codice?".',
    group: "editable",
  },
  {
    slug: "codice-temporaneo",
    kind: "temp_code",
    name: "Codice temporaneo",
    when: "Quando un partner imposta un codice temporaneo per l'altro. Arriva a chi lo riceve.",
    group: "fixed",
  },
  {
    slug: "email-cambiata",
    kind: "email_changed",
    name: "Email di accesso cambiata",
    when: "Quando un partner cambia l'email con cui entra. Arriva al vecchio indirizzo.",
    group: "fixed",
  },
];

export function entryOfSlug(slug: string): EmailEntry | null {
  return EMAIL_ENTRIES.find((entry) => entry.slug === slug) ?? null;
}

export function entryOfKind(kind: PreviewKind): EmailEntry {
  return EMAIL_ENTRIES.find((entry) => entry.kind === kind)!;
}

export const LIST_COPY = {
  menuTitle: "Testi delle email",
  menuDescription: "Riscrivi le email che manda l'app.",
  title: "Testi delle email",
  backToList: "Testi delle email",
  groupEditable: "Le puoi riscrivere",
  groupFixed: "Restano come sono",
  statusDefault: "Predefinito",
  intro:
    "Qui cambi le parole delle email che manda l'app. I testi valgono per tutti e due: in Anteprima vedi come arrivano.",
  errorTitle: "Non riesco a mostrarti i testi delle email",
  errorDescription: "Quello che hai scritto non è andato perso. Riprova.",
} as const;

/** "Modificato da te il 3 dic" / "Modificato da Luca il 3 dic". `date` is already formatted (`d MMM`). */
export function modifiedLabel(
  updatedBy: "me" | "partner" | null,
  partnerName: string | null,
  date: string,
): string {
  const named = partnerName && partnerName.trim() ? `da ${partnerName.trim()}` : "dal tuo partner";
  return `Modificato ${updatedBy === "me" ? "da te" : named} il ${date}`;
}

/** The other partner's name, or "il tuo partner". `capital` for the start of a sentence. */
export function partnerLabel(partnerName: string | null, capital = false): string {
  const name = partnerName && partnerName.trim() ? partnerName.trim() : PARTNER_FALLBACK_NAME;
  return capital ? name.charAt(0).toUpperCase() + name.slice(1) : name;
}

// --- Notices ----------------------------------------------------------------------------------------------

export const EMAIL_OFF_COPY = {
  title: "Le email sono spente",
  long: "Puoi preparare i testi adesso: serviranno quando le email si accenderanno.",
  /** Shorter, no title: form and preview pages. */
  short: "Le email sono spente: i testi serviranno quando si accenderanno.",
} as const;

export const NOT_READY_COPY = {
  list: "Il salvataggio dei testi non è ancora disponibile: puoi vedere le email e l'anteprima, ma non salvare. Riprova tra un po'.",
  saveReason: "Il salvataggio non è ancora disponibile.",
} as const;

export const INVITE_ONLY_COPY = {
  title: "Questo spazio è su invito",
  body: "Non hai accesso ai testi delle email. Solo i due partner possono vederli e cambiarli.",
  testId: "email-texts-invite-only",
} as const;

/** Invite already used (B4): only `invite` and `partnerJoined`. */
export function inviteUsedNotice(partnerName: string | null): string {
  return `${partnerLabel(partnerName, true)} è già entrato: questa email non partirà più. Puoi cambiare il testo lo stesso.`;
}

export const SECURITY_COPY: Readonly<
  Record<"temp_code" | "email_changed", { reason: string; example?: string }>
> = {
  temp_code: {
    reason:
      "Questa email non si può riscrivere. Arriva a chi riceve un codice temporaneo e lo avvisa che il suo accesso è stato cambiato. Se si potesse svuotare, chi entra con l'account di un partner potrebbe nascondere proprio l'avviso.",
    example: "Esempio: Anna riceve l'email, Luca ha impostato il codice.",
  },
  email_changed: {
    reason:
      "Questa email non si può riscrivere. Arriva al vecchio indirizzo e lo avvisa che l'email di accesso è stata cambiata. Se si potesse svuotare, chi cambia l'email potrebbe nascondere l'avviso a chi la usava prima.",
  },
};

// --- Form ------------------------------------------------------------------------------------------------

export const FIELD_LABELS = EMAIL_TEXT_FIELD_LABELS as Readonly<Record<EmailField, string>>;

export const FORM_COPY = {
  tabText: "Testo",
  tabPreview: "Anteprima",
  save: "Salva",
  saving: "Salvo…",
  unsavedChanges: "Modifiche non salvate",
  emptyHelp: "Vuoto: userò il testo predefinito.",
  placeholdersIntro: "Puoi usare:",
  fixedBlockTitle: "Lo aggiunge l'app, non si cambia",
  savedToast: "Testo salvato.",
  nothingToSave: "Non c'è nulla da salvare.",
  reminderSubjectFixed: "Oggetto: lo scrive l'app e dice che cosa scade",
} as const;

/** "Inserisci {nome} in Oggetto": accessible name of a placeholder button. */
export function insertPlaceholderLabel(token: string, field: EmailField): string {
  return `Inserisci ${token} in ${FIELD_LABELS[field]}`;
}

export function charCounter(used: number, field: EmailField): string {
  return `${used}/${FIELD_LIMITS[field]}`;
}

export function overLimit(used: number, field: EmailField): string {
  const over = used - FIELD_LIMITS[field];
  return over === 1 ? "1 carattere di troppo" : `${over} caratteri di troppo`;
}

/** The fixed parts of each email, in the order the app puts them, after the couple's Testo (AC3). */
export type FixedBlock = { title: string; lines: readonly string[] };

const FIXED_FOOTER = "Piè di pagina:";
export const FIXED_BLOCKS: Readonly<Record<EmailKind, FixedBlock>> = {
  invite: {
    title: FORM_COPY.fixedBlockTitle,
    lines: [
      "«Il link vale 7 giorni (fino al …) ed è solo per questo indirizzo: lì scegli il tuo codice d'accesso.»",
      "«Se non te l'aspettavi, ignora questa email: non succede niente.»",
      "Pulsante «Entra nello spazio» e il suo link.",
      `${FIXED_FOOTER} «Questa email non si può disattivare perché è un invito.»`,
    ],
  },
  reminder: {
    title: FORM_COPY.fixedBlockTitle,
    lines: [
      "Elenco dei compiti «Tra 7 giorni» e «Oggi», con le date.",
      "Elenco «Pagamenti» con nome, importo e data, quando ce ne sono.",
      "Pulsante «Apri roadmap2yes» e il suo link. Con soli compiti apre il Percorso, con soli pagamenti la pagina Pagamenti.",
      `${FIXED_FOOTER} «Non vuoi più questi promemoria? Disattivali con un tocco: …»`,
    ],
  },
  digest: {
    title: FORM_COPY.fixedBlockTitle,
    lines: [
      "Gli elenchi «Da fare», «Pagamenti in arrivo» e «Novità di …», solo quelli che hanno qualcosa.",
      "Pulsante «Apri roadmap2yes» e il suo link.",
      `${FIXED_FOOTER} «Non vuoi più il riepilogo del lunedì? Disattivalo con un tocco: …» e «Cambi idea? Puoi riattivarlo da Opzioni > Promemoria: …»`,
    ],
  },
  recovery: {
    title: FORM_COPY.fixedBlockTitle,
    lines: [
      "«Il link vale un'ora. Se non l'hai chiesto tu, ignora questa email: senza il link nessuno può entrare.»",
      "Pulsante «Entra» e il suo link.",
      `${FIXED_FOOTER} «Questa email di accesso non si può disattivare.»`,
    ],
  },
};

// --- Field errors (AC5, AC6) ---------------------------------------------------------------------------------

const TOKEN_SHOWN = 30;

function shownToken(token: string | undefined): string {
  const value = token ?? "";
  const chars = [...value];
  return chars.length > TOKEN_SHOWN ? `${chars.slice(0, TOKEN_SHOWN).join("")}…` : value;
}

/** The message under a wrong field: one per field, the first reason (same as the server). `used` = code points of the normalised value. */
export function reasonMessage(
  reason: TextReason,
  ctx: { kind: EmailKind; field: EmailField; used?: number; token?: string },
): string {
  switch (reason) {
    case "too_long": {
      const max = FIELD_LIMITS[ctx.field];
      const over = Math.max(1, (ctx.used ?? max + 1) - max);
      return `${over === 1 ? "1 carattere di troppo" : `${over} caratteri di troppo`}: il massimo è ${max}.`;
    }
    case "multi_line":
      return "Qui va una riga sola: togli gli a capo.";
    case "control_char":
      return "C'è un carattere che non si può usare, forse arrivato da un copia e incolla. Cancella e riscrivi quella parte.";
    case "web_address":
      return "Qui non si possono scrivere indirizzi web (niente «://» né «www.»). Toglilo.";
    case "unknown_placeholder": {
      const allowed = PLACEHOLDERS[ctx.kind];
      const list =
        allowed.length === 1
          ? `Puoi usare solo ${allowed[0]}.`
          : `Puoi usare: ${allowed.join(", ")}.`;
      return `«${shownToken(ctx.token)}» non si può usare in questa email. ${list}`;
    }
    case "not_editable":
      return "Questo campo non si può cambiare.";
  }
}

/** The single `role="alert"` at the top of the form. */
export function invalidSummary(count: number): string {
  return `Controlla ${count === 1 ? "1 campo" : `${count} campi`}: non ho salvato niente.`;
}

// --- Errors that are not about a field -----------------------------------------------------------------------

export const ERROR_COPY = {
  forbidden: "Non hai il permesso di cambiare questi testi.",
  generic: "Non sono riuscito a salvare. Riprova tra un attimo.",
  /** Server action failure on an old schema. */
  notReady: NOT_READY_COPY.saveReason,
  /** The session is gone (also used when the call fails and cannot be told from a lost session). */
  session:
    "La sessione è scaduta. Apri «Accesso» in un'altra scheda e poi riprova: quello che hai scritto qui non si perde.",
  /** The network is down. */
  network:
    "Non riesco a raggiungere il servizio. Controlla la connessione e riprova: quello che hai scritto qui non si perde.",
  unreachable: "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.",
  paused: "L'app è in pausa: riprova più tardi.",
  /** Undo answered after the page was left and the texts had changed in the meantime. */
  undoConflict:
    "Nel frattempo i testi sono stati cambiati: non li ho rimessi com'erano. Riapri la pagina per vedere la versione attuale.",
} as const;

// --- Preview (1.5) -------------------------------------------------------------------------------------------

export const PREVIEW_COPY = {
  subjectLabel: "Oggetto:",
  sampleNote:
    "Nomi, date e compiti di esempio (Anna, Luca). Link e pulsanti qui non portano da nessuna parte.",
  refresh: "Aggiorna anteprima",
  loading: "Preparo l'anteprima…",
  updated: "Anteprima aggiornata.",
  previous: "Anteprima precedente",
  error: "Non sono riuscito a preparare l'anteprima. Riprova.",
  session:
    "La sessione è scaduta. Apri «Accesso» in un'altra scheda (link) e poi tocca Aggiorna: quello che hai scritto qui non si perde.",
  sessionLink: "Accesso",
  newTab: "(si apre in una nuova scheda)",
  goToFields: "Vai ai campi",
  sendTest: "Mandami una prova",
  sendingTest: "Invio in corso…",
  sentTest: (to: string) => `Prova inviata a ${to}. Se non la vedi, guarda nello spam.`,
  testUsedDefaults: (fields: string) => `Ho usato il testo predefinito per: ${fields}.`,
  sendTestOff: "Quando le email saranno accese, da qui potrai mandartene una di prova.",
  sendTestFailed: "Non sono riuscito a mandare la prova. Riprova tra un attimo.",
  iframeTitle: (emailName: string) => `Anteprima: ${emailName}`,
  /** `fields` = labels, e.g. "Oggetto, Saluto". */
  usedDefaults: (fields: string) =>
    `Nell'anteprima ho usato il testo predefinito per: ${fields}. Controlla quei campi nella scheda Testo.`,
} as const;

export function fieldNames(fields: readonly EmailField[]): string {
  return fields.map((field) => FIELD_LABELS[field]).join(", ");
}

// --- Restore and Undo (1.9) ---------------------------------------------------------------------------------

export const RESTORE_COPY = {
  button: "Torna al testo predefinito",
  help: "Rimette i testi di partenza di questa email, anche quello che hai scritto e non salvato. Hai 10 secondi per annullare.",
  done: "Testo predefinito ripristinato.",
  undo: "Annulla",
  undone: "Testi rimessi com'erano.",
} as const;

// --- Conflict (1.10) ----------------------------------------------------------------------------------------

export const CONFLICT_COPY = {
  draftSummary: "La tua bozza (puoi copiarla)",
  draftAria: (field: EmailField) => `Tua bozza: ${FIELD_LABELS[field]}`,
  /** Title of the dialog: "{partner} ha modificato {thing} {n} fa". */
  thing: "questo testo",
  /** Toast after "Annulla" in the dialog. */
  reloaded: (partner: string) => `Ho caricato la versione di ${partner}. La tua bozza è qui sotto.`,
} as const;

/** What the dialog shows for a value: the resolved text, an empty string stays empty. */
export function conflictValue(_field: string, value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function kindName(kind: EmailKind): string {
  return entryOfKind(kind).name;
}
