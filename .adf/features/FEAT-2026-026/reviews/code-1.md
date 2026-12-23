# Code review 1 - FEAT-2026-026, uscita 1 (servizio email), E1 E3 E4 E5

Range e095a3c..HEAD, 78 file. Reviewer: correttezza, AC, copy, stati on/off/unknown, schema, concorrenza, job, prestazioni.
Sicurezza in profondità: secondo revisore.

**Verdetto round 1: changes requested** (nessun blocco). 0 blocking, 4 should, 6 note. **Round 2: approved** (in fondo).

## AC e regole
- AC20: scelta Gmail/Resend, prova prima di accendere, dati dell'altro conservati, conferme di Spegni e Togli, funziona subito (nessuna cache tra richieste): coperto da pgTAP, `run.test`, `view.test`. E2E con quarto server è E6.
- AC21: "Salvata il {data}", codice d'accesso solo per un segreto nuovo, `secret_box` illeggibile a ogni ruolo: coperto.
- BR17: ok. BR19: ok per segreto e audit; vedi REV-3 sul "le email si fermano".
- Stati on/off/unknown: ogni chiamante gestisce `unknown`. Codice vecchio su schema nuovo: migrazione solo additiva, nessun problema. Il contrario in REV-8.

## Findings (round 1)

### REV-1 - should - E4 - `route.ts:31`, `service.ts:41`
Il job giornaliero leggeva il servizio con il limite di 1,5 s delle pagine, alla prima chiamata della corsa (freddo): una lentezza = `unknown`, 500, nessuna email, nessun nuovo tentativo fino a domani. Proposta: limite ~10 s e un secondo tentativo; test di route.

### REV-2 - should - E5 - `run.ts:151` (`checkFields`)
La vecchia configurazione rifiutava, prima di ogni invio, una password per le app non di 16 lettere e un utente non `@gmail.com`; persa in silenzio. Proposta: `^[a-z]{16}$` con errore sul campo prima di mandare; decidere su `@gmail.com`.

### REV-3 - should - E3 - `service.ts:185`, `gmail.ts:72`
BR19 dice "le email si fermano", ma con `failed_code` lo stato restava `on` e i tentativi continuavano; ogni `EAUTH` (anche 454 temporanei) segnava la password come rifiutata. Proposta: stato `off` con motivo; marcare solo 534/535.

### REV-4 - should - E4 - `auth/actions.ts:125`, `recovery.ts:38`
Il recupero leggeva il servizio due volte (gate e `after()`); la seconda, se lenta, scartava l'invio dopo "inviato". Proposta: passare il risultato del gate a `sendRecovery`.

### REV-5 a REV-10 - note
5 layout: apriva il segreto a ogni pagina (proposta: stato leggero). 6 `fieldsOf` mandava sempre `guest_daily_cap: null`. 7 `report`/`activate` muovevano la versione. 8 codice nuovo su schema vecchio = `unknown` ovunque (prima migrazione, poi deploy). 9 testo "Resend rifiuta la chiave" per un 403 di dominio. 10 `emailShownOn` nome fuorviante e `loadServicePage` con 4 viaggi in fila.

## Domande (round 1)
1. REV-3: le email "si fermano" davvero con l'accesso rifiutato? 2. REV-2: l'indirizzo resta `@gmail.com`? 3. Ordine migrazione/deploy?

---

# Round 2 (fb4d521, bb092cd, 5acabd8, 2e61373, 9bb4d84)

**Verdetto: approved.** Nessun finding aperto che blocchi; due note nuove e una vecchia lasciata.
Decisioni del coordinatore recepite: accesso rifiutato = `off` con motivo; Gmail solo `@gmail.com` con 16 lettere; migrazione e deploy insieme (un minuto di `unknown`, accettato).

| Finding | Esito |
|---|---|
| REV-1 | Chiuso. Cron con 10 s e un tentativo, anche in `checkService`; `route.test.ts` con lettura che fallisce una volta. |
| REV-2 | Chiuso. `@gmail.com` e 16 lettere (spazi tolti) prima di ogni invio, errore sul campo. Da scrivere una riga in ADR-0010 (la guida funzionale la dice già). |
| REV-3 | Chiuso. `failed_code` = `off` con `problem` (`access_refused`/`secret_unreadable`), banner e pagina coerenti; `EAUTH` marca solo 534/535, 4xx o senza codice = `gmail_auth_unclear`, mai marcato. |
| REV-4 | Chiuso. Il gate passa il sender, niente seconda lettura. |
| REV-5 | Chiuso. `loadEmailState` (RPC con `p_with_secret=false`: il cifrato non esce dal database) per layout e pagine; `loadEmailService` solo dove si manda. |
| REV-6 | Chiuso. Campo, tipi e copy del limite tolti. |
| REV-7 | Chiuso per `report` (non muove la versione); `activate` sì, voluto, il conflitto è gestito. |
| REV-8 | Chiuso per decisione. |
| REV-9 | Chiuso. `refusedResendDomain` per `resend_http_403`. |
| REV-10 | Metà: `emailNotOff` rinominato; `loadServicePage` ha ancora 4 viaggi in fila (nota, non blocca). |

## Cosa hanno introdotto le correzioni
- Salvataggio solo dal server (`p_actor`, `set_config` locale ripristinato, permesso riletto dal database), utente da `getUser()`, permesso prima di tutto, limitatore delle prove nel database (5/10 min, 20/24 h per matrimonio, preso dopo il codice e prima dell'invio), codice d'accesso anche per cambiare indirizzi (UI solo allora, server ricontrolla): corretti.
- Avviso ai due partner: in `after()`, dal servizio acceso PRIMA del cambio (altrimenti dal nuovo), best effort, testo senza valori. Corretto. Novità: cinque tipi, vincolo di kind allargato, tipi sconosciuti ignorati (rollback), link "Apri"; Home filtra le proprie azioni. Corretto.
- Posizione della risposta: sotto lo stato, `empty:hidden`, scroll solo con risposta o prova in corso, errore di campo sul campo, on/off non annunciati due volte. Corretto.

## Note nuove (non bloccano)
- REV-11 - `service.ts:216`: `secret_unreadable` si scopre solo quando qualcuno carica il servizio per mandare (o apre la pagina); fino ad allora lo stato leggero dice `on` e Home non avvisa. Accettabile (chiave ruotata: evento raro e voluto); scriverlo in `email-e-job.md`.
- REV-12 - `service-store.ts` (`saveStoredService`) scarta il dettaglio di `invalid_field`: un rifiuto del database su un campo diventa il testo generico. Le stesse regole sono già controllate prima nel server: solo difesa in profondità, basta passare `details`.
