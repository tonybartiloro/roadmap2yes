# ADR-0022 — Avvisi sul telefono: Web Push scritto in casa, dopo la risposta all'ospite

| Status   | Date       | Deciders                                                      | Related feature                                                | Supersedes |
| -------- | ---------- | ------------------------------------------------------------- | -------------------------------------------------------------- | ---------- |
| accepted | 2026-12-27 | developer (proposta); sviluppatore (sì del 2026-12-27)           | FEAT-2026-039 (`.adf/features/FEAT-2026-039/plan-giornata.md`) | —          |

## Context

- La coppia vuole sapere subito quando un invitato risponde, senza costi e senza nuovi fornitori.
- La risposta dell'ospite non deve mai rallentare, fallire o mostrare qualcosa per colpa degli avvisi.
- Il server riceve dal browser un indirizzo da chiamare: non deve poter essere usato per chiamarne altri.

## Decision

1. **Web Push scritto con `node:crypto`** (RFC 8291 e 8292), provato sull'esempio dell'appendice A: nessuna dipendenza. Il corpo ha la forma del Declarative Web Push; il service worker di ADR-0021 lo mostra altrove.
2. **Indirizzi solo dei servizi noti** (`*.push.apple.com`, `fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`), `https`, senza porta né credenziali, controllati dal database e di nuovo prima di inviare; i rimandi non si seguono.
3. **Chiavi VAPID per matrimonio**, generate dal server; la privata è nella cassetta cifrata (ADR-0010, etichetta `r2y-web-push:v1`). Se il segreto del server cambia, chiavi nuove e dispositivi da riaccendere.
4. **Tre tabelle** (`push_keys`, `push_devices`, `private.push_answers`). La coppia legge dei dispositivi solo poche colonne (mai indirizzo e chiavi) e scrive con funzioni. Chi cambia il proprio codice scollega gli altri dispositivi: i loro avvisi si tolgono (`push_keep_only`, chiamata dall'azione con l'indirizzo del dispositivo in uso; senza indirizzo si tolgono tutti). Il server usa solo cinque funzioni `push_*` con la chiave segreta: **decimo ambito**, `src/features/alerts/push-store.ts`.
5. **Dopo la risposta**: `after()` segna le risposte nuove, aspetta 30 secondi e manda un avviso per raffica. Ciò che non parte esce con il giro del mattino (`/api/cron/daily`). Contano solo le risposte scritte dall'invitato (`updated_by` nullo).
6. **Riservatezza**: di norma solo il numero; con la scelta del dispositivo anche il nome dell'ultimo invito. Mai diete o allergie. Nessun nome salvato; nei log solo codici.
7. **Sotto test** il trasporto rifiuta i servizi veri: serve un sostituto locale.

| Risposta del servizio                    | Esito                                      |
| ---------------------------------------- | ------------------------------------------ |
| 2xx, oppure silenzio a connessione fatta | detto                                      |
| 404, 410                                 | il dispositivo si toglie                   |
| 429, 5xx, connessione non riuscita       | ancora da dire: mattino successivo         |
| altro                                    | rifiutato: la pagina chiede di riaccendere |

Limiti: 60 avvisi al giorno e 5 dispositivi per persona; 5 prove ogni 10 minuti.

## Alternatives considered

| Option                        | Pros                   | Cons                                                    |
| ----------------------------- | ---------------------- | ------------------------------------------------------- |
| Libreria `web-push`           | meno codice nostro     | dipendenza nuova per un centinaio di righe verificabili |
| Servizio esterno di notifiche | invio e statistiche    | dati a un altro fornitore, costi e account              |
| Invio dentro la richiesta     | nessuna attesa in coda | l'ospite aspetterebbe il servizio                       |

## Consequences

- **Positive.** Gratis, nessun fornitore nuovo; con il servizio fermo o senza migrazione l'app tace.
- **Negative.** Arrivo non garantito; su iPhone serve l'app aggiunta alla schermata Home; la funzione resta aperta mezzo minuto dopo una risposta.
- **Ritiro.** Senza il codice nuovo le tabelle restano inerti (migrazione additiva).
