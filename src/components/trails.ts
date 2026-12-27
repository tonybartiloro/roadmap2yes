import { OPTIONS_SECTION_LABEL } from "./section-label";

export interface Crumb {
  href: string;
  label: string;
  /** Name from 1024 px, where the menu calls the section another way. */
  wideLabel?: string;
  /** Only below 1024 px: from there the page has its own entry in the menu. */
  only?: "narrow";
}
export type Trail = readonly Crumb[];

const OPTIONS: Crumb = { href: "/altro", label: "Altro", wideLabel: OPTIONS_SECTION_LABEL };
/** Lista nozze and Data e location are reached through "Altro" on a phone. */
const MORE: Crumb = { href: "/altro", label: "Altro", only: "narrow" };
const MONEY: Crumb = { href: "/budget", label: "Soldi" };
const GUESTS: Crumb = { href: "/invitati", label: "Invitati" };
const INVITES: Crumb = { href: "/invitati?vista=inviti", label: "Inviti" };
const PHOTOS: Crumb = { href: "/invitati/foto", label: "Foto" };
const GUEST_PHOTOS: Crumb = { href: "/altro/foto-ospiti", label: "Foto degli ospiti" };

/**
 * The pages above each inner page, from the section down: what `Breadcrumbs` shows and where its
 * arrow goes (the last one). One entry per `page.tsx` that is not a section of the menu;
 * `trails.test.ts` fails when a page has none.
 */
export const TRAILS = {
  "/altro/account": [OPTIONS],
  "/altro/aspetto": [OPTIONS],
  "/altro/avvisi": [OPTIONS],
  "/altro/foto-ospiti": [OPTIONS],
  "/altro/foto-ospiti/backblaze": [OPTIONS, GUEST_PHOTOS],
  "/altro/foto-ospiti/cloudflare": [OPTIONS, GUEST_PHOTOS],
  "/altro/foto-ospiti/drive": [OPTIONS, GUEST_PHOTOS],
  "/altro/foto-ospiti/prova": [OPTIONS, GUEST_PHOTOS],
  "/altro/giorno": [OPTIONS],
  "/altro/impostazioni": [OPTIONS],
  "/altro/info": [OPTIONS],
  "/altro/invito": [OPTIONS],
  "/altro/profili": [OPTIONS],
  "/altro/promemoria": [OPTIONS],
  "/altro/servizio-email": [OPTIONS],
  "/altro/testi-email": [OPTIONS],
  "/altro/testi-email/[email]": [
    OPTIONS,
    { href: "/altro/testi-email", label: "Testi delle email" },
  ],
  "/budget/[id]": [MONEY],
  "/budget/costi": [MONEY],
  "/budget/fornitori": [MONEY],
  "/budget/fornitori/[id]": [MONEY, { href: "/budget/fornitori", label: "Fornitori" }],
  "/budget/pagamenti": [MONEY],
  "/guida": [OPTIONS],
  "/guida/[...pagina]": [OPTIONS, { href: "/guida", label: "Guida" }],
  "/invitati/catering": [GUESTS, { href: "/invitati?vista=tavoli", label: "Tavoli" }],
  "/invitati/foto/cartoncino": [GUESTS, PHOTOS],
  "/invitati/foto/scarica": [GUESTS, PHOTOS],
  "/invitati/pagina": [GUESTS, INVITES],
  "/invitati/programma": [GUESTS, INVITES],
  "/regali": [MORE],
  "/regali/anteprima": [MORE, { href: "/regali", label: "Lista nozze" }],
  "/scelte": [MORE],
  "/scelte/[key]": [MORE, { href: "/scelte", label: "Data e location" }],
} as const satisfies Record<string, Trail>;
