# ADR-0021 — Il service worker e la copia della pagina del giorno sul telefono

| Status   | Date       | Deciders                                                      | Related feature                                                | Supersedes |
| -------- | ---------- | ------------------------------------------------------------- | -------------------------------------------------------------- | ---------- |
| accepted | 2026-12-27 | developer (proposta); sviluppatore (sì del 2026-12-27)           | FEAT-2026-039 (`.adf/features/FEAT-2026-039/plan-giornata.md`) | —          |

## Context

- Il giorno del matrimonio la coppia deve leggere programma, numeri e tavoli anche senza rete.
- È il primo service worker dell'app: resta sui telefoni anche dopo un rilascio o un ritorno indietro.
- La copia contiene nomi e numeri di altre persone.

## Decision

1. **Una pagina, tutta in un documento.** `/giorno` è una route che risponde con un HTML completo (dati, stile, font, piccolo script): nessun file di Next. Si conserva solo quel documento.
2. **`public/sw.js`, scritto a mano**, risponde a due sole aperture di pagina: `/giorno` (rete per 3 secondi, poi la copia) e `/` (rete; senza rete, con una copia, porta a `/giorno`; il giorno stesso, fino alle 6 del mattino dopo, aspetta al massimo 4 secondi). La Home chiesta dall'app o dalla pagina stessa ("Torna all'app", `/?app=1`) aspetta sempre la rete.
3. **`X-R2Y-Giorno`**: `ok` = letta per intero, può sostituire la copia; `no` (403) = la copia si cancella. Senza intestazione (lettura a metà, errore, pausa) la copia resta e viene mostrata.
4. **Solo dopo un tocco.** Il service worker si installa accendendo la copia; spegnendola si cancella e si toglie. Gli ospiti non lo ricevono mai.
5. **Durata**: 14 giorni senza rinnovo, 3 giorni dopo il matrimonio; Esci, `/accesso` e `/su-invito` la cancellano. La Home la rinnova al massimo ogni 6 ore.
6. **Ritiro**: `docs/technical/sw-vuoto.js` pubblicato come `public/sw.js` cancella le copie e si toglie (runbook).

## Alternatives considered

| Option                                   | Pros                       | Cons                                                                  |
| ---------------------------------------- | -------------------------- | --------------------------------------------------------------------- |
| Pagina React con i file di Next in cache | stessi componenti dell'app | decine di file che cambiano nome a ogni rilascio, da tenere allineati |
| IndexedDB letto da una pagina            | dati separati dal codice   | due copie da allineare e uno schema da migrare                        |
| `experimental.useOffline` di Next        | nessun codice nostro       | non apre niente ad app chiusa                                         |

## Consequences

- **Positive.** Una copia vecchia è vecchia nei dati ma non si rompe dopo un rilascio; il resto dell'app non cambia.
- **Negative.** La pagina ha uno stile e uno script suoi, da tenere vicini a quelli dell'app. Un telefono perso e mai più in rete mostra la copia a chi lo sblocca, fino a 14 giorni.
- **Per gli avvisi (ADR-0022).** Lo stesso `sw.js` riceverà `push`: chi cancella la copia non dovrà togliere il service worker di un telefono con gli avvisi accesi.
