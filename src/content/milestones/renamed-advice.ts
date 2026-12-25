import { MILESTONES } from "./it";

/**
 * Old advice texts of the template: they named the sections "Scelte" and "Budget" (FEAT-2026-029
 * renamed them) or asked to tick a task that now closes by itself (FEAT-2026-036). A task keeps the
 * text it was created with and stored data is never rewritten, so they are translated when shown.
 * Keys are the old texts, word for word.
 */
const RENAMED: ReadonlyArray<readonly [old: string, key: string]> = [
  [
    "Tutto il resto ruota attorno a questa scelta. Confronta le opzioni in Scelte e registra la decisione quando l'avete presa. Spunta questa tappa solo allora.",
    "scegli-data-e-location",
  ],
  [
    "Tutto il resto ruota attorno a questa scelta. Confronta le opzioni in Data e location e registra la decisione quando l'avete presa. Spunta questa tappa solo allora.",
    "scegli-data-e-location",
  ],
  [
    "Controlla in Budget quali pagamenti restano e quando. Prepara contanti o bonifici e chi li consegna il giorno stesso.",
    "prepara-saldi-fornitori",
  ],
];

const CURRENT = new Map(
  RENAMED.map(([old, key]) => [old, MILESTONES.find((m) => m.key === key)?.advice ?? old]),
);

/** The advice to show: today's text for an untouched old template one, any other as it is. */
export function currentAdvice(advice: string | null): string | null {
  return advice === null ? null : (CURRENT.get(advice) ?? advice);
}
