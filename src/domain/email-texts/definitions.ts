/**
 * Definitions of the couple-editable email texts (FEAT-2026-020, brief defaults table, plan section 2).
 * Pure: usable in client and server code. The defaults are exact, byte for byte.
 */

export const EMAIL_KINDS = ["invite", "reminder", "digest", "recovery"] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export const EMAIL_FIELDS = ["subject", "greeting", "body"] as const;
export type EmailField = (typeof EMAIL_FIELDS)[number];

/** Limits in Unicode code points, after the trim. */
export const FIELD_LIMITS: Readonly<Record<EmailField, number>> = {
  subject: 100,
  greeting: 80,
  body: 1000,
};

export type Placeholder = "{nome}" | "{partner}";

/** Allowed per EMAIL, not per field. */
export const PLACEHOLDERS: Readonly<Record<EmailKind, readonly Placeholder[]>> = {
  invite: ["{nome}", "{partner}"],
  reminder: ["{nome}"],
  digest: ["{nome}", "{partner}"],
  recovery: ["{nome}"],
};

/** Fields the couple can change. The reminder subject is written by the app from the due tasks. */
export function isEditable(kind: EmailKind, field: EmailField): boolean {
  return !(kind === "reminder" && field === "subject");
}

export type DefaultTexts = Readonly<{ subject: string | null; greeting: string; body: string }>;

/** `subject: null` = the app writes it (reminder only). */
export const DEFAULT_TEXTS: Readonly<Record<EmailKind, DefaultTexts>> = {
  invite: {
    subject: "{partner} ti ha invitato su roadmap2yes",
    greeting: "Ciao {nome},",
    body: "{partner} ha iniziato a organizzare il vostro matrimonio e vuole farlo insieme a te. Entra per vedere cosa ha già preparato e dire la tua.",
  },
  reminder: {
    subject: null,
    greeting: "Ciao {nome},",
    body: "Ecco cosa scade. Se è già fatto, segnalalo nell'app con un tocco; se non ce la fai, puoi spostare la scadenza dal compito.",
  },
  digest: {
    subject: "Il tuo riepilogo della settimana",
    greeting: "Ciao {nome},",
    body: "Ecco cosa ti aspetta questa settimana.",
  },
  recovery: {
    subject: "Il tuo accesso a roadmap2yes",
    greeting: "Ciao,",
    body: "Ecco il tuo accesso. Apri il link per scegliere un nuovo codice d'accesso.",
  },
};

/** The stored row: null = "use the default". */
export type StoredTexts = Readonly<{
  subject: string | null;
  greeting: string | null;
  body: string | null;
}>;

/** The texts to use: every field filled (reminder subject excepted). */
export type ResolvedTexts = Readonly<{ subject: string | null; greeting: string; body: string }>;
