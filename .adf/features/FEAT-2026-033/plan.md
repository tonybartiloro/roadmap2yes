# FEAT-2026-033 — piano

## Punti critici
Nessuno: niente servizi, dipendenze, migrazioni, dati personali o costi nuovi. La prova non chiama il server. Rilascio: merge su `main` = produzione, con il sì dello sviluppatore; si torna indietro con un revert.

## Soluzione
- **Prova.** `save-the-date/SaveTheDateTestSheet.tsx`, aperto da `SaveTheDateSheet`. Riceve contenuto, testo e il video del foglio (`useVideo` resta uno solo): aprire la prova sul canale video vale come "Prepara il video". Condivide con `shareVideo` e un segno vuoto (`NO_MARK`), quindi nessuna scrittura.
- **Pezzi in comune** con la prova dell'invito, estratti da `TestInviteSheet` senza cambiarne l'aspetto: `couple/test-sheet-parts.tsx` (cornice, tessere dei canali, esito, riga "È solo una prova").
- **Percorso:** `TaskRow` (cerchio) e `Notices` (due suggerimenti, poi il resto).
- **Sala:** `spreadAll` in `domain/guests/room.ts`; `placeTables` la usa solo senza `ids`.
- **Invitati:** `changeTab` toglie `vista` quando la scheda nuova non è quella dell'indirizzo.
- **Opzioni:** due copie della riga Guida, una per larghezza, come fa `HubCards`; via `reading-flow`.

## Passi
1. Difetti. 2. Prova. 3. Guida. 4. Prove, revisione, richiesta.

## Piano di test
| AC | Prova |
|---|---|
| 1-5 | `SaveTheDateSheet.test.tsx`; `e2e/save-the-date.spec.ts` su telefono e computer (nessuna riga nel database, axe, 320 px) |
| 6, 7 | test dei componenti; controllo a occhio nel tema Velluto |
| 8 | `room.test.ts`; `e2e/invitati.sala.desktop.spec.ts` |
| 9 | `room.test.tsx`, `invites-tab.test.tsx` |
| 10 | `altro/page.test.tsx`; ordine di Tab nel browser |

## Modifiche al piano
