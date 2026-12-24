# FEAT-2026-029 — QA, giro 1 (T6)

Build provata: `2e9c8fe` (include 9952ac9 e la documentazione), Supabase locale, dati finti.

## Copertura AC

| AC | Prove | Esito |
|---|---|---|
| AC1 | `retired-theme.test.ts` (2), `nuova-grafica` "a removed theme still saved" | ✅ |
| AC2 | idem, "Tieni Velluto"; `themes.spec` | ✅ |
| AC3 | `nuova-grafica` "menu"; `invitati.nav`, `guida.nav`, `brand`, `layout` | ✅ |
| AC4 | spec aggiornati ai nomi "Soldi" e "Data e location", stessi indirizzi | ✅ |
| AC5 | `home.spec`, `home.time`, `nuova-grafica` (Apri, periodo in corso, rose bloccate) | ✅ |
| AC6 | `nuova-grafica` "Fatto" (Annulla, doppio tocco, conflitto, errore), `?compito=`; `home.data` | ✅ |
| AC7 | `altro.spec`, matrice pagine | ✅ (aspetto a vista: design) |
| AC8 | matrice di `nuova-grafica`: 26 pagine x 7 misure, pubbliche e onboarding | ❌ QA-1, QA-2 |
| AC9 | `a11y`, `themes` con la matrice dei 4 temi (32 ok), movimento ridotto | ✅ |
| AC10 | `rsvp.*`, `inviti.*` lato ospite: nessun testo atteso cambiato | ✅ |
| AC11 | `nuova-grafica` peso a freddo: 87.020-93.300 B su 122.880, una sola immagine | ✅ |

## Rilievi

| ID | Severità | Problema e riproduzione | Closed |
|---|---|---|---|
| QA-1 | should-fix | `/percorso`, ogni larghezza: i contatori "(6)" dei gruppi ereditano Cormorant dal `h2` ed escono a 16 px (`features/timeline/TaskGroup.tsx:62-66`). Il piano chiede mai sotto 20 px. Prova rossa: `nuova-grafica` "signed-in pages at ..." (7) | ✅ conteggio nel carattere del testo |
| QA-2 | nit | `/altro/impostazioni` a 390x844, Tab fino a "Una nota sullo stile": il campo va da 708 a 798 px, la barra parte a 766. La prima riga resta visibile. Stessa prova rossa a 390 | ✅ l'area di testo col focus va sopra la barra (AppNav) |
| QA-3 | nit (design) | Home a 1280, periodo in corso: il titolo alza la testata e le rose finiscono prima del fondo, con un bordo netto (`ng-t6/home-periodo-1280x800-giardino-light.png`) | ✅ rose alte quanto la testata; frasi piu piccole, 2-3 righe |
| QA-4 | flaky | `email-app.spec.ts:614`: nella corsa completa la conferma "Spegni le email" non ha cambiato lo stato in 30 s; rifatto il progetto da solo, 46/46. Causa non trovata | ❌ |

## Corse

- E2E completa in tre parti: mobile 469 ok, 15 ko, 3 saltati; desktop 335 ok, 3 ko, 47 saltati, 1 non eseguito; altri progetti 65 ok, 3 ko, 9 non eseguiti. Dopo le correzioni delle prove, rifatti solo i ko: verdi, salvo QA-1/QA-2 (7 casi) e i tempi.
- Lint e typecheck verdi. Vitest (senza `grants` e `rls-api`): restano 13 ko in 6 file (`jobs`, `email-off`, `unsubscribe`, `cron.route`, `email-service.precedence`, `timeline.percorso`); con il codice di `main`, stesso database, ne falliscono 12 negli stessi file (il tredicesimo è l'età del battito, a catena dal 500 precedente). Non sono di questa feature: da rivedere in CI.
- Non verificato: "500 invitati sotto 1 s" (1,0-1,3 s qui con la macchina carica; `main` uguale, 1,12-1,23 s) e quindi il caso a 1200; progetti `old-schema*` (solo CI).

## "Fatto": tempi (build di produzione, telefono, letture dei riquadri rallentate)

| Ritardo per lettura | Segno sul pulsante | "Annulla" | Titolo successivo | Home intera |
|---|---|---|---|---|
| 0 | 2-9 ms | 0,12 s | 1,25 s | 1,75 s |
| 1,5 s | 2 ms | 0,12 s | 4,25 s | 4,7 s |
| 4 s | 2 ms | 0,12 s | 9,2 s | 9,8 s |

Il titolo successivo aspetta tutti i riquadri (al primo caricamento arriva in 0,96 s comunque). Il riscontro è subito, il pulsante torna sempre: non è un difetto per il criterio dato. Su `main` la Home non aveva "Fatto".

## `?compito=`

Id inesistente o eliminato: indirizzo riscritto una volta, ricarica, uscita e Indietro tornano alla Home, nessun foglio da solo. Dopo "Apri" e chiusura, idem.

## Prove instabili della CI notturna (main, run 51540901532)

Riprodotte con WebGL software e 12 processi (10 ko su 24 circa); dopo la correzione 24/24. Con WebGL software la pagina dell'invito tiene il filo principale fino a circa 5 s (0,6-3 fotogrammi al secondo), "Apri" risponde dopo 3,3-3,6 s e poi arriva la cartolina ferma: il tocco non si perde. Solo senza GPU; non dipende dalla nuova grafica. Correzione: `test.slow()` e, in AC19, 45 s per la fine delle animazioni.

## Casi il cui significato è cambiato

- Home: data definitiva senza settimane, location e "definitiva" (design §6); niente saluto; titoli "Oggi sposi" e "N giorni da sposi"; pagamenti senza il conteggio "(1)".
- Risposte sulla Home: gli sposi non contano più (`home.data`: totale 4 diventa 2).
- Menu: 5 voci sotto 1024 (ultima "Altro", non "Opzioni") e 7 da 1024; in `degraded` 6 senza Regali. `layout` "telefono girato" tocca "Altro".
- Riga del logo da 48 a 50 px; la Home non ha il banner, il logo sta sulla testata.
- Temi: 4 invece di 12; `rsvp.public` QA-14 usa mediterraneo al posto di toscana; `invitati.nav` giardino al posto di essenziale; onboarding Velluto al posto di Sera.
- "Font dell'invito" (`inviti.*`): solo "Cormorant Garamond" e "Italiana", non il Cormorant dell'app.
- `percorso` AC31 e QA-4: il puntatore lascia il toast prima di toccare la riga.
- `invitati.nav`, utente `family`: tolta la riga aggiunta durante il lavoro; il controllo sul menu resta a vuoto perché la pagina non ha menu (lo era già).
