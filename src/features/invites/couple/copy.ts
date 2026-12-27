import { TEXT_LIMITS, joinNames, type Placeholder, type TextField, type TextProblem } from "@/domain/invites";

/** Words of the Inviti tab that are not in a component (design 2.1, 3.1, 3.2). */

export const COPY = {
  opensWhenSent: "Gli invitati vedono l'invito quando lo mandate.",
  appliesNow: "Le scelte si salvano da sole e valgono subito anche per chi ha già il link.",
  music:
    "Accompagna l'apertura e sfuma da sola alla fine. Si sente nella pagina dell'invitato, che può spegnerla, e nel video da chat. Nelle email no.",
  stopMusic: "Ferma la musica",
  readOnly: "Potete vedere gli inviti, non cambiarli.",
  chatArrives: "Così arriva in chat: il video, il messaggio e il link.",
  testHint: "Arriva solo a voi. Non conta come invio.",
  saved: "Salvato",
  undo: "Annulla",
  saveError: "Non sono riuscito a salvare. Riprova.",
  retry: "Riprova",
  loadError: "Non sono riuscito a caricare gli inviti. Riprova.",
  reset: "Torna al testo predefinito",
  sample: "Nomi di esempio, non sono veri",
  previewing: "Preparo l'anteprima…",
  videoBusy: "L'animazione torna quando il video è pronto.",
  stillOnly:
    "L'animazione non parte su questo dispositivo. Questa è la versione ferma, la stessa che vedranno gli invitati.",
} as const;

/** The four texts of the couple: the label of the field, and how a sentence calls it. */
export const TEXT_NAMES: Readonly<Record<TextField, { label: string; subject: string }>> = {
  phrase: { label: "Frase dell'invito", subject: "la frase" },
  chat: { label: "Messaggio in chat", subject: "il messaggio" },
  subject: { label: "Oggetto dell'email", subject: "l'oggetto dell'email" },
  email: { label: "Testo dell'email", subject: "il testo dell'email" },
};

const NOUN: Partial<Record<Placeholder, string>> = {
  "{sposi}": "il nome degli sposi",
  "{data}": "la data",
  "{ora}": "l'ora",
  "{luogo}": "il luogo",
};

/** The text under a field that cannot be saved (design 2.1, "Frase non valida"). */
export function problemText(problem: TextProblem, field: TextField): string {
  switch (problem.reason) {
    case "unknown_placeholder":
      return `«${problem.token ?? ""}» non lo conosco: scegli dai pulsanti.`;
    case "too_long":
      return `Troppo lunga: massimo ${TEXT_LIMITS[field]} caratteri.`;
    case "multi_line":
      return "La frase sta su una sola riga: togli gli a capo.";
    case "control_char":
      return "C'è un carattere che non posso salvare: toglilo.";
  }
}

export function missingText(token: Placeholder): string {
  return `La frase usa ${NOUN[token] ?? token}, che non c'è ancora: finché non c'è, l'invito mostra la frase predefinita. Puoi salvarla lo stesso.`;
}

/** Subject and text of the email: without the data nothing leaves (BR5). */
export function emailMissingText(tokens: readonly Placeholder[]): string {
  const names = joinNames(tokens.map((token) => NOUN[token] ?? token));
  return `Qui c'è ${names}, che non avete ancora scelto: finché manca, le email non partono. Puoi salvarlo lo stesso.`;
}

export const counter = (used: number, field: TextField): string => `${used} di ${TEXT_LIMITS[field]} caratteri`;
