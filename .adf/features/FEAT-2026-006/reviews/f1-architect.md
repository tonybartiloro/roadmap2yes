# FEAT-2026-006 — F1 round 1: obiezioni dell'architetto

Riassunto: 2 blocking, 7 should, 4 note. Fattibile con lo stack attuale, gratis, nessun servizio o dipendenza nuova. Una sola migrazione additiva: tre colonne di prezzo e una `jsonb` per le voci su `decision_options`, una tabella nuova per il numero delle stime. Va bene come M, consegnata in due PR (ARC-9).

## Blocking

**ARC-1 (blocking) — Compatibilità nei due sensi: oggi la NFR ne copre uno solo.**
Evidenza:
- `migrate.yml:13` dice che la produzione aspetta l'approvazione dell'ambiente `production`; `:17-19` dice che la migrazione gira in parallelo al deploy Vercel. Quindi il codice nuovo può girare sullo schema vecchio anche per ore, cioè finché lo sviluppatore non approva.
- Le opzioni si leggono con `select("*")` (`decisions/data.ts:119`), che regge. L'esportazione invece legge colonne esplicite (`export/data.ts:243`): una colonna che non esiste la fa fallire (precedente REV-63, P12).

Proposta: aggiungere alla NFR "Compatibilità" il codice nuovo sullo schema vecchio.
- Senza le colonne nuove la sezione "Costi" è in sola lettura (`writesReady`, P12) e `cost_cents` si mostra come voce virtuale "Costo indicativo" una tantum: il totale resta uguale.
- Senza la tabella delle stime vale la fonte predefinita.
- L'esportazione legge le parti nuove a parte, con un ripiego.
- Per il codice vecchio sullo schema nuovo: la conversione **copia** e non sposta, quindi `cost_cents` resta con colonna, grant e valori intatti. Un rollback del codice su Vercel mostra di nuovo i costi di prima.
- Ordine di rilascio: approvare la migrazione solo dopo che il deploy Vercel è "Ready". Il rischio che resta è una scrittura di `cost_cents` da una scheda vecchia, che il codice nuovo ignorerebbe: lo accettiamo, perché sono due utenti e la finestra è di minuti.
- Test: caso `degraded` in e2e e caso "codice vecchio sullo schema nuovo" in pgTAP.

**ARC-2 (blocking) — Il numero degli invitati non è "già caricato" in Scelte: la NFR "Prestazioni" va riscritta.**
Evidenza:
- Scelte non legge né invitati né risposte (`decisions/data.ts:118-140`).
- Invitati carica tutto a pagine (`guests/data.ts:186`, `max_rows = 1000` in `supabase/config.toml:14`). Lo snapshot RSVP porta le preferenze alimentari, che sono dati sanitari (`rsvp/summary.ts:14-19`, `rsvp.sql:90-91`).
- Riusare quel caricamento in Scelte vuol dire fino a oltre 5.000 righe a ogni apertura, più dati sanitari in una schermata che non li usa.

Proposta: sei conteggi `count: "exact", head: true` con RLS e senza righe trasferite:
- `guests` per categoria, `deleted_at is null`;
- `rsvp_responses` con `status = 'yes'`, in join `!inner` con `guests` vivi, per categoria.

Non servono né migrazione né dati alimentari. Se un giro solo conta, l'alternativa è una funzione `SECURITY INVOKER` che restituisce i sei numeri. Le regole restano quelle di `countGuests` e `presenceCounts`, provate con un test di parità.

Nuovo testo della NFR: "conteggi aggregati letti dal database con RLS; calcolo del totale nel client".

Caso limite: i conteggi richiedono `guests/read`. Chi avesse `decisions/read` senza `guests/read` vedrebbe "numero non disponibile", mai "Nessuna persona". Oggi questo ruolo non esiste (`core.sql:261-269`).

## Should

**ARC-3 (should) — Voci in una colonna `jsonb` della location, non in una tabella figlia.**
Evidenza:
- Le opzioni si scrivono direttamente, con una sola `versionedUpdate` su una riga (`decisions/data.ts:447-471`, `versioned-update.ts:83-89`).
- Con una tabella figlia, "un solo Salva" (AC2) non sarebbe atomico senza una RPC, perché PostgREST non apre transazioni tra più chiamate. Il conflitto di AC11 non vedrebbe le voci senza alzare la versione del padre. Servirebbero poi policy, grant, audit, trigger dello storico e soft delete nuovi: la feature passerebbe a L.

Proposta:
- `price_adult_cents`, `price_child_cents`, `price_infant_cents`: `bigint` null, 0..1e11.
- `cost_items jsonb not null default '[]'` con il check `private.cost_items_ok()` immutabile (precedente `rsvp_diet_ok`). Regole: array di al massimo 30 elementi; ogni elemento è esattamente `{id, name 1..80, amountCents intero 0..1e11, kind per_person|one_off, included bool}`. Schema Zod uguale.
- Grant di colonna su insert e update (`decisions_timeline.sql:797-800`).
- In `options_after_write` (`:589-599`) si aggiungono `per_person_prices`, se cambia uno dei tre prezzi, e `cost_items`. Il payload contiene solo i nomi dei campi, quindi resta lontano dal limite di 4000 byte (`:129`).
- BR7 nel database: `options_before_write` rifiuta prezzi o voci su una decisione che non è `location` (`costs_location_only`).

Conflitto, storico, soft delete e audit vengono gratis: è la stessa riga.

**ARC-4 (should) — La conversione di AC10 non deve scrivere nello storico: conta l'ordine nella migrazione.**
Evidenza: l'UPDATE dei dati attiva `options_after_write` e `bump_version` (`core.sql:60-70`). Se la funzione nuova è già installata, scrive `option_updated` per ogni location, e Q8 lo vieta.

Proposta:
1. aggiungere le colonne;
2. passo dati sulle sole opzioni di tipo `location` con `cost_cents is not null and cost_items = '[]'`, che è idempotente;
3. solo dopo, `create or replace` di `options_after_write`.

L'aumento di versione si tiene apposta: un foglio aperto con la versione vecchia riceve il dialogo di conflitto, invece di un salvataggio silenzioso. In cambio `updated_by` diventa null e `updated_at` diventa l'ora della migrazione. Reversibile: `cost_cents` resta intatto (ARC-1). In pgTAP: numero di righe convertite, totali uguali, nessun evento nuovo.

**ARC-5 (should) — Il numero per le stime va in una tabella nuova, non in `weddings`.**
Evidenza: `weddings` si scrive con l'area `wedding` (`core.sql:476-478`), mentre AC13 chiede `decisions`. Ogni update alza `weddings.version` e crea conflitti con i moduli di Impostazioni: è lo stesso attrito evitato con `keep_version` (`decisions_timeline.sql:342`).

Proposta: `location_estimates`, sul modello di `rsvp_settings` (`rsvp_couple.sql:27-57`):
- colonne: `wedding_id` PK, `source` in `guest_list|rsvp_yes|manual`, `manual_adults/children/infants int` null 0..9999;
- versione e audit come le altre tabelle;
- RLS `decisions` read/write e grant di colonna.

Si scrive con un upsert che manda solo le colonne cambiate (BR5). Vince l'ultima scrittura, senza controllo di versione (BR6), e non entra nello storico. Senza riga vale la fonte predefinita (vedi ARC-13).

**ARC-6 (should) — Il totale va in BigInt: BR2 sottostima il limite.**
Evidenza: le voci a persona possono arrivare a 30 × 1e11 × (adulti + bambini). Con "A mano" fa 6e16; con "Lista invitati" non c'è nessun tetto al numero di invitati. `Number.MAX_SAFE_INTEGER` vale circa 9e15, e `formatCents` lancia un'eccezione oltre questo valore (`money.ts:100-102`).

Proposta:
- funzione pura `estimateTotal(...)` che restituisce `bigint` per righe e totale (il target ES2022 di `tsconfig.json:3` lo permette);
- `formatEuroBig(bigint)` in `money.ts`;
- ordinamento con confronto tra bigint;
- il totale non va mai in JSON e non passa dal server al client (si calcola dove si mostra).

Su BR2 va tolto "max 9999 persone per categoria": vale solo per "A mano". Test ai limiti.

**ARC-7 (should, question-for-developer) — "Azioni di modifica non offerte" alla sola lettura: oggi Scelte non lo fa da nessuna parte.**
Evidenza: in `src/features/decisions` non c'è nessun `canWrite`; solo Invitati controlla il permesso (`invitati/page.tsx:69-94`). E nessun ruolo ha `decisions` in sola lettura (`core.sql:261-269`), quindi in e2e non si può provare. Farlo solo per i Costi sarebbe incoerente con aggiungi, scegli, riapri e note.

Proposta: il rifiuto dell'RLS resta in (pgTAP, con una riga di `role_permissions` aggiunta solo nel test). Nascondere i comandi resta fuori, come seguito insieme ai ruoli family e planner. Risposta proposta: **fuori**.

**ARC-8 (should) — Esportazione: le "regole di versione" non sono scritte da nessuna parte.**
Evidenza: `esportazione.md` non parla di versioni. Il precedente: le chiavi RSVP sono state aggiunte lasciando `schemaVersion` a 1 (`domain/export/build.ts:10,210-212`).

Proposta:
- regola, da scrivere in `esportazione.md`: "chiavi aggiunte = stessa versione; chiavi tolte o cambiate = versione +1";
- chiavi nuove per ogni opzione: `pricePerPerson {adultCents, childCents, infantCents}` e `costItems`;
- chiave nuova in cima al documento: `locationEstimate {source, manual}`. Non va in `wedding`, che è la riga di `weddings` (`export/data.ts:71`);
- `costCents` resta, con il valore storico, documentato come "non più aggiornato".

Quindi AC14 resta alla versione 1.

**ARC-9 (should) — 15 AC sono il limite alto di M: una feature, due PR.**
Proposta (precedente FEAT-2026-005):
- **PR1**: tutta la migrazione con la conversione; sezione "Costi"; calcolo; totale e dettaglio su card e foglio con la fonte predefinita; storico; conflitto; RLS; esportazione (AC1, AC2, AC4-AC8, AC10-AC14, e AC15 per la sua parte).
- **PR2**: "Costi a confronto", cambio della fonte, righe di "Confronta 2", Guida e documenti (AC3, AC9, AC15).

Il campo "Costo indicativo" sparisce già con la PR1, sostituito dalla voce.

## Note

**ARC-10 (note) — Formato degli importi.** AC4 dice `€ 12.345,00`, ma card e messaggi usano `formatEuro`, che scrive `€ 12.345` senza decimali per gli euro interi (`money.ts:113-118`). Proposta: `formatEuro` dappertutto, per coerenza con Budget e card; lo decide il designer.

**ARC-11 (note) — Dialogo di conflitto.** `formatConflictValue` unisce gli array come testo (`field-labels.ts:57`), quindi le voci comparirebbero come "[object Object]". Servono le etichette "Prezzi a persona" e "Voci di costo" e un riassunto (per esempio "3 voci · € X una tantum"). `cost_cents` resta in `EVENT_FIELD_LABELS` per gli eventi passati (`:42`), come chiede AC12.

**ARC-12 (note) — Location eliminate.** Il database oggi non impedisce di modificare un'opzione eliminata: `options_before_write` (`:527-547`) gestisce solo il passaggio tra eliminata e ripristinata, e i comandi mancano solo nell'interfaccia. Se "non può modificare i costi di location eliminate" è un permesso, va nel database con l'RLS unico livello: una guardia `option_deleted` su ogni campo diverso da `deleted_at`. Costa poco e non cambia nulla per l'utente.

**ARC-13 (note) — La fonte predefinita è dinamica.** Finché la coppia non sceglie, non c'è nessuna riga: quando la lista passa da 0 a 1 persona, la fonte passa da "A mano" (per esempio 120) a 1 persona e il totale crolla. Proposta: accanto alla fonte scrivere "(predefinita)"; la riga si salva solo alla prima scelta esplicita. Il precompilato dalla fascia non si salva.
