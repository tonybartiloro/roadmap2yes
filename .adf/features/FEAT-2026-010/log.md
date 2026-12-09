# FEAT-2026-010 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-08
- Request: {sentence or ticket link}
- Size: {XS|S|M|L} — {reason}
- Team: {roles}

## F0 intake — 2026-12-08
- Request: roadmap R-06 "Sala: disposizione visuale dei tavoli". Sviluppatore, 2026-12-08: "Procedi con r 06".
- Housekeeping: FEAT-2026-009 chiusa (done) e R-05 done, dal branch locale `chore/close-FEAT-2026-009` (c42f207) nel primo commit di questo branch.
- Size: M — una nuova vista interattiva (mappa della sala con trascinamento e alternativa da tastiera) sui tavoli già esistenti di R-03; il modello ha già `shape`, `pos_x`, `pos_y` (`supabase/migrations/20261202100000_guests.sql:54-71`), mai usati (`src/features/guests/tables-data.ts:11`). Al massimo una migrazione additiva (es. rotazione, dimensioni della sala). Nessun servizio nuovo.
- Team: product-owner, architect, designer, qa-engineer, developer, reviewer, technical-writer, release-manager.
- Evidenze: tavoli in `src/features/guests/{TablesTab,TableCard,TableSheet,TableAddPeople}.tsx`, `tables-data.ts`, `tables-actions.ts`; Guida `docs/functional/invitati.md:114-125`; grant di colonna su `guest_tables` (`20261202100000_guests.sql:250-251`).
- Nessuna autorizzazione permanente: Gate A (via roadmap, con domande), Gate B e Gate C si chiedono allo sviluppatore.

## F1 definizione — 2026-12-08
- product-owner: brief con AC1-AC14, BR1-BR9, decisioni proposte D1-D14.
- Sfida: architect (f1-architect, 3 bloccanti: ARC-1 spostare non deve alzare `version`; ARC-2 una colonna nuova romperebbe il codice nuovo sullo schema vecchio, quindi niente colonna e `shape` allargato a `rect_v`; ARC-3 pannello affiancato senza spazio a 1024 px, quindi pannello di oggi più barra "Sposta") e designer (f1-designer, DES-1..12: focus da tastiera, vista nell'URL, scroll trap sul telefono, target 24 px, stampa). Accolte tranne il pannello affiancato (DES-3) e un Tab per ogni tavolo (QD-1).
- Domande per lo sviluppatore: 14 (D1-D14), con risposte proposte, in una sola fermata (voce di roadmap).
- Risposte dello sviluppatore (2026-12-08) alle 14 domande: D1, D4, D5, D8, D10-D14 ok; D2 Sala anche su telefono; D3 forma e capienza alla creazione, tavolo degli sposi di default con testimoni a scelta, pista/buffet/ingresso non serviranno; D6 posti al tavolo dentro (segnaposto); D7 nomi anche sulla mappa in modo discreto; D9 i tavoli non si sovrappongono. Poi: una sola feature ("ok solo una feature", size L), gli sposi sono invitati ("pagano anche loro"), i neonati occupano un posto.
- Secondo giro di sfida: architect (ARC-13..25: compatibilità RPC RSVP con gli sposi, fallback di lettura, nomi mancanti, "vuoto" senza contare gli sposi, trigger dei posti, tre rilasci, ADR) e designer (DES-13..24: misure a 320 px, nomi e posti dove c'è spazio, sala vuota alla prima apertura). Accolte tranne lo spostamento automatico del tavolo che cresce (DES-19).
- Domande aperte per lo sviluppatore: D22-D26.
- Risposte finali (2026-12-08): "si, siamo tony e jessica" (D23) → collegamento automatico per nome, regola generica senza nomi nel codice; "no tutto uno" (D24) → un solo rilascio; "il resto confermo" (D22, D25, D26). Poi "puoi gia farlo tu perche ti ho detto che siamo tony e jessica" → nessun passaggio manuale se il nome corrisponde a una sola persona.
- Gate A (via roadmap R-06): brief con AC1-AC28, nessuna domanda aperta. Size L.
- Correzione dello sviluppatore (2026-12-08): "non fare nulla in automatico [...] non deve essere una 'feature' dell'app.. era una cosa oneshoot". Il collegamento automatico è stato tolto. I matrimoni esistenti non ricevono sposi in automatico (AC28, BR15). Il matrimonio dello sviluppatore viene sistemato con un'operazione una tantum in produzione subito dopo la migrazione, con il suo ok in quel momento e uno script fuori dal repo.

## F2 piano — 2026-12-08
- architect: plan.md (T1-T17 in 6 step, decisioni P1-P11) e bozza ADR-0005.
- Sfida: qa-engineer (f2-qa, QA-1..19, 4 bloccanti: tracciare AC28/BR8/BR12/BR15/BR16, corse sulla sovrapposizione, proxy schema vecchio con modi `sala`/`sposi`, contratto del codice vecchio sullo schema nuovo), designer (design.md final, f2-designer DES-25..33: contrasto 3:1 dei contorni con test sui token, misure intere, "Cambia posto" dalla scheda persona), product-owner (f2-product-owner PO-1..6: posti 1-2 del tavolo degli sposi, axe in 12 temi, Guida su neonati e lista vuota).
- Risposta architect: accolte tutte tranne la parte di QA-4 che chiedeva di servire in CI la versione precedente dell'app (sostituita dal contratto `old-client` via HTTP). Decisioni tecniche: sovrapposizione controllata nell'app sul server, senza guardia nel database; Annulla verso un punto occupato rifiutato; lettura a 3 livelli dello schema; funzioni admin idempotenti; churn dei test in T6 con costante `SPOUSES`.
- product-owner: brief allineato (AC20, AC28, BR16, D23) in "Allineamenti F2", senza cambiare lo scope di Gate A.
- Domande aperte per lo sviluppatore: nessuna oltre ai punti critici di Gate B.
- Gate B (2026-12-08): lo sviluppatore approva l'architettura ("Si"), con P2 griglia 48 × 30 fissata nel check, P6 matrimoni esistenti con il solo tavolo degli sposi, operazione una tantum solo con il suo OK al momento. Aggiornamenti dopo ogni step senza pause.

## F3 costruzione — 2026-12-08
- S1 (T1 d281cb0, T3 dd5abba + cc7ae9f, T2 3df330c + 209d981 + 872755b): design allineato; dominio puro (griglia 48 × 30, ingombri, posti, sposi, neonati con posto); M1 con 125 pgTAP. Review code-1 (REV-1..11) e security-1 (SEC-1..7) chiuse in 2 giri: tolto `begin`/`commit` esplicito (prova con `db push` locale che il file è atomico), ordine dei lock persone→tavoli, `lock_timeout` 5 s. Restano tracciati: retry 40P01 (T7), pre-lock nelle RPC bulk (T5), testi sui neonati (T8/T10/T11/T13). Produzione: 0 righe in `guest_tables` (conteggio in sola lettura). I 7 test di integrazione falliti localmente erano Mailpit spento.

## T5 (M2) — rotture attese in `npm run db:test` (per T4 e T6)
M2 applicata con `db reset`; `sposi.test.sql` (146) e `sala_posti.test.sql` (126) verdi. Ogni matrimonio nuovo ha ora 1 tavolo e 2 sposi (2 persone `yes`, 2 posti), quindi i conteggi dei file vecchi salgono. Elenco prima di T4/T6 (nessun file toccato tranne `sala_posti.test.sql`, mio: firma di `guests_first_free_seat` a 4 argomenti).

**Oracoli (T4):**
- `core_schema` test 2 (allowlist EXECUTE: manca `set_seat_witnesses(uuid,boolean,uuid[])`), 12 (grant UPDATE: `guest_tables.seat_witnesses`, `guests.witness`), 13 (grant INSERT: `guests.witness`).
- `guests_model` test 144 (allowlist audit di `guests`: `spouse`, `witness`) e 146 (di `guest_tables`: `spouses`, `seat_witnesses`).
- `qa_catalog_matrix` test 3 (voce di matrice per `set_seat_witnesses`), 8 (INSERT `guests.witness`), 9 (UPDATE `guest_tables.seat_witnesses`, `guests.witness`).
- `tests/acceptance/support/matrix.ts`: stesse voci (non eseguito).

**Churn dei conteggi (T6), tutti per "il matrimonio nuovo ha già 2 sposi `yes` e 1 tavolo":**
- `guests_import` (intero file, 78 test non eseguiti): riga 13 fa un UPDATE di massa su tutte le persone, anche gli sposi: `spouse_locked`. Va limitato alle persone del test (o usare `existingWedding()`).
- `guests_rls` 33 ("other wedding: sees its own guest only", 3 invece di 1) e 38 (5 invece di 3).
- `location_costs` 196 (conteggi per categoria: +2 adulti, +2 sì), 202 (ora 3 chiavi: `guestList`, `spouses`, `yes`), 203 e 204 (W2: 702 adulti, 352 sì), 205 (W1: 5 invece di 3).
- `qa_location_costs_security` 108-110 (conteggi di un matrimonio: +2 adulti, +2 sì), 119 (tre chiavi).
- `qa_cross_wedding` (intero file, 441 test non eseguiti): `qx_fill` riga 43 inserisce una risposta `yes` per ogni persona e trova già quelle degli sposi (`rsvp_responses_pkey`). Va escluso `spouse is not null`.
- `rsvp_couple` 31 ("every refusal wrote nothing", 2 invece di 0): le 2 risposte degli sposi.
- `rsvp_lifecycle` 66 ("the answers are kept", 3 invece di 1).
- `rsvp_public` 44 e 101 ("wrote nothing" / "W2 untouched": 2 invece di 0).
- `rsvp_rls` 28 ("partner reads the answers of W1", 3 invece di 1).
Non eseguiti qui: integrazione e accettazione (stessa causa attesa: conteggi, `qx_fill`-simili, `SPOUSES`).

**Scelte di M2 che T4/T6/T7/T12 devono conoscere:**
- Le guardie valgono anche per il proprietario del DB (nessun bypass per `postgres`): chi fa manutenzione su tutte le persone di un matrimonio nuovo deve escludere `spouse is not null`.
- Flag locali alla transazione, rimessi a `off` dalle funzioni: `r2y.spouse_admin` (tutto, e `version`/`updated_*` non si muovono, anche per `rsvp_links`/`rsvp_responses`), `r2y.spouse_sync` (solo nomi, senza versione). `private.bump_version()` (core) e `bump_version_except()` ora lo rispettano.
- Codici nuovi: `spouse_locked` (anche gruppo, categoria, testimone, nome), `spouses_table_locked`, `spouse_presence_locked`, `not_spouses_table`, `spouse_slot_taken`, `already_spouse`, `guest_not_found`, `guest_deleted`, `invalid_slot` (admin).
- `admin_mark_spouse(p_guest, p_slot, p_wedding default null)`: terzo parametro opzionale (rifiuta la persona di un altro matrimonio). `previous` ha id e valori strutturali (risposta: stato, origine, data; mai preferenze).
- `set_seat_witnesses` restituisce `previous` nella forma di `guests_bulk_undo` (op `assign_table`, con `seat`) e `previousOn`; per rimettere la scelta si scrive la colonna `seat_witnesses` (non versionata).
- `guests_bulk`/`guests_bulk_undo` hanno la chiave `skipped`; `location_estimate_counts` la chiave `spouses`.

## T6 churn (qa-engineer) — nessuna asserzione tolta o indebolita
Helper: `tests.spouses()` (= 2) e `tests.existing_wedding(prefix)` in `00_helpers.sql`; `SPOUSES` e `existingWedding(weddingId)` in `tests/acceptance/support/sql.ts`. `existing_wedding` = `make_wedding` + cancellazione di sposi e risposte con il flag `r2y.spouse_admin` (percorso di manutenzione di M2): senza sposi, solo il tavolo degli sposi, come un matrimonio prima di M2. Nei file con `tests.login` il valore va letto prima con `\gset` (`:spouses`): lo schema `tests` non è accessibile ai ruoli app.
- guests_import:setup (riga 13-15): `delete from guests/guest_tables` → solo `spouse is null` / `not spouses`; era `spouse_locked` / `spouses_table_locked` sui dati del seed, il file si fermava.
- guests_import:9 "nothing was written by the denied calls": 0 → 0 senza sposi (`spouse is null`); gli sposi non sono un import.
- guests_import:21 "sides are stored...": query senza matrimonio → limitata a W1 e `spouse is null`; trovava uno sposo "Anna" di un altro matrimonio (sporca per M2).
- guests_rls:33 "sees its own guest only": 1 → 1 + SPOUSES (nuovo comportamento, sposi del matrimonio nuovo).
- guests_rls:38 "partner sees the 3 guests": 3 → 3 + SPOUSES.
- location_costs:196 conteggi: adulti/sì +SPOUSES e chiave `spouses` = SPOUSES (nuovo: R-08 conta gli sposi).
- location_costs:202 "exactly the two keys": `guestList,yes` → `guestList,spouses,yes`.
- location_costs:203/204 (W2): 700 → 700 + SPOUSES adulti; sì 350 → 350 + SPOUSES.
- location_costs:205 isolamento W1: 3 → 3 + SPOUSES.
- qa_location_costs_security:108-110: adulti guestList/yes +SPOUSES e `spouses` = SPOUSES, per partner, plG e other.
- qa_location_costs_security:119 "exactly two keys": `guestList,yes` → `guestList,spouses,yes`; nessun nome/dieta nel risultato resta controllato (test 118).
- rsvp_couple:31, rsvp_public:44 e 101: risposte scritte 0 → SPOUSES (i rifiuti non scrivono nulla: restano solo le risposte degli sposi; più forte di "≠ 0", perché ne fissa il numero esatto).
- rsvp_lifecycle:66 "the answers are kept": 1 → 1 + SPOUSES.
- rsvp_rls:28: 1 → 1 + SPOUSES.
- rsvp.couple (integr.) "every write is forbidden...": `responses` = [] → SPOUSES risposte tutte `yes`/`couple`.
- rsvp.couple (integr.) describe "volumes" (5 test: 2500/rollback/partial/5000/emoji): matrimonio creato con `existingWedding()`; sono test di volume sulle persone aggiunte, i conteggi esatti (2500, 5000, 0, 1) restano quelli di prima. Gli sposi coi massivi sono coperti dai nuovi test di T7/T12.
- rsvp.actions "starts with no link, no answer...": `responses: []` → SPOUSES risposte `yes`/`couple`, il resto dell'oggetto identico.
- rsvp.actions "exports answers and link states": `rsvpResponses` = [Anna] → contiene Anna e ha 1 + SPOUSES voci.
- guests.data "reads nothing at first": `{guests:[],groups:[],tables:[]}` → SPOUSES sposi ("Partner 1/2", lati A/B, adulti, senza gruppo) sul tavolo degli sposi, nessun gruppo; la lettura della famiglia resta vuota.
- guests.data "adds people and groups": array esatto → 1 + SPOUSES persone, la nuova identica a prima.
- guests.data "delete, restore, ... Svuota": `tables` = [] dopo Svuota → resta il solo tavolo degli sposi (non eliminabile).
- rsvp.concurrency "25 parallel submits": audit ≤ 20 → ≤ 20 + SPOUSES (creazione delle risposte degli sposi).
- rsvp.concurrency "mark_presence against restore": righe ≤ 8 → ≤ 8 + SPOUSES.
- rsvp.couple-api "the denied calls changed nothing": risposte = [] → SPOUSES risposte `yes`/`couple`.
- rsvp.deadline (3 test): risposte [] → SPOUSES `yes`/`couple`; `["yes"]` → 1 + SPOUSES `yes`, più controllo esplicito della riga di Alba (`guest`).
- rsvp (accept.) "counts ... same after any GET": `responses|1|` → `responses|${1 + SPOUSES}|`.
- rsvp (accept.) `someone()`: prende un ospite con `spouse is null` (uno sposo ha già una risposta: il test "nothing written" non avrebbe senso).
- REV-16 (rivisti): guests_import:9 ora conta tutte le persone di W1 = SPOUSES (non più `spouse is null` = 0); rsvp.concurrency audit: righe della persona ≤ 20 (limite originale) + altre righe = esattamente SPOUSES INSERT; rsvp.concurrency mark_presence/restore: righe degli id ≤ 8 (originale) + righe degli sposi = SPOUSES `yes`. Prima erano limiti `+ SPOUSES` più larghi.
- rsvp.concurrency "restore whose token is stale": `{restored:1,left:1}` → `+ left_spouses: 0` (chiave nuova di 7328c37, esatta).
- rsvp.couple-api: cast `as` sostituito da guardia `Array.isArray` (tsc TS2352), stessa asserzione.
Non miei, falliti dopo M2: `export.data` (2), `location-costs.data` (2) per T8; `guests.tables`, `guests.actions` per T7.
- S2 (T5 c4d9855 + 28f14fa + 7328c37, T4 e36058d, T6 ef82b5e + bf6acad): M2 sposi e testimoni (158 pgTAP), matrice di sicurezza (139), oracoli e tipi, churn dei test (vedi "T6 churn"). Review security-2 (SEC-8..12) e code-2 (REV-12..18) chiuse in 2 giri: flag degli sposi validi solo fuori da `anon`/`authenticated`, `rsvp_status` senza sposi, `invalid_previous`, pre-lock in tutte le undo, `seat_spouse`, `skipped_spouses`/`left_spouses`, `p_wedding` obbligatorio. db:test 3319 verdi. Restano 6 test di integrazione nei file di T7/T8 (S3). Follow-up fuori scope: l'audit di `wedding_partners` (R-01) contiene nomi ed email (SEC-11).
- S3 (T7 ccafea7 + a6a1ca9 + 796bdbb + 963b961, T8 26068e6 + 67a518c, coordinatore b8a2215 + f833640): dati e azioni di Invitati (sovrapposizione controllata sul server, Annulla rifiutato su punto occupato, posti, testimoni, 3 livelli dello schema, un retry su 40P01, forbidden distinto da not_found); esportazione, CSV, Presenze, stima e Opzioni con gli sposi. Review code-3 (REV-19..30) chiusa in 2 giri; testi non presenti in design.md (REV-23) al controllo visivo di S4. Integrazione completa verde.
- S4 (T10 c9aeb90 + 46ca104 + cc2abf1, T11 7d7940a + 72941b6 + ca861aa + 6cd7d44, T9 132915d + 4b69184 + 2cf3682 + a58f624 + d3ab13d, coordinatore cablaggio `skippedSpouses`): Sala con mappa, trascinamento, tastiera, Sposta, Da posizionare, avvisi D26, stampa; pannello con posti numerati, Cambia posto, forma; sposi e testimoni nelle schede; sposi saltati in Presenze e nelle azioni di massa; `canWrite` dal server; stampa senza la barra dell'app. Review code-4 (REV-31..40) chiusa in 2 giri (REV-39: finestra di 1,5 s accettata). Controllo visivo design-1 (DESV-1..12) in 2 giri nel browser: tutto chiuso tranne DESV-2 (nome accessibile = testo visibile) corretto in d3ab13d e da confermare con axe nei 12 temi in S5 (T12). Non controllati nel browser: membro in sola lettura, stato "non pronta", PDF reale. Screenshot fuori dal repo.
- S5 (T14 4f9050d, T13 5264f7d, T15 e834b1b, T12 in tre parti: T12a d21b03a + 5ed7ffa + d4d1a89, T12b 2db00e3..0c4f53e, T12c 90eb559 + cb0993c + d6601b8 + 651cc5f; coordinatore f5d9789 Aiuto della Sala, f59c9e5 nomi d'esempio neutri nei test Home, 9f56aab contrasto e BR15, b56729b rsvp.couple, 1c3121f link della Guida): checklist "Rilascio R-06", Guida "Sala e posti" e documenti tecnici, ADR-0005 accettato, seed con 80 tavoli, concorrenza 50 giri e contratto old-client verdi, churn e2e (411→482 su 486), nuovi e2e della Sala (desktop, mobile, axe 12 temi, degraded r03/m1). Il primo agente T12 ha finito il budget prima di eseguire: lavoro diviso in T12a/b/c in sequenza. Finding QA: QA-F1 (attese vecchie, corretto), QA-F2/QA-F3 (conteggi con gli sposi in Esporta CSV e nell'avviso data; 3bcb719), QA-F4 (toast del ripristino) e QA-F5 (DESV-2 ancora aperto: testo del tavolo senza spazio) corretti in e8034d4; e2e della Sala 15/15 dopo la correzione. Seguito fuori ambito: circa 45 file di test anteriori a R-06 contengono ancora i nomi veri della coppia.
- S6 (T16 5867504 → 2cb5f35, T17 code-5 63cbae9 → 1f8c37e approvato; coordinatore REV-47 in e8034d4, REV-48 1b781eb): script una tantum in tre blocchi, ognuno una sola chiamata SQL (ricerca; segna+verifica atomico con guardia sui nomi; annulla idempotente). Niente psql né password: in produzione si esegue con lo strumento SQL già collegato, solo con l'OK dello sviluppatore in quel momento. Provato in locale su matrimoni finti.
- Integrazione (HEAD 80c638f → e7985e8): `adf verify` pass; pgTAP 3319/3319 (su db:reset fresco: 4 s; il DB locale gonfio di ~72k invitati di prove precedenti lo portava a 26 min, non riguarda la CI che resetta una volta); integrazione 1260 pass, 2 skip; e2e tutti i progetti 554 pass + il test di scala 500 invitati (sensibile al carico, da solo 65-114 ms) e i 2 che seguono nel blocco seriale, rilanciati da soli: 3/3. Fix: AC19 pgTAP contava i testimoni di tutti i matrimoni (il seed della sala ne siede) → limitato al proprio (80c638f).
- QA qa-2 (4f93255): AC1-AC28 e BR1-BR16 tutti coperti, nessun buco; QA-F1..F5 chiusi. Design design-2 (b282b69): nessun blocking; DESV-13/14 should e DESV-15/16/17 nit corretti in e7985e8 (conteggio sul tavolo solo se ci sta, nomi solo dove le etichette non si sovrappongono, legenda di stampa condizionale, testi). e2e della Sala 21/21. Non provati dal vivo dal designer (permessi del classificatore): membro in sola lettura e "Sala non ancora pronta", coperti dagli e2e.
- F4: documentazione già scritta in S5 (T13, T14, T15); Guida coerente con il comportamento finale dei nomi.
