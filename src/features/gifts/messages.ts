/** The messages of the gift forms, without zod: the screens import them, `schemas.ts` too. */
import { MAX_NAME, MAX_NOTES, MAX_PERSON, MAX_WHAT } from "@/domain/gifts";

export const MESSAGES = {
  kind: "Scegli se è un regalo o una quota.",
  name: "Scrivi il nome del regalo.",
  nameLong: `Il nome può avere al massimo ${MAX_NAME} caratteri.`,
  url: "Scrivi un indirizzo che inizia con http:// o https://.",
  urlLong: `Il link può avere al massimo 2.000 caratteri.`,
  amount: "Scrivi un importo valido, come 95,50.",
  notes: `Le note possono avere al massimo ${MAX_NOTES} caratteri.`,
  promisedBy: `Il nome può avere al massimo ${MAX_PERSON} caratteri.`,
  giver: "Scrivi da chi arriva il regalo.",
  giverLong: `Il nome può avere al massimo ${MAX_PERSON} caratteri.`,
  what: "Scrivi cosa avete ricevuto, per esempio «Busta».",
  whatLong: `Il testo può avere al massimo ${MAX_WHAT} caratteri.`,
  date: "Scrivi una data che non sia nel futuro.",
  invalid: "Qualche dato non è valido: controlla e riprova.",
} as const;
