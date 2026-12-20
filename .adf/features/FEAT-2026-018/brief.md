# FEAT-2026-018 — Togliere esportazione e importazione: brief dei requisiti

| Richiesta | Ticket | Size | Stato |
|---|---|---|---|
| "aggiungi una voce in roadmap che rimuove tutte le funzionalità di export e import che non servono a niente" (2026-12-20); all'avvio: "parti con r-18 e non serve copia di sicurezza" | roadmap R-18 | M | pronto per il Gate A |

## Goal
L'app diventa più semplice: la coppia non vede più pulsanti, menu, pagine e promemoria per esportare o importare dati, che non usa. Si toglie anche il codice, i test e le funzioni del database che servivano solo a questo. Niente di quello che la coppia usa davvero cambia, e nessun dato della coppia va perso.

## Scope
- **In:** togliere tutto ciò che esporta o importa.
  - Opzioni > **Esportazione** (`/altro/esporta`: JSON "Tutto in un file" e CSV Compiti, Budget, Invitati, Regali).
  - In Home, la riga **ultimo export** con il promemoria; la Home smette di leggere `last_export_at`.
  - In Invitati, nel menu Altro, **Esporta CSV** e **Importa** (incolla o CSV, "Scarica un modello", anteprima, "Annulla importazione"), e "Importa" nello stato vuoto di Persone.
  - Il codice CSV/JSON che non usa più nessuno: dominio export, CSV di invitati, importazione, CSV dei regali, `download.ts` (ARC-4).
  - I testi che ne parlano.
  - Le pagine della Guida su questi argomenti e la nota su ADR-0002.
  - Le funzioni del database `import_guests`, `undo_guest_import` e `record_export` (D4).
- **Out:**
  - cambiare le funzioni che restano (invitati, gruppi, tavoli, risposte, presenze, coda invii, budget, lista nozze, Home);
  - qualunque copia di sicurezza (D1);
  - cancellare colonne, indici, trigger o dati dal database (D4);
  - un redirect da `/altro/esporta` o una pagina "non trovata" per tutta l'app (D2);
  - qualsiasi funzione nuova.

## Utenti e permessi
Nessun cambiamento: i due partner perdono le stesse funzioni. Gli invitati (pagina dal link personale) non vedevano queste funzioni e non notano niente.

## User stories
- Come partner voglio Opzioni, Home e Invitati senza voci che non uso, così trovo prima quello che mi serve.

## Criteri di accettazione
| # | Criterio |
|---|---|
| AC1 | Dato un partner in Opzioni, quando apre la pagina, allora non c'è la voce "Esportazione". L'ordine delle voci è: Guida, Il tuo accesso, Profili, Impostazioni nozze, Invito al partner, Aspetto, Promemoria email, Info, Esci. |
| AC2 | `/altro/esporta` non esiste più: la rotta risponde come ogni indirizzo sconosciuto (404); nessun redirect. |
| AC3 | In Home non c'è più la riga sull'ultimo export, né il promemoria, né il link "Esporta i dati", qualunque sia lo stato salvato. La Home non legge più `last_export_at`, e a 320, 768 e 1280 px non resta uno spazio vuoto in fondo. Il resto della Home non cambia. |
| AC4 | In Invitati, nel menu Altro non ci sono "Esporta CSV" e "Importa". Le altre voci restano uguali e nello stesso ordine. |
| AC5 | Con Persone vuota (nessun invitato, oppure solo i due sposi), lo stato vuoto mostra lo stesso titolo, il testo "Aggiungili uno alla volta." e un solo pulsante, "Aggiungi invitato". |
| AC6 | Nessun testo dell'app nomina più esportazione o importazione. Il controllo cerca `esport*`, `importa*`, `CSV`, `JSON` e "copia di sicurezza", e non deve scattare su "importo" e "importi" (le cifre). In Eliminati di recente la frase sulle esportazioni sparisce senza sostituta: nessuna nota vuota e nessuno spazio finale nella conferma "Elimina per sempre". |
| AC7 | Dopo la migrazione, `import_guests(jsonb)`, `undo_guest_import(uuid)` e `record_export()` non esistono più. Un client vecchio che le chiama riceve un errore e non scrive niente; c'è un caso "client pre-R-18" nel test di contratto. |
| AC8 | Dopo la migrazione i dati della coppia sono invariati. Prima del merge si annotano, in sola lettura, i conteggi di invitati, gruppi, tavoli, risposte, voci di budget e regali; dopo il deploy si ricontano e devono essere uguali. |
| AC9 | Gli invitati arrivati con un'importazione si comportano come gli altri: si possono modificare, eliminare e ripristinare, mettere ai tavoli, e i link, le risposte e le scelte dei regali funzionano. Nessuna funzione del database cancella più invitati in modo definitivo, e i test lo verificano senza eccezioni. |
| AC10 | Non cambia nient'altro: Invitati, Presenze, coda invii, Budget, Lista nozze e Home funzionano come prima. Si eliminano i test delle funzioni tolte. Nei test di altre funzioni si tolgono solo le verifiche su export e import, e si tolgono le rotte sparite dagli elenchi delle rotte. Tutti i test restano verdi. |
| AC11 | Nella Guida non c'è più la pagina Esportazione, e nessuna pagina e nessun link "Aiuto" porta lì o a sezioni sparite. Le pagine da allineare sono: indice (README), Panoramica, Opzioni, Invitati, Percorso, Conferme di presenza e Lista nozze. ADR-0002 ha una nota datata "superata in parte da R-18". |

## Regole e casi limite
| # | Regola / caso | Fonte |
|---|---|---|
| B1 | Dopo questa modifica non c'è più nessun modo di scaricare i dati dall'app. La Guida non promette più una copia di sicurezza. | sviluppatore 2026-12-20 (D1) |
| B2 | Un'importazione fatta poco prima del rilascio non si può più annullare con "Annulla importazione": quelle persone si eliminano una per una, come le altre. | conseguenza di D1 |
| B3 | I file già scaricati restano sui dispositivi della coppia: l'app non li ha mai controllati e non li tocca. | comportamento attuale (`invitati.md`) |
| B4 | Nella Guida le righe di storico già scritte restano come storia. Una riga nuova registra la rimozione. Non si aggiunge nessun avviso nell'app, né toast né novità (DES-5). | prassi della documentazione |
| B5 | Finestra del rilascio: la migrazione gira in parallelo al deploy. Per pochi minuti l'app vecchia può ricevere un errore: l'export scarica comunque i file, l'importazione e l'annullamento mostrano il loro messaggio di errore e non scrivono niente. Nessun dato è a rischio. | ARC-1 |

## Requisiti non funzionali
- Sicurezza: si tolgono tre funzioni `SECURITY DEFINER`, e non ne resta nessuna che cancelli invitati in modo definitivo.
- Privacy: l'app non produce più file con presenze e preferenze alimentari, che possono essere dati sulla salute.
- Accessibilità: Opzioni, il menu e lo stato vuoto restano navigabili da tastiera, senza buchi né separatori orfani.

## Decisioni
| # | Domanda | Risposta | Data |
|---|---|---|---|
| D1 | Teniamo il JSON come copia di sicurezza? | No, si toglie tutto ("non serve copia di sicurezza"). | 2026-12-20 |
| D2 | (Q1) Cosa succede a `/altro/esporta`? | niente: la rotta sparisce e risponde come ogni indirizzo sconosciuto. Nessun redirect e nessuna pagina "non trovata" nuova, perché la funzione non è mai stata usata. | 2026-12-20, cambiata al Gate B |
| D3 | (Q2) Cosa mostra lo stato vuoto di Persone? | solo "Aggiungi invitato", con il testo "Aggiungili uno alla volta." (DES-1). | 2026-12-20, confermata |
| D4 | (Q3) Cosa cambia nel database? | una sola migrazione con `drop function if exists` sulle 3 firme esatte. Restano colonne, indici, trigger e `private.touch_state`. È un'eccezione, una volta sola, alla regola delle migrazioni additive: il motivo è in B5 e va scritto nel piano. | 2026-12-20, confermata |
| D5 | (Q4) Eliminati di recente: cosa resta al posto della frase sulle esportazioni? | niente, la frase si toglie senza sostituta. Il campo `after` diventa opzionale (DES-3). | 2026-12-20, confermata |

## Obiezioni
| # | Esito | Motivo |
|---|---|---|
| ARC-1 | accettata | B5, D4, AC7 (caso client vecchio); due PR non proteggerebbero niente. |
| ARC-2 | accettata | D4: tenere colonne e `touch_state` è reversibile e costa niente. |
| ARC-3 | accettata | AC9 (regola più stretta sulla cancellazione definitiva), AC10. |
| ARC-4 | accettata | Scope In, AC3. |
| ARC-5 | accettata | Risolta da D2: al Gate B si accetta la 404 di Next, senza redirect. |
| ARC-6 | accettata | AC6, AC8. |
| DES-1 | accettata | D3, AC5. |
| DES-2 | respinta al Gate B | Al Gate A avevo scelto il redirect (opzione B). Al Gate B lo sviluppatore lo toglie: la funzione non è mai stata usata, quindi la 404 di Next va bene (D2). |
| DES-3 | accettata | D5, AC6. |
| DES-4 | accettata | AC3. |
| DES-5 | accettata | B4. |
| DES-6 | accettata | AC10; nel piano il dettaglio dei file (`guida.spec.ts`, `export.spec.ts`). |
| DES-7 | accettata | Nessuna modifica al menu oltre ad AC4; togliere i punti di estensione rimasti senza uso è facoltativo e lo decide il piano. |
| DES-8 | accettata | AC1. |
| DES-9 | accettata | AC11. |
| DES-10 | accettata | Nel piano: cercare nel codice prima di eliminare. |

## Domande aperte
- Nessuna: D2–D5 confermate dallo sviluppatore al Gate A (2026-12-20).
