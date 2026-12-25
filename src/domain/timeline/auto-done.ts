/**
 * The generated tasks the app can prove from its own data (FEAT-2026-036). The database decides
 * which of them are closed (`auto_done_tasks`); here are the words the couple reads. No name of a
 * supplier, a guest or a location: who may read only the Percorso reads these too.
 */
export interface AutoDone {
  /** Said after "Fatto: ", without the final full stop. */
  readonly reason: string;
  /** The page that shows the fact; null where the task sheet already links to it. */
  readonly link: { readonly href: string; readonly label: string } | null;
}

const supplier = (reason: string): AutoDone => ({
  reason,
  link: { href: "/budget/fornitori", label: "Vai a Fornitori" },
});
const soldi = (reason: string): AutoDone => ({
  reason,
  link: { href: "/budget", label: "Vai a Soldi" },
});
const invitati: AutoDone["link"] = { href: "/invitati", label: "Vai a Invitati" };

export const AUTO_DONE: Readonly<Record<string, AutoDone>> = {
  "scegli-il-rito": {
    reason: "avete scelto il rito",
    link: { href: "/altro/impostazioni", label: "Vai a Impostazioni nozze" },
  },
  "scegli-data-e-location": {
    reason: "avete scelto la data e la location",
    link: { href: "/scelte", label: "Vai a Data e location" },
  },
  "definisci-budget-iniziale": soldi("avete scritto il budget"),
  "conferma-location-e-caparra": soldi("la location è concordata e la caparra è pagata"),
  "lista-invitati-preliminare": { reason: "tutte le persone in lista hanno l'invito", link: null },
  "invia-partecipazioni": {
    reason: "avete mandato l'invito a tutte le persone in lista",
    link: invitati,
  },
  "raccogli-conferme": { reason: "hanno risposto tutte le persone in lista", link: null },
  "organizza-tavoli": { reason: "chi viene ha già un tavolo", link: invitati },
  "apri-lista-nozze": {
    reason: "gli invitati vedono la vostra lista nozze",
    link: { href: "/regali", label: "Vai a Regali" },
  },
  "scegli-catering": supplier("avete un accordo per il catering"),
  "scegli-musica": supplier("avete un accordo per la musica"),
  "scegli-fiori-allestimento": supplier("avete un accordo per i fiori e l'allestimento"),
  "scegli-fedi": supplier("avete un accordo per le fedi"),
};

/** Null for the couple's own tasks and for any key this version has no words for. */
export function autoDoneReason(templateKey: string | null): AutoDone | null {
  return templateKey !== null && Object.hasOwn(AUTO_DONE, templateKey)
    ? AUTO_DONE[templateKey]!
    : null;
}
