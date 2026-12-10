# FEAT-2026-012 — Invitati solo al party: piano di implementazione

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (approvato 2026-12-10, AC1-AC18, D1-D6) | design.md (bozza F1) | L | draft |

## Critical points
| Area | Cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi e infrastruttura nuovi | nessuno | nessun costo; restano i piani gratuiti (Vercel Hobby, Supabase free). Spazio: 7 colonne piccole | — |
| Dipendenze nuove | nessuna | — | — |
| Dati e migrazioni | 2 migrazioni **solo additive** nella stessa PR: `20261210100000_party_only.sql` (`guests.party_only boolean not null default false`) e `20261210200000_party_prices.sql` (`decision_options.party_price_adult/child/infant_cents`, `location_estimates.manual_party_adults/children/infants`). Nessuna riga riscritta: tutti restano "Tutto" e ogni numero resta uguale (BR6) | basso: un default costante e un check validato su tutte le righe esistenti (passa perché tutti sono `false`) | sì, il codice. Togliere le colonne richiede un piano a parte (`migrate.yml` vieta i drop) e perde i segni e i prezzi party scritti nel frattempo |
| Vincoli del database (ARC-2) | `guests_party_only_check`: `not party_only or (table_id is null and spouse is null)`. Più il trigger `guests_a_party` con codici stabili P0001 `party_only_table` e `party_only_spouse`. Vale su ogni percorso: modulo, RPC, Annulla, testimoni, codice vecchio | un client vecchio che prova a far sedere una persona al party riceve un errore generico (finestra del deploy) | sì (drop constraint/trigger) |
| Funzioni ridefinite (`create or replace`, stessa firma, grant e owner) | INVOKER: `guests_bulk` (+`party_on`/`party_off`, salta i solo al party in assign_table), `guests_bulk_undo` (+op `party`), `set_seat_witnesses` (salta). DEFINER: `create_guest_family`, `import_guests`, `location_estimate_counts` (chiavi party aggregate). Trigger DEFINER: `options_before_write`, `options_after_write`. Pubblica (via DEFINER): `private.rsvp_people_json` | copiate dall'ultima versione (vedi Stato attuale); il diff deve mostrare solo le righe party | sì (si rimettono i corpi precedenti) |
| Sicurezza e dati personali | Pagina pubblica: un solo booleano `party_only` in più, **solo per le persone del link** (stesso `rsvp_cover`). Nessun conteggio, nessun altro gruppo. `party_only` non è un dato personale (BR7): entra in `audit_log`, ma non nello storico delle decisioni né in "Novità". Round di sicurezza in F3 su `rsvp_people_json` e sulle funzioni DEFINER | basso; il test pgTAP delle chiavi esatte viene aggiornato | sì |
| Codice vecchio su schema nuovo | scrive solo colonne con nome: nessuna perdita (BR8, nessun handshake). Durante la finestra del deploy, o dopo un rollback del codice, il codice vecchio: mostra i solo al party come da far sedere (il database rifiuta); conta i posti su tutti i Sì; stima tutti a prezzo pieno; nello storico, "Prezzo party a persona" resta senza dettaglio | accettato: è il comportamento di oggi, con un errore generico al posto di un dato sbagliato | — |
| Codice nuovo su schema vecchio | livello di schema `m3` per gli invitati e una sonda per le colonne party di location, indipendenti tra loro (regge anche se si applica solo la migrazione 1): campi, filtro e azione nascosti, totali come oggi; una riga CSV con `party` dà errore nell'anteprima | basso, già il modello di FEAT-2026-006/010 | — |
| Operazioni irreversibili | nessuna | — | — |

## Stato attuale
- **Invitati:** `guests` (20261202100000_guests.sql:73); sposi e testimoni (20261208200000_sposi_testimoni.sql:33-38, check `guests_spouse_rules_check`). Le colonne lette per livello di schema: `GUEST_COLUMNS` r03/m1/m2 (`src/features/guests/data.ts:263-279`). Gli aggiornamenti mandano solo le colonne con nome (`data.ts:704-713`, `versioned` con `guestFields`).
- **Funzioni da ridefinire, ultima versione verificata:**
  - `guests_bulk` e `guests_bulk_undo`: 20261208200000:426 e :527, con i lock REV-3 e REV-12 e il posto restituito con `r2y.seat_mode` (:607-618);
  - `set_seat_witnesses`: 20261208200000:1143;
  - `create_guest_family`: 20261202100000:267 (unica);
  - `import_guests`: 20261202200000:53 (unica);
  - `private.rsvp_people_json`: 20261203200000:129 (unica); la usano `rsvp_page` (20261204100000:587) e `rsvp_submit` (:631, :678);
  - `location_estimate_counts`: 20261208200000:986;
  - `options_before_write`: 20261206100000:62, con la guardia BR2 dei `per_unit`;
  - `options_after_write`: 20261205100000:175.
- **Funzioni non ridefinite:**
  - `guests_set_seat` (20261208200000:1025) e `guests_restore_seats` (20261208100000:364): il nuovo trigger le blocca con un codice stabile, e la UI non le offre per i solo al party;
  - `rsvp_cover` (20261208200000:630): i solo al party restano coperti dal link, perché devono poter rispondere;
  - `admin_mark_spouse` (:1230): nessun ruolo dell'app la esegue.
- **Posti:** il trigger `guests_a_seat` (20261208200000:136) toglie il posto quando `table_id` è null. Candidati in Sala: `TableAddPeople.tsx:84-113` (oggi filtra solo `isSpouse`).
- **Presenze:** `presenceCounts` (`src/features/rsvp/summary.ts:108`, oggi `seats = yes` a :131) e `dietSummary` (:147). La scheda è `PresenceCard.tsx:80`.
- **Pagina pubblica:** il parser tollera chiavi in più (`src/features/rsvp/public-rpc.ts:82-99`). Titolo e introduzione non nominano pranzo, cena, cerimonia o ricevimento: grep su `src/features/rsvp/public` e `src/app/(public)` senza risultati. AC7 non richiede altre modifiche al testo di testa.
- **CSV:** `GUEST_CSV_COLUMNS` (`src/domain/guests/csv-export.ts:12-27`) ha 8 colonne, poi quelle delle risposte. Senza intestazione l'import le legge per posizione (`csv-import.ts:400-419`).
- **Stime:**
  - `resolvePeople` (`src/domain/location-costs/people.ts:62`) restituisce un solo `People`;
  - `estimate()` (`estimate.ts:112-139`) calcola le righe di prezzo (:53), le righe "A persona" su adulti e bambini (:77-99) e gli stati (:129-131);
  - i conteggi arrivano da `loadEstimateContext` (`reads.ts:68-106`), che legge `location_estimates` come sonda di schema;
  - "Stima cambiata" confronta il totale con il previsto (`budget-link.ts:21-25`): con il party nel totale scatta da sola (AC15), con 0 al party non cambia (BR6).
- **Prezzi:** scritti da `optionColumns` (`src/features/decisions/data.ts:363`, :536-541). Lo storico salva i nomi dei campi (`options_after_write` :219-223); un client vecchio scarta senza errori le chiavi che non conosce (`decisions/model.ts:366-374`): AC16 è soddisfatto.
- **Esportazione:** i costi si leggono con un fallback per colonna mancante (`src/features/export/data.ts:306-347`). Aggiungere colonne alla stessa `select` farebbe perdere tutti i prezzi sullo schema vecchio.
- **Precedenti di compatibilità:** `tests/acceptance/old-client.contract.test.ts` (codice vecchio su schema nuovo) e `e2e/degraded.spec.ts:182-199` (proxy che simula lo schema vecchio).

## Soluzione
**Parte 1 — invitati (AC1-AC10)**
1. **Dati.** `guests.party_only` (con grant insert/update per `authenticated`), il check `guests_party_only_check` e il trigger BEFORE `guests_a_party` (insert/update di `party_only, table_id, spouse`) che solleva `party_only_table` o `party_only_spouse`. Il nome viene prima di `guests_a_seat` nell'ordine alfabetico dei trigger. `audit_row` resta così: la colonna è strutturale (BR7) e si aggiunge alla lista ammessa di `guests_model.test.sql`.
2. **Massa e Annulla (ARC-3).**
   - `guests_bulk(p_ids, 'party_on' | 'party_off')`: `p_target` è ignorato, gli sposi sono saltati come oggi e cambiano solo le persone vive con un valore diverso. `party_on` scrive `party_only = true, table_id = null` nello stesso UPDATE; il trigger dei posti toglie il posto.
   - `previous` aggiunge `party_only` (il valore precedente) a `table_id` e `seat`.
   - `assign_table` salta i solo al party e restituisce `skipped_party`; `skipped` e `skipped_spouses` restano come oggi, e il client vecchio ignora la chiave nuova.
   - `guests_bulk_undo` accetta l'op `party`. Se il valore precedente era `false`, rimette il segno e poi il tavolo, **solo se il tavolo è ancora vivo** (come `assign_table`, :603-605): stesso posto se libero, altrimenti il primo libero, e conta `seat_moved` per il messaggio "1 posto era già occupato". Se il valore precedente era `true`, rimette il segno solo se la persona non è seduta. In ogni caso, gli `assign_table` di persone ora al party vengono saltati.
   - Contratto di ritorno: `{ restored, skipped, skipped_spouses, seat_moved }`.
   - `set_seat_witnesses` filtra `not g.party_only` in `p_move`.
3. **Modulo singolo (AC1, AC6).**
   - Il salvataggio versionato che segna "Solo al party" manda **sempre** `table_id: null`, anche per chi punta a un tavolo eliminato (P2, 20261208100000:97: altrimenti il check rifiuterebbe). La conferma con i nomi elenca solo chi siede a un tavolo vivo; ripristinare più tardi un tavolo eliminato non li rimette a sedere (BR4).
   - L'Annulla chiama `guests_bulk_undo` con un solo elemento `party` costruito dalla vista caricata (INVOKER, sotto RLS).
   - Con "Solo al party" scelto, `GuestSheet` nasconde "Tavolo" (:660) e "Cambia posto" e mostra l'aiuto di AC1. Se nella stessa modifica si era scelto un tavolo, viene tolto senza conferma, perché la persona non era ancora seduta.
   - L'esito di "Assegna a tavolo" in Invitati dice "N solo al party saltati" (`skipped_party`), come "2 sposi saltati".
   - L'Annulla di "Cambia posto" (`guests_restore_seats`, non ridefinita) su una persona segnata nel frattempo riceve `party_only_table`: il client lo traduce nel messaggio leggibile "Ora viene solo al party: non torna a tavola.", mai in un errore generico.
4. **Creazione e import.** `create_guest_family` e `import_guests` leggono `party_only` dalla riga: `coalesce((r->>'party_only')::boolean, false)`, e un cast fallito diventa `invalid_row`.
5. **Pagina pubblica.** `rsvp_people_json` aggiunge la chiave `party_only`. `public-rpc.ts` la legge (assente = `false`) e `RsvpPersonCard` mostra i testi di D3 solo se almeno una persona del link è al party. Senza JavaScript come oggi.
6. **Dominio** (`src/domain/guests/party.ts`, nuovo):
   - `isPartyOnly`, `seatable(g)` (non sposo, non al party, vivo);
   - `partyCount(guests)`;
   - `planPartyChange(selection, value)` → `{ changing, already, spousesSkipped, leavingTable[] }`;
   - il filtro `party: "all" | "everything" | "party"` in `filters.ts`;
   - `presenceCounts` aggiunge `yesParty` e `seats` = Sì "Tutto"; `dietSummary` aggiunge `partyByDiet`.
7. **Livello di schema `m3`** = m2 + `party_only` (`LEVELS` in `data.ts`). Sotto m3 il dominio riceve `partyOnly: false` e la UI nasconde campo, filtro e azione (AC10).
8. **CSV.** La colonna `invito` va dopo `note` e prima delle risposte; è la nona colonna posizionale (`tutto`/`party`, senza distinzione di maiuscole e spazi). Sotto m3 una riga `party` è un errore dell'anteprima "non disponibile ora". Nel JSON: `partyOnly`, letto con una `select` a parte con il suo fallback.

**Parte 2 — stime e prezzo party (AC11-AC18)**

9. **Dati.**
   - `decision_options.party_price_{adult,child,infant}_cents bigint`, con check 0..1e11 (BR1 di FEAT-2026-006) e grant insert/update;
   - `options_before_write`: `costs_location_only` e la tupla dell'opzione eliminata includono le tre colonne; guardia BR2 e handshake invariati;
   - `options_after_write`: campo `party_prices` senza importi;
   - `location_estimates.manual_party_{adults,children,infants} integer`, check 0..9999, null = 0, grant insert/update;
   - `location_estimate_counts()` aggiunge `guestListParty` e `yesParty`, sottoinsiemi di `guestList` e `yes`, che restano "tutti" per il codice vecchio. Gli sposi non sono mai al party (vincolo).
10. **Dominio.**
    - `People` resta; nuovo `Headcount { main: People; party: People }`;
    - `resolvePeople` → `Headcount` (main = totale − party; manual: tre numeri "Tutto" e tre party, null = 0; fascia e predefinita con party 0);
    - `PartyPrices` come `PerPersonPrices`;
    - `estimate(prices, partyPrices, items, headcount)`: i prezzi e le righe "A persona" (D4) usano `main`; le righe `party-adults/children/infants` usano `party` (bambini vuoto = adulti, neonati vuoto = gratis); `per_unit` e `one_off` come oggi;
    - `Estimate.missing: "main" | "party" | "both" | null` con stato `incomplete` (AC14); `no_people` solo se main e party sono a 0; `empty` solo senza prezzi di entrambi i tipi e senza costi;
    - `LinePart.who` aggiunge `"party_adults" | "party_children" | "party_infants"`;
    - testi in `text.ts`: "per 92 persone + 30 solo al party", "· 92 persone a tutto" e i messaggi di AC14.
    - Con party = 0 ogni `Estimate` è identica a oggi. Il test dorato si **congela da `main` prima di T11** (T18) e il diff di T11 non lo può toccare (BR6).
    - L'aritmetica resta `bigint` dall'inizio alla fine (`estimate.ts:38-51`, `total: bigint`): nessun passaggio a `number` sotto il tetto di FEAT-2026-006; un test somma tutte le righe al massimo (QA-6).
11. **Letture e scritture.**
    - `loadEstimateContext` legge i numeri party scritti a mano e le chiavi party con una sonda propria: 42703 → `partyReady = false`, party 0, campi nascosti;
    - `optionColumns` scrive i prezzi party solo se `partyReady`;
    - conflitto e storico: `OPTION_FIELD_LABELS` ed `EVENT_FIELD_LABELS.party_prices = "Prezzo party a persona"`;
    - JSON: `partyPricePerPerson` e i numeri party di `locationEstimate`, in una `select` a parte con fallback.
12. **UI.** `GuestCountDialog` con due fieldset; in `CostsSection` il prezzo party subito dopo il prezzo a persona, con l'avviso del doppio conteggio a livello di foglio (AC17); `CostBreakdown`, `CostCompare`, `EstimateSummary`, `BudgetLinkDialog` e `EstimateChangedHint` leggono il nuovo `Estimate`. In `src/features/decisions/`: `OptionFormSheet` salva i prezzi party, `CompareOptions` e la riga "Prezzo party" di Confronta 2 (`model.ts:865-873`), `OptionCard` e il dialogo di conflitto in `DecisionDetail` (DES-18, PO-2). Lì il testo fisso "manca il prezzo a persona" (`CompareOptions.tsx:27`) passa ai messaggi di AC14.

## Alternative considerate
| Opzione | Pro | Contro | Perché no |
|---|---|---|---|
| Colonna testo `attends in ('all','party')` invece del booleano | estendibile ad altri momenti | altri momenti sono Out; check e mappature in più | YAGNI: se arriva "solo cerimonia" si aggiunge una migrazione additiva |
| Segno sul gruppo (`guest_groups`) | un clic per famiglia | gruppi misti impossibili, due livelli da allineare | respinto da D1 |
| Prezzo party come nuovo tipo dentro `cost_items` (jsonb) | nessuna colonna nuova | serve la guardia `cost_items_writer` per il codice vecchio, il tipo si mescola ai costi, il confronto lo deve estrarre | le colonne separate non richiedono handshake (ARC-1) |
| Regola "niente tavolo" solo nella UI | nessuna ridefinizione SQL | codice vecchio, Annulla e testimoni la violano | ARC-2 (bloccante) |
| Conteggi party calcolati nel client di Scelte | nessuna modifica all'RPC | porta righe di invitati in Scelte | BR10 |
| Due PR | review più piccole | — | respinto da D6: una PR a passi |

## Impatti
- **Dati:** vedi Critical points. Nessun indice nuovo: i conteggi lavorano sulle poche centinaia di persone di un matrimonio, con la stessa scansione unica di oggi.
- **Contratti:**
  - RPC: `guests_bulk` (2 op nuove e la chiave `skipped_party`), `guests_bulk_undo` (op `party` e la chiave `seat_moved`), `location_estimate_counts` (2 chiavi), `rsvp_page`/`rsvp_submit` (`people[].party_only`);
  - CSV: colonna `invito`; le colonne delle risposte si spostano di una a destra;
  - JSON: `partyOnly`, `partyPricePerPerson` e i numeri party; `schemaVersion` resta 1;
  - codici nuovi `party_only_table` e `party_only_spouse`, con messaggi in `field-labels`/errori di Invitati.
- **Prestazioni:** trascurabili.
- **Sicurezza:** RLS invariata; le colonne nuove seguono i permessi di `guests/write` e `decisions/write`; le funzioni DEFINER mantengono `search_path` e il controllo `has_permission`.
- **Configurazione:** nessuna. **Dipendenze:** nessuna.

## Rischi
| Rischio | Prob. | Impatto | Mitigazione |
|---|---|---|---|
| Ridefinendo funzioni lunghe (lock REV-3/REV-12, BR16) si regredisce su correzioni passate | media | alto | copiare dall'ultima migrazione indicata sopra; diff in review contro quel corpo; le suite pgTAP `sala_posti`, `sposi`, `qa_sala_sposi_security` e `rsvp_public` devono restare verdi |
| Il cambio del tipo `Estimate`/`Headcount` rompe un consumatore o cambia un totale con 0 al party | media | alto | TypeScript stretto; test dorato BR6 su `cost-items.cases.ts` e sui test di `location-costs` (totali e righe identici con party 0) |
| Codice vecchio durante il deploy: Sala propone i solo al party e il database rifiuta | bassa | basso | codice stabile, errore generico; finestra di minuti |
| Export sullo schema vecchio perde i prezzi se le colonne party stanno nella stessa `select` | media | medio | `select` party separate con il loro fallback, test in `export.data.test.ts` |
| Annulla con posto occupato o tavolo eliminato | media | basso | stessa logica di BR11; messaggio con `seat_moved`; pgTAP |
| Un client legge `party_only` di persone fuori dal link | bassa | alto | la chiave nasce dentro `rsvp_people_json`, che parte da `rsvp_cover`; pgTAP chiavi esatte e link di un altro gruppo |
| Copia senza intestazione di un export con risposte | bassa | basso | errore visibile sulla riga (AC8) |
| Schema a metà: migrazione 1 applicata e 2 no (`migrate.yml` si ferma tra le due) | bassa | medio | le due sonde (`m3`, `partyReady`) sono indipendenti; test di entrambi gli stati (solo m3; nessuno), senza matrice (QA-2) |

## Steps
| Step | Tasks | Cosa può vedere o verificare lo sviluppatore |
|---|---|---|
| S1 | T1, T2, T3 | migrazione 1 applicata in locale; pgTAP verde (vincolo, salti, Annulla, chiavi pubbliche); unit del dominio; in Sala una persona segnata a mano via SQL non si può far sedere |
| S2 | T4, T5, T6 | Invitati: campo, Nuovo gruppo, "Assegna… > Viene a" con Annulla, riepilogo e filtro; Sala senza i solo al party, conferma e Annulla; Presenze con "Posti a tavola" |
| S3 | T7, T8, T9, T15 | pagina pubblica di un link misto e di uno tutto al party; CSV andata e ritorno; JSON con `partyOnly`; e2e della parte 1 e schema vecchio |
| S4 | T18, T10, T11 | migrazione 2; pgTAP prezzi e conteggi; unit della formula, degli stati e test dorato BR6 |
| S5 | T12, T13, T14, T16, T17 | foglio location, numero per le stime, totale, confronto, Budget e stima cambiata; JSON; e2e della parte 2; documentazione e Guida |

## Tasks
| # | Task | Owner | File (posseduti) | Dipende da | AC |
|---|---|---|---|---|---|
| T1 | Migrazione 1: colonna, grant, check, trigger `guests_a_party`, ridefinizione di `guests_bulk`, `guests_bulk_undo`, `set_seat_witnesses`, `create_guest_family`, `import_guests`, `rsvp_people_json`; tipi rigenerati; pgTAP | developer | `supabase/migrations/20261210100000_party_only.sql`, `supabase/tests/party_only.test.sql` (nuovo), `supabase/tests/guests_model.test.sql`, `supabase/tests/rsvp_public.test.sql`, `supabase/tests/rsvp_rls.test.sql`, `src/lib/supabase/database.types.ts` | — | AC10 (+ parti DB di AC2, AC3, AC6, AC7, AC8) |
| T2 | Dominio invitati: `partyOnly` nel tipo, `party.ts`, conteggi, filtro, validazione; unit | developer | `src/domain/guests/types.ts`, `party.ts` (nuovo), `counts.ts`, `filters.ts`, `validation.ts`, `guests.test.ts` | — | AC1-AC4, AC6 |
| T3 | Dati invitati: livello `m3`, `guestFields`, `setPartyOnly` (bulk) e `undoParty`, payload di famiglia e import, mappatura dei codici nuovi, `skipped_party` nelle azioni di Sala | developer | `src/features/guests/data.ts`, `schemas.ts`, `actions.ts`, `view.ts`, `seats-data.ts`, `tables-data.ts`, `data.fallback.test.ts`, `tests/integration/guests.data.test.ts` | T1, T2 | AC1-AC3, AC6, AC10 |
| T4 | UI Invitati: campo "Viene a", Nuovo gruppo, foglio "Assegna… > Viene a" con esito, conferma "lasciano il tavolo" (solo tavoli vivi), toast con Annulla, "Tavolo" e "Cambia posto" nascosti per i solo al party, "N solo al party saltati" in "Assegna a tavolo", messaggio `party_only_table`, segno in riga, titolo del gruppo, riepilogo, filtro e chip, riga di conflitto | developer | `GuestSheet.tsx`, `ChangeSeatDialog.tsx`, `FamilySheet.tsx`, `SelectionBar.tsx`, `GuestRow.tsx`, `GroupHeader.tsx`, `Summary.tsx`, `FiltersSheet.tsx`, `GuestsScreen.tsx`, `use-guest-actions.ts`, `field-labels.ts`, `components.test.tsx`, `guest-sheet-response.test.tsx` (in `src/features/guests/`) | T3 | AC1-AC4, AC6 |
| T5 | UI Sala: candidati, gruppo intero disabilitato o misto, "Senza tavolo" con la riga informativa, testimoni | developer | `src/features/guests/TableAddPeople.tsx`, `UnplacedList.tsx`, `TablesTab.tsx`, `WitnessesSwitch.tsx`, `seats.test.tsx`, `src/domain/guests/seating.ts` | T3 | AC6 |
| T6 | Presenze: "di cui N solo al party", "Posti a tavola", diete "(2 al party)" e segno accanto ai nomi | developer | `src/features/rsvp/summary.ts`, `PresenceCard.tsx`, `DietSummary.tsx`, `summary.test.ts`, `presence.test.tsx` | T2 | AC5 |
| T7 | Pagina pubblica: parse di `party_only`, testi di D3 sulla scheda, gruppo misto | developer | `src/features/rsvp/public-rpc.ts`, `public-rpc.test.ts`, `src/features/rsvp/public/RsvpPersonCard.tsx`, `public/components.test.tsx` | T1 | AC7 |
| T8 | CSV: colonna `invito`, nona colonna posizionale, errore di riga, modello, errore "non disponibile ora" sotto m3 | developer | `src/domain/guests/csv-export.ts`, `csv-import.ts`, `csv-export.test.ts`, `csv-import.test.ts`, `src/features/guests/import-actions.ts`, `ImportPreview.tsx`, `import-actions.test.ts` | T2, T3 | AC8, AC10 |
| T9 | JSON invitati: `partyOnly` con `select` e fallback propri | developer | `src/domain/export/types.ts`, `build.ts`, `export.test.ts`, `src/features/export/data.ts`, `tests/integration/export.data.test.ts` | T1 | AC9 |
| T10 | Migrazione 2: prezzi party, numeri party, `options_before_write`, `options_after_write`, `location_estimate_counts`; tipi; pgTAP | developer | `supabase/migrations/20261210200000_party_prices.sql`, `supabase/tests/location_costs.test.sql`, `supabase/tests/qa_location_costs_security.test.sql`, `src/lib/supabase/database.types.ts` | T1 | AC11, AC16, AC18 |
| T18 | Congelare da `main` il test dorato BR6: totali, righe e stati dei casi esistenti, con fascia e predefinita, come dati | qa-engineer | `src/domain/location-costs/estimate.golden.ts` (nuovo, poi in sola lettura), `estimate.golden.test.ts` (nuovo) | — | BR6 |
| T11 | Dominio stime: `Headcount`, `PartyPrices`, `resolvePeople`, `estimate`, `missing`, testi; test al massimo in bigint | developer | `src/domain/location-costs/types.ts`, `people.ts`, `estimate.ts`, `text.ts`, `index.ts`, `location-costs.test.ts`, `people.spouses.test.ts` | T18 | AC11, AC13, AC14, BR6 |
| T12 | Letture e scritture delle location: sonda `partyReady`, conteggi e numeri party, `optionColumns`, modello dell'opzione e riga "Prezzo party" di Confronta 2, testo del conflitto, etichette del conflitto e dello storico | developer | `src/features/location-costs/reads.ts`, `data.ts`, `actions.ts`, `schemas.ts`, `cost-form.ts`, `types.ts`, `src/features/decisions/data.ts`, `model.ts`, `types.ts`, `schemas.ts`, `field-labels.ts`, `model.test.ts`, `tests/integration/location-costs.data.test.ts` | T10, T11 | AC12, AC15, AC16, AC18 |
| T13 | UI location: numero per le stime a due parti, prezzo party nel foglio dell'opzione, avviso del doppio conteggio, dettaglio, confronto e Confronta 2, scheda dell'opzione, dialogo di conflitto, Budget e stima cambiata | developer | `src/features/location-costs/GuestCountDialog.tsx`, `CostsSection.tsx`, `CostBreakdown.tsx`, `CostCompare.tsx`, `EstimateSummary.tsx`, `BudgetLinkDialog.tsx`, `BudgetLinkControl.tsx`, `EstimateChangedHint.tsx`, `costs-section.test.tsx`, `views.test.tsx`, `budget-link.test.tsx`, `src/features/decisions/OptionFormSheet.tsx`, `OptionCard.tsx`, `CompareOptions.tsx`, `DecisionDetail.tsx`, `components.test.tsx` | T12 | AC11-AC17 |
| T14 | JSON location: `partyPricePerPerson` e numeri party, `select` separate | developer | `src/domain/export/types.ts`, `build.ts`, `export.test.ts`, `src/features/export/data.ts`, `tests/integration/export.data.test.ts` | T9, T12 | AC18 |
| T15 | QA parte 1: contratto del client vecchio (segno, posti, bulk), parità dei conteggi, e2e Invitati → Presenze → Sala/Annulla → pagina pubblica → CSV, schema vecchio, axe | qa-engineer | `tests/acceptance/old-client.contract.test.ts`, `tests/acceptance/guests.test.ts`, `e2e/invitati.party.spec.ts` (nuovo), `e2e/degraded.spec.ts`, `e2e/a11y.spec.ts` | T4-T9 | AC1-AC10 |
| T16 | QA parte 2: contratto del client vecchio (prezzi e numeri party), parità conteggi RPC/Invitati/Presenze (BR10), e2e stime → prezzo party → totale → confronto → Budget → stima cambiata, schema vecchio, axe | qa-engineer | `tests/acceptance/location-costs.test.ts`, `tests/acceptance/old-client.contract.test.ts` (dopo T15), `e2e/location-costs.spec.ts`, `e2e/degraded.spec.ts` (dopo T15), `e2e/a11y.spec.ts` (dopo T15) | T13, T14, T15 | AC11-AC18 |
| T17 | Documentazione funzionale e Guida, ADR-0006 da accettare | technical-writer | `docs/functional/invitati.md`, `conferme-di-presenza.md`, `sala-e-posti.md`, `scelte.md`, `budget.md`, `esportazione.md`, `docs/adr/0006-solo-al-party-colonne-additive-e-regola-posti.md` | T13 | AC17 (riga Guida), tutti (testi) |

**In parallelo:** T1 ∥ T2 ∥ T18; T11 subito dopo T18. Dopo T3: T4 ∥ T5 ∥ T6 (T6 dipende solo da T2) ∥ T7 ∥ T9. T8 dopo T3. T10 dopo T1 (tipi condivisi). T14 dopo T9 (stessi file). T16 dopo T15 (stessi file).

## Test plan
| Livello | Cosa | Casi (anche limite) | AC | Owner |
|---|---|---|---|---|
| Unit | `party.ts`, conteggi, filtro | gruppo misto; sposi saltati; già con quel valore; eliminati mai contati; filtro combinato con lato e risposta | AC1-AC4, AC6 | developer |
| Unit | `presenceCounts`, `dietSummary` | Sì al party che dice No (fuori); neonati al party; 0 al party = scheda e diete di oggi, senza "(0 al party)" | AC5 | developer |
| Unit | CSV | nona colonna; ` Party `/`TUTTO`; vuota; valore sbagliato; intestazione con `invito` in un'altra posizione; export con intestazione di prima (senza `invito`, con risposte) = tutto; file di 8 colonne senza intestazione; vecchio export con risposte senza intestazione = errore della riga; andata e ritorno con risposte e una riga party; modello con `invito`. I test esistenti sulla posizione delle risposte vanno aggiornati, non allentati | AC8 | developer |
| Unit | `estimate`, `resolvePeople`, stati, testi | party adulti, bambini (vuoto = adulti), neonati (vuoto = 0); 0 ≠ vuoto; tutte le righe al massimo insieme, centesimi esatti in bigint; `missing` main/party/both; `no_people` solo con entrambi a 0; costi "A persona" solo su main; manual null = 0; fascia con party 0; **dorato BR6** di T18 identico con party 0 | AC11, AC13, AC14, BR6 | developer |
| Unit | componenti | foglio di massa (esito, "Nessuno cambia."); conferma con max 5 nomi + "e altri N", solo tavoli vivi; "Salva e aggiungi un altro" conserva "Viene a"; "Tavolo" e "Cambia posto" nascosti; "N solo al party saltati"; riga "Viene a" nel conflitto; filtro vuoto "Nessuno viene solo al party." + "Togli il filtro"; scheda pubblica (gruppo misto, tutto al party senza "pranzo/cena/cerimonia/ricevimento", nessuno al party, con "Vengono tutti"); fieldset del numero; avviso del campo party e aiuto "Conta solo chi viene a tutto."; riga "Prezzo party" di Confronta 2; prezzo party nel conflitto della location; parser dello storico del client vecchio (copia congelata) con `party_prices`: niente errore, niente dettaglio | AC1-AC7, AC11-AC17 | developer |
| pgTAP | `party_only.test.sql` | default false su righe esistenti; check e trigger su INSERT e UPDATE diretti (tavolo, sposo), `guests_set_seat`, `guests_restore_seats` (codice `party_only_table`), assign_table (salta), `set_seat_witnesses` con persona al party in `p_move` (salta), undo assign_table (salta); `assign_group`, `delete`, `restore` su persone al party non falliscono; eliminazione e ripristino: segno tenuto, senza tavolo; sposo rifiutato; `party_on` toglie tavolo e posto, anche con puntatore a un tavolo eliminato; undo `party` con posto libero, occupato, tavolo eliminato (resta senza tavolo) e persona eliminata (saltata); sola lettura e altro matrimonio non cambiano nulla; famiglia e import con `party_only` e con valore non booleano | AC2, AC3, AC6, AC8, AC10 | developer |
| pgTAP | `rsvp_public.test.sql`, `rsvp_rls.test.sql` | chiavi esatte con `party_only` sia in `rsvp_page` sia in `rsvp_submit`; link misto, tutto al party, link di un altro gruppo (niente segno, niente fuga); link separato; `anon` non legge `guests.party_only` direttamente | AC7, AC10 | developer |
| pgTAP | `location_costs` / `qa_location_costs_security` | prezzi party fuori limite; su un'opzione non location; opzione eliminata; scrittura senza `decisions/write`; manual party fuori limite; storico con `party_prices` senza importi; conteggi party solo con `guests/read` | AC16, AC18 | developer |
| Integration | dati invitati e location | due stati indipendenti: solo `m3` (migrazione 2 assente) e nessuno dei due (42703); export con colonne mancanti senza perdere i prezzi | AC9, AC10, AC18 | developer |
| Acceptance | `old-client.contract` | entrambe le migrazioni applicate: liste di campi vecchie (persona, opzione, numero per le stime) non toccano segno, prezzi e numeri party; vecchio assign_table salta; vecchio seat diretto → codice stabile | AC10, AC18, BR8 | qa-engineer |
| Acceptance | parità | `location_estimate_counts` (main + party) = conteggi di Invitati e Presenze, con una persona al party che dice No, una eliminata e un neonato al party | BR10, AC11 | qa-engineer |
| E2E | `invitati.party.spec.ts` (flusso lungo a 320 px, più un breve passaggio desktop su segno in riga e conferma in Sala) | Nuovo gruppo misto → segna da modulo e massa → riepilogo e filtro → Presenze → Sala con conferma e Annulla (clic subito; la finestra di 8 s è nei unit con timer finti) → pagina pubblica (senza JS) → CSV andata e ritorno. Seed piccolo, mai la fixture "500 invitati" | AC1-AC8 | qa-engineer |
| E2E | `location-costs.spec.ts` | numero a due parti → prezzo party → totale e dettaglio → confronto → Porta nel Budget → stima cambiata dopo un nuovo segno | AC11-AC17 | qa-engineer |
| E2E | `degraded.spec.ts` | un caso per stato: solo `m3` (campo sì, prezzo party no) e schema vecchio (niente campo, filtro, prezzo party; totali come oggi; import `party` → errore) | AC10, AC18 | qa-engineer |
| E2E | axe | casi nuovi scritti per parte; 12 temi una volta sola in F4, solo sulle superfici nuove o cambiate (foglio persona e segmenti, interruttore, filtri, riga Sala, Presenze, scheda pubblica, foglio location e fieldset, dettaglio) | NFR | qa-engineer |

Note: pgTAP e unit li scrive lo sviluppatore. QA ne controlla i nomi contro AC10/AC18 nella review di F3 e li esegue. Ogni step esegue le proprie suite; il piano completo gira una volta sul risultato integrato. E2E con `E2E_PORT=3301` (`E2E_EMAIL_OFF_PORT=3312` per `degraded`), mai insieme al test dei 500 invitati; un fallimento sotto carico si ripete da solo prima di dichiararlo regressione. Controlli visivi di T15: i solo al party restano in "Segna presenza" e non compaiono nella stampa della Sala (DES-21). Solo nomi finti in seed e spec (BR9).

## Documentation plan
| Tipo | Destinazione | Cosa cambia |
|---|---|---|
| Funzionale (è anche la Guida in-app, `src/features/guide/source`) | `docs/functional/invitati.md`, `conferme-di-presenza.md`, `sala-e-posti.md`, `scelte.md`, `budget.md`, `esportazione.md` | "Viene a", conteggi, Posti a tavola, Sala, pagina pubblica, CSV `invito`, numero per le stime, prezzo party, stati, riga "da un costo R-09 al prezzo party" (AC17), campi JSON |
| Tecnico | commenti in testa alle due migrazioni (regole, come 20261206100000:1-19) | vincolo, op e chiavi nuove, compatibilità |
| ADR | `docs/adr/0006-solo-al-party-colonne-additive-e-regola-posti.md` (bozza, proposed) | precedente: segno per persona come colonna con regola del database su ogni percorso; prezzi party in colonne separate senza handshake |

## Release plan
- **Percorso:** PR → merge su `main` → produzione; il merge pubblica la produzione: **sì** (Vercel). Staging non usato (nessun `workflow_dispatch`). Se si apre la Preview della PR, usa il Supabase di staging senza migrazioni: prova solo il percorso dello schema vecchio.
- **Migrazioni:** al push su `main`, `migrate.yml` applica in ordine `20261210100000` e poi `20261210200000`, in parallelo al deploy Vercel. Le due direzioni (codice nuovo su schema vecchio e viceversa) sono coperte da AC10 e AC18.
- **Feature flag:** nessuno; il livello di schema fa da interruttore naturale.
- **Rollback:** riportare il codice alla versione precedente (`vercel promote` del deploy precedente, comando di produzione dello sviluppatore). Lo schema resta: il codice vecchio sullo schema nuovo è sicuro (BR8), con i limiti scritti in Critical points. Togliere colonne e vincolo richiede una migrazione a parte, rivista.
- **Controlli dopo il deploy:**
  - job `migrate` verde;
  - in produzione, prima e dopo il merge: totale stimato di ogni location, riepilogo Invitati, Presenze e posti identici (BR6);
  - la pagina pubblica di un link si apre identica a oggi;
  - nessun errore nuovo nei log Vercel.

## Decisions
| # | Decisione | Da | Data |
|---|---|---|---|
| P1 | Booleano `party_only` + check + trigger con codici stabili; `guests_set_seat` e `guests_restore_seats` non ridefinite (rifiutano tramite il trigger) | architect | 2026-12-10 |
| P2 | Massa e Annulla con `guests_bulk`/`guests_bulk_undo` (op `party_on`/`party_off`/`party`) | architect | 2026-12-10 |
| P3 | Conteggi party come chiavi aggiuntive; `guestList`/`yes` restano "tutti" | architect | 2026-12-10 |
| P4 | Prezzi e numeri party in colonne separate, nessun handshake | architect | 2026-12-10 |
| P5 | Due migrazioni nella stessa PR, una per parte | architect | 2026-12-10 |

## Change log
| Data | Cambio | Perché | Approvato da |
|---|---|---|---|
| 2026-12-10 | F2 round 1: `table_id` tolto sempre; Undo solo verso tavoli vivi; file `decisions/` in T12/T13; "Tavolo"/"Cambia posto" nascosti; T18 dorato congelato; casi di test aggiunti | DES-18..23, QA-1..10, PO-1..4 | architect |

## Outcome
Prima del merge (2026-12-10). Consegnato: invitati solo al party (categoria, conteggi, RSVP, posti, prezzo party), due migrazioni additive (`20261210100000_party_only`, `20261210200000_party_prices`), nessun feature flag. Revisioni chiuse: code 5 round, security 2, qa pass, design approved. Test: pgTAP 3470, integrazione/accettazione 1300, e2e 584 (tutti i browser), unit 2581. PR aperta su `main`; il merge pubblica la produzione (Gate C). Dopo il merge: job `migrate`, controlli post-deploy del piano, data di produzione da registrare.

In produzione il 2026-12-10: Gate C approvato, PR #17 squash `066c957`, job `migrate` verde (due migrazioni applicate), deploy Vercel `dpl_7Ci7f8Gmy9QL2jXgCrCAukhPX1cm` READY, numeri del database identici a prima del merge, nessun errore nei log. Rollback: il deploy precedente `dpl_2qqmx3bo6mM2CxZh9NYoCLeyLjM9`. Restano allo sviluppatore le prove da loggato. Seguiti: test e2e della Guida instabile (corretto in PR #18), "Per quante persone?" che si chiude con "Cambia" durante l'aggiornamento, messaggi a comparsa che coprono il contenuto a 320 px, avviso di idratazione su `<details open>` nella pagina pubblica.
