# FEAT-2026-039 — piano

## Punti critici
- **Significato di un colore già pubblicato.** Gli stili salvano il numero della combinazione, e di regola un numero non cambia significato. Qui cambia l'aspetto di Fioritura 2 e Champagne 1: accettato perché nessun invito e nessun save the date è ancora stato mandato. Gli id interni (`rosso`, `ambra`) restano.
- **Email con i colori del tema**: supera il punto 6 dell'ADR-0014 (nota aggiunta lì).
- Niente servizi, dipendenze, migrazioni, dati personali o costi nuovi. Merge su `main` = produzione, solo con il sì dello sviluppatore; si torna indietro con un revert.

## Soluzione
- `src/themes/catalog.ts` (Velluto) e `gen:themes`, `gen:icons`, `gen:roses`.
- `src/domain/invites/styles.ts`, `src/features/invites/scene/{roses,champagne,text}.ts`.
- `src/lib/email/templates/layout.ts`: colori da `themeId`, rose (`public/brand/email/header-*.jpg`, create da `scripts/roses.ts`), logo, piè di pagina. `guest-invite.ts`: fascia finale.

## Piano di test
| AC | Prova |
|---|---|
| 1, 4 | `src/themes`, `src/domain/invites` (contrasti); `e2e/themes.spec.ts`, `e2e/a11y.spec.ts` |
| 2, 3 | `styles.test.ts`, `InviteCard.test.tsx`, `check:flashes fioritura champagne`; scene e save the date nel browser |
| 5, 6, 7 | `templates.test.ts`, `texts.test.ts`, `tests/unit/email-golden` (solo l'HTML rifatto; oggetti, testi e intestazioni uguali); `e2e/brand.spec.ts` |
| 8 | immagini a 390 e 1440 px |

## Modifiche al piano
