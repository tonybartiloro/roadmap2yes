# FEAT-2026-012 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-10
- Request: roadmap R-10 ("Procedi con R-10"). Invitati solo al party: categoria, conteggi, RSVP e prezzo party per location (`.adf/roadmap.md → R-10`).
- Goal: la coppia segna chi viene solo al party; l'app li conta a parte negli invitati, nelle risposte e nei costi della location (prezzo party a persona nel totale stimato).
- Size: L (the roadmap says M). It is cross-cutting: Invitati, public RSVP page, RSVP tools, Sala and Location costs. It needs a data model change with migrations, and it touches the public page that guests reach without logging in. The method raises the size for migrations and shared contracts.
- Team: product-owner, architect, designer, developer(s), qa-engineer, reviewer (+ security round), technical-writer, release-manager.
- Housekeeping: FEAT-2026-011 closed (`chore(adf): close FEAT-2026-011`); it has no roadmap item.

## F1 round 1 — designer objections
Severity: blocking / should / could. Evidence = brief AC or existing UI. `Q` = question-for-developer.

- **DES-1 (should, Q)** "Invitato/a al party" (AC7): l'app non ha il genere, e lo screen reader legge "invitato barra a". Proposta neutra: etichetta "Invito: solo al party" sulla scheda, più una riga "Ti aspettano al party." Nessuna forma declinata. In un gruppo misto, le persone "a tutto" mostrano "Invito: a tutto", così la differenza è esplicita; se nessuno è al party, la pagina resta identica a oggi.
- **DES-2 (should, Q)** Pagina pubblica senza ora né luogo: un invitato che legge "party" non sa dove andare. Proposta: sotto il segno, "Ora e luogo te li dicono gli sposi." (testo fisso, senza dati nuovi). Verificare anche titolo e introduzione della pagina quando TUTTE le persone del link sono al party: non devono dire "pranzo" o "cerimonia" se oggi lo dicono (da controllare nel codice in F2).
- **DES-3 (should, Q)** Etichetta "Invito" (AC1) collide con "Invia i link", "inviti" e con il link d'invito. "A tutto" da sola nel filtro e nel chip non dice a cosa. Proposta: campo "Viene a" con "Tutto" e "Solo al party"; chip "Viene a: solo al party"; colonna CSV resta `invito` (come da AC8). Aiuto sotto il campo: "Chi viene solo al party non ha posto a tavola."
- **DES-4 (should)** Presenze "Sì 30 · 8 solo al party" (AC5) è ambiguo: i 30 includono gli 8? E i posti? Proposta: "Sì 30, di cui 8 solo al party" e una riga "Posti a tavola 22" (testo, non colore). Con 0 al party niente aggiunta. Stessa forma nel riepilogo Invitati ("42 persone, di cui 10 solo al party").
- **DES-5 (should)** Sala, persona seduta che diventa solo al party (AC6): la conferma con i nomi deve reggere 30+ persone (massimo 5 nomi, poi "e altri 12") e deve fondersi con la conferma di "Assegna… > Viene a" in un solo passo, non due. Dopo l'Annulla, se qualche posto è occupato: "Ho rimesso 3 persone; 1 posto era già occupato." (come BR11). Un testimone seduto al tavolo degli sposi che diventa solo al party: stessa regola, ma il conteggio "N testimoni siedono…" si aggiorna (verificare in F2). Q: i testimoni valgono come gli altri? Proposta sì.
- **DES-6 (should)** "Aggiungi un gruppo intero" con gruppo tutto solo al party: la voce non sparisce (sembrerebbe un errore), resta disabilitata con motivo "Sono tutti solo al party." Gruppo misto: esito "Aggiunte 3 persone; 2 solo al party non hanno posto." Il filtro "Senza tavolo" non le mostra: sotto l'elenco la riga "2 persone solo al party non hanno tavolo." (informativa, non errore).
- **DES-7 (should)** Azione di massa (AC3): oggi "Assegna…" ha 2 voci (SelectionBar.tsx:148-168). Proposta: terza voce "Viene a" che apre lo stesso foglio di "Assegna a gruppo": scelta a due opzioni, riga di esito calcolata PRIMA ("12 cambiano, 3 hanno già questo valore, 2 sposi saltati"), bottone "Segna". Se nessuno cambia: bottone disabilitato e "Nessuno cambia." Poi toast con Annulla 8 s. Niente conferma separata dopo il foglio, tranne quando qualcuno lascia il tavolo (DES-5).
- **DES-8 (should)** Nuovo gruppo (AC2): per riga una scelta a due valori occupa troppo a 320 px con 6 righe. Proposta: per riga un interruttore "Solo al party" (`ui/switch.tsx`) con etichetta visibile; in cima "Viene a" a due segmenti per tutte le righe. Regola identica a quella del lato (verificare in FamilySheet che cambiare il valore in cima non cancelli le righe già toccate a mano: se oggi le sovrascrive, resta così per coerenza e lo diciamo sotto il campo).
- **DES-9 (should)** Numero per le stime (AC9): sei campi. Proposta: due `fieldset` con `legend` "Tutto" e "Solo al party", ognuno con Adulti/Bambini/Neonati; etichette accessibili complete ("Adulti, solo al party"), `inputmode="numeric"`, uno sotto l'altro sotto i 640 px. Solo al party vuoto = 0, con aiuto "Lascia vuoto se non ci sono." I dettagli delle fonti (radio) mostrano entrambe le parti ("92 + 30 solo al party"). Il testo "per 92 persone + 30 solo al party" ovunque; con 0 al party si legge come oggi.
- **DES-10 (should)** Foglio location (AC10): "Prezzo party a persona" subito dopo "Prezzo a persona", stessi tre campi e stesse regole, nomi accessibili distinti ("Prezzo party, adulti"). Aiuto: "0 se il party non costa; vuoto se non lo so." Con persone al party > 0 e adulti vuoto, il campo mostra l'avviso (non solo il totale). Per i costi "A persona" (Q4) l'aiuto del tipo dice "Conta solo chi viene a tutto."
- **DES-11 (should)** Stati del totale (BR6): con entrambe le mancanze, un solo messaggio "Incompleta: mancano il prezzo a persona e il prezzo party", non due righe. Nel dettaglio, le righe "A persona" devono dire quante persone contano ("× 92 persone a tutto") altrimenti la somma non torna con "Party · 30 adulti × € 40 = € 1.200". Righe party per bambini e neonati solo se > 0, come le righe esistenti.
- **DES-12 (could, Q)** Avviso doppio conteggio (AC13): se appare su ogni costo "A quantità" sarà rumore (es. "Torta"). Proposta: un solo avviso a livello di foglio, non per riga, quando ci sono persone al party e almeno un costo "A quantità": "Hai N persone solo al party. Se un costo a quantità le conta già, non contarle due volte." Informativo (`ui/alert.tsx`), mai bloccante.
- **DES-13 (should)** Riga in lista (AC1): il segno è testo accanto al nome, sulla seconda riga con le altre etichette; a 320 px va a capo, non si taglia, ordine di lettura nome → segno → risposta. Mai solo colore (il tratto colorato è un di più). Intestazione gruppo "· 3 solo al party": invariabile al plurale, ok.
- **DES-14 (could)** Filtro vuoto: "Viene a: solo al party" senza risultati mostra "Nessuno viene solo al party." con "Togli il filtro"; con la sola scrittura mancante non cambia nulla (sola lettura: il campo si vede come testo, non disabilitato, come oggi).
- **DES-15 (could)** Riepilogo alimentare (AC5): la persona al party resta nella conta; per chi ordina il pranzo il totale per dieta è fuorviante. Proposta minima: accanto a ogni dieta "(2 al party)" quando > 0. Se troppo, resta il solo segno accanto ai nomi come da AC.
- **DES-16 (could)** CSV: errore "Riga 5: «invito» deve essere «tutto» o «party»." Accettare anche maiuscole e spazi attorno (già così per il tipo? verificare in F2).
- **DES-17 (could)** Costi R-09 già scritti ("Ospiti solo al party · 30 × € 40"): una riga in Guida, nessun avviso invasivo oltre DES-12.

Questions for developer (proposte): (a) DES-1/DES-3 etichette neutre "Viene a: Tutto / Solo al party" e "Invito: solo al party" sulla pagina pubblica; (b) DES-2 riga "Ora e luogo te li dicono gli sposi."; (c) DES-5 i testimoni seguono la stessa regola; (d) DES-12 un solo avviso per foglio.

## F1 round 1 — architect objections
Severity: blocking / should / note. `Q` = question-for-developer.

- **ARC-1 (should) BR8 without a handshake.** Old writers patch named columns only (`decisions/data.ts:536-541`, `guests/data.ts:708-713`, `location-costs/data.ts:97-106`) and the RPCs read named keys (`create_guest_family` 20261202100000:296-306, `import_guests` 20261202200000:111-121). New columns (`guests.party_only boolean not null default false`, `decision_options.party_price_adult/child/infant_cents`, `location_estimates.manual_party_*`) are never rewritten by old code, so no `cost_items_writer`-style handshake is needed (that one exists because `cost_items` is one jsonb list rewritten whole, 20261206100000:105-120). What must change: the deleted-option tuple and `costs_location_only` in `options_before_write` (20261206100000:73-74, :97-101), the history trigger (20261205100000:219-223, new field `party_prices`, no amounts; label in `field-labels.ts:50`, check the old client's fallback for an unknown key), column grants (20261205100000:97-99, :305-308). AC15 BR8 test = old field lists against the new schema.
- **ARC-2 (blocking) BR4 must be a database rule, AC15 must say so.** Migrate runs in parallel with the deploy (`migrate.yml:18-20`) and five paths seat people without knowing the flag: `guests_set_seat` (20261208200000:1025), `guests_bulk` assign_table (:452-511), `guests_bulk_undo` assign_table (:595-621), `set_seat_witnesses` (:1143-1207), direct `assignGuest` (`guests/data.ts:704`). Proposal: `check (not party_only or table_id is null)` and `check (not party_only or spouse is null)` (next to :37); `guests_bulk`/`set_seat_witnesses` skip party-only and return `skipped_party`; `guests_set_seat` refuses `seat_party_only`; `admin_mark_spouse` (:1292) sets `party_only = false`. Add to AC15: "il database rifiuta un posto a tavola per una persona solo al party".
- **ARC-3 (should) Marking and Undo through the existing bulk/undo pair.** New ops in `guests_bulk` (`party_on`/`party_off`, no target): set the flag and clear `table_id`/`seat` in one statement, `previous` carries `party_only, table_id, seat`. `guests_bulk_undo` (validation :546-551) accepts op `party`: restores the flag, then the seat via the existing `r2y.seat_mode` path (:607-618, BR11 "se libero"). The single-person form (AC1) saves `party_only` + `table_id/seat = null` in its versioned patch and its Undo calls `guests_bulk_undo` with one item. Same signatures, `create or replace`.
- **ARC-4 (should) Counts: additive keys, manual stays six numbers.** The live body of `location_estimate_counts()` is 20261208200000:986-1016 (not 20261205100000:319). Keep `guestList`/`yes` = everyone (old code unchanged) and add `guestListParty`/`yesParty` triples (subsets); new code derives "a tutto" = total − party; absent keys = 0 on an old schema. Manual needs the party numbers (else under "Scrivo io" the party price never applies and BR6 is inconsistent): three nullable columns, null = 0. `People` becomes `{ main, party }` across `people.ts:62,113` and `estimate.ts:112`; with party = 0 every total is unchanged, so no false "La stima della location è cambiata" after the migration.
- **ARC-5 (should, Q) Public page: one function, one open point.** Only `private.rsvp_people_json` (20261203200000:129-142) changes (adds `party_only`); it already feeds `rsvp_page` (20261204100000:587) and `rsvp_submit` (:631, :678), whose bodies stay. The public parser ignores extra keys (`rsvp/public-rpc.ts:82-99`). `rsvp_cover` stays: party-only people must still be covered to answer. The page also returns the chosen location `name/comune` (20261204100000:581): for a link where everyone is party-only it names the lunch venue. Q: show it as today? Proposal: yes (the party is usually there), DES-2 line covers the doubt. pgTAP exact-keys test updated.
- **ARC-6 (should) New code on an old schema.** Every new read/write must be level-gated like `GUEST_COLUMNS` (`guests/data.ts:263-279`): add level `m3`; one probe for the option/estimate columns (as `costsWritable`, `decisions/data.ts:534`); `export/data.ts` selects too. Below m3: party controls hidden; an import row with `invito=party` must not be silently stored as "tutto" (`import_guests` ignores unknown keys) → preview row error "non disponibile ora".
- **ARC-7 (note) CSV.** Headerless 8-column files keep working (`csv-import.ts:401,419`); `invito` goes after `note` and before the RSVP columns (`csv-export.ts:12-27`), which shift right: by-name import unaffected. A headerless copy of an export with RSVP columns now fails on row 9 ("sì" is not `tutto/party`): an error, not a silent change. Acceptable.
- **ARC-8 (note) Audit.** `party_only` is structural: `guests_audit` excludes only personal columns (20261202100000:7-16, :199), so it enters `audit_log` like `category`; `guests_model.test.sql` allowlist updated. Brief NFR "non entra in audit" should read "né storico delle decisioni né Novità".
- **ARC-9 (should, Q) Split.** 15 AC, ~10 SQL functions rebuilt (ARC-1..5) plus the estimate type across every cost view. Proposal for Q6: two PRs in this feature, each with its own additive migration. PR1 AC1-AC8 + guest part of AC14-AC15 ships alone coherently (stime still count everyone, the R-09 workaround keeps working); PR2 AC9-AC13 + location part. Precedent D15/D24 was one PR, but with a smaller SQL surface.
- **ARC-10 (note, Q) Witnesses.** A party-only witness is allowed but never seated (`set_seat_witnesses` skips, ARC-2); agrees with DES-5 (c).

## F1 round 1 — product-owner responses
Brief restructured: part 1 = AC1-AC10; estimates and party price moved to "Parte 2" (D6). 27 accepted, 0 rejected (ARC-9 accepted in the coordinator's form).
- DES-1 accepted: neutral "Invito: solo al party" + "Ti aspettano al party." (AC7, D3).
- DES-2 accepted: fixed line "Ora e luogo te li dicono gli sposi."; title/intro check in F2 (AC7).
- DES-3 accepted: field "Viene a: Tutto / Solo al party", chip, help text; CSV stays `invito` (AC1, AC4, D1).
- DES-4 accepted: "di cui 8 solo al party" and "Posti a tavola 22" (AC4, AC5).
- DES-5 accepted: max 5 names, confirmation merged into one step, Undo message; witnesses same rule (AC3, AC6, D2).
- DES-6 accepted: group command disabled with reason, mixed outcome, "Senza tavolo" line (AC6).
- DES-7 accepted: "Assegna… > Viene a" sheet with outcome computed before (AC3).
- DES-8 accepted: top segment + per-row switch, same rule as lato (AC2).
- DES-9, DES-10, DES-11 accepted for part 2 (Parte 2 section).
- DES-12 accepted: one informative alert per sheet (part 2, D5).
- DES-13 accepted (AC1). DES-14 accepted (AC4; read-only as text, AC1).
- DES-15 accepted: "(2 al party)" per diet (AC5).
- DES-16 accepted: error text, case/space tolerant (AC8). DES-17 accepted: Guida line (part 2).
- ARC-1 accepted: no handshake; BR8 reworded; history/option guards go to part 2.
- ARC-2 accepted (blocking): no seat for party-only is a DB rule on every path (AC10, BR4).
- ARC-3 accepted: mechanism for the plan; AC3/AC6 Undo restores flag, table and seat.
- ARC-4 accepted: three manual party numbers, additive count keys (part 2).
- ARC-5 accepted: location shown as today (AC7, D3).
- ARC-6 accepted: schema level gate, import `party` on old schema = preview error (AC10).
- ARC-7 accepted: noted in AC8. ARC-8 accepted: BR7 (audit_log yes, decision history/Novità no).
- ARC-9 accepted in the coordinator's form: part 2 becomes a new roadmap item, not a second PR here (D6).
- ARC-10 accepted: party-only witness allowed, never seated (BR4, D2).

## Gate A — 2026-12-10
- Developer: "Confermo , ma tutto un'unica feature". D1-D5 confirmed as proposed.
- D6 split rejected: one feature and one PR built in steps (part 1 AC1-AC10, part 2 AC11-AC18); estimates and party price back in scope, BR6 rewritten (0 party = today's estimates). Brief approved, 18 AC.

## Requirements stop — 2026-12-10
- Presented D1-D6 with proposed answers and the part-1 brief (AC1-AC10, BR1-BR9). D6 changes R-10's approved scope (estimates and party price move to a new roadmap item), so it is asked as a roadmap change. Waiting for the developer.

## F2 round 1 — designer objections
Check of plan.md (tasks T1-T17) against every screen state of design.md.
- **DES-18 (should)** AC15/AC12/AC16 screens live outside T12/T13 ownership: `src/features/decisions/` has `OptionFormSheet.tsx` (costs form state, dirty check :126, save :318-347), `OptionCard.tsx` (:122), `CompareOptions.tsx` (hard-coded "Incompleta: manca il prezzo a persona" :27, "Confronta 2" rows), `DecisionDetail.tsx`, `model.ts`, `types.ts`, `schemas.ts`. T12 owns only `data.ts`, `field-labels.ts`, `model.test.ts`. Without them party price cannot be saved from the form, "Confronta 2" has no "Prezzo party" row and the old "manca il prezzo a persona" message survives. Proposal: add these files to T12 (model/types/schemas/OptionFormSheet) and T13 (CompareOptions, OptionCard, DecisionDetail), plus `cost-form.ts` already in T12.
- **DES-19 (should)** `GuestSheet.tsx:660` has a "Tavolo" field. Not in the plan: a party-only person must not be offered a table. Rule: with "Solo al party" chosen, "Tavolo" is hidden and replaced by "Chi viene solo al party non ha posto a tavola."; for a seated person the save carries `table_id: null` after the names confirmation. In the same edit, choosing a table then "Solo al party" clears the table silently (no confirmation, the person was not yet seated). Add to T4.
- **DES-20 (should)** Conflict dialogs (AC1 guests, AC16 location) are in `GuestSheet.tsx`/`TableSheet.tsx` and the decisions detail; T4 lists `GuestSheet.tsx` but the conflict row for "Viene a" needs a test case and the location conflict (`DecisionDetail`/model) falls in DES-18. Add explicit test cases in T4/T13 (not new files).
- **DES-21 (should)** "Segna presenza"/`MarkPresenceDialog`, `RsvpQueue` and Sala print (`RoomPrint`) are untouched in plan: confirm in F3 that party people still appear in "Segna presenza" and not in the printed Sala. Add one line to T15 visual checks (no code).
- **DES-22 (could)** T7 covers `RsvpPersonCard`; the public page `RsvpPersonCard` for "Vengono tutti" must not hide the party line: add case in `public/components.test.tsx` (mixed group, party-only group, no party).
- **DES-23 (could)** T6 `DietSummary`: "(2 al party)" appears per diet only when > 0; add the 0 case to `presence.test.tsx` (card identical to today).
- Coverage otherwise complete: AC2-AC6 (T4/T5), AC5 (T6), AC7 (T7), AC8 (T8), AC11, AC13, AC14, AC17 (T11, T13), AC18 (T14).
- No new questions for the developer.

## F2 round 1 — qa objections
Overall: every AC maps to a level, proportionate; no matrices needed. 0 blocking, 6 should, 4 note.
- **QA-1 (should)** BR6 golden. Evidence: Test plan says "dorato su cost-items.cases.ts", owned by the developer who also rewrites `estimate`. A golden regenerated from the new code proves nothing. Proposal: freeze expected totals/lines/states for the existing cases from `main` before T11 (committed as data in step S4's first commit), assert with party 0 including `resolvePeople` fascia/predefinita; QA reviews that the fixture was not edited in the T11 diff.
- **QA-2 (should)** Partial-schema states. Evidence: two migrations, two probes (`m3`, `partyReady`) but the degraded e2e and Integration rows treat "old schema" as one state. The deploy can leave m3 present and party columns absent (and migrate.yml can fail between them). Proposal: T15/T16 and `data.fallback.test.ts`/`location-costs.data.test.ts` cover both independently (m3 only; neither); degraded e2e one case each, no full matrix. Also old-client contract: both migrations applied, then each old field list (guest and option/location) saves without touching sign, prices, manual party numbers.
- **QA-3 (should)** DB rule from every path: add to `party_only.test.sql` list: BR5 soft-delete then restore (sign kept, no table; `guests_restore_seats` on a party person rejected), undo `party` on a soft-deleted person, bulk ops other than assign_table (set_type etc.) on party people do not fail, INSERT with `party_only=true` and `table_id`/`spouse` (insert path of the trigger), and witness add with `p_move` containing a party person. Plan lists most but not insert, delete/restore, other bulk ops.
- **QA-4 (should)** Public RPC. Evidence: plan pgTAP row names `rsvp_public.test.sql` "chiavi esatte" only; `rsvp_people_json` feeds `rsvp_page` and `rsvp_submit` (two return paths). Proposal: exact keys asserted on both; a mixed link, an all-party link, and a second group's link (no sign, no leak); old-schema-free check that anon cannot read `guests.party_only` directly. AC7 title/intro: add a component test on an all-party link asserting no "pranzo/cena/cerimonia/ricevimento" text, rather than relying on the grep in the plan.
- **QA-5 (should)** CSV compatibility cases missing: (a) headed export from before this change (no `invito`, answers columns) imports as "tutto"; (b) headerless 8-column file without answers still imports (9th column absent); (c) headerless old export with answers fails on the 9th column with the row error, not silently; (d) round trip with answers and a party row; (e) template includes `invito`. Existing tests that assert answer column positions will shift: T8 must update them, not loosen them.
- **QA-6 (should)** Arithmetic range. Evidence: unit row says "1e11 × 9999 in bigint". Six lines at that limit (~6e15) approach 2^53 (~9.0e15) with `Estimate` in JS numbers; plus costs, risk of silent precision loss. Proposal: T11 states whether the sum is bigint or guarded (a test at the maximum of all lines together, asserting exact cents); the DB-side limits are already per-column.
- **QA-7 (note)** Ownership/scope. pgTAP and unit are developer-owned; QA owns acceptance, parity, e2e, degraded, axe. Proposal: QA reviews pgTAP names against AC10/AC18 in the F3 review, and runs it. T9/T14 and T1/T10 share files: they are sequenced, no action. AC2 (Nuovo gruppo mixed) and AC9 are only unit/integration: add one "Nuovo gruppo misto" step to `invitati.party.spec.ts` (it exercises `create_guest_family` end to end); JSON stays at integration level, no new e2e.
- **QA-8 (note)** Proportion/e2e. Run the long party flow at 320 px only, plus one short desktop pass (sign in row, Sala confirmation layout); do not duplicate the whole flow. Undo: unit-test the 8 s window with fake timers, e2e clicks Annulla immediately (no waiting). New specs use a small seed, never the "500 invitati" fixture; start e2e with E2E_PORT=3301 (E2E_EMAIL_OFF_PORT=3312 for degraded) and do not run alongside the 500-invitati test; a failure there under load is re-run alone, not treated as a regression.
- **QA-9 (note)** axe. Plan says T15 and T16 own `a11y.spec.ts` but the Test plan says "una sola esecuzione nella QA finale". Proposal: write the new cases per part, run the 12 themes once at F4 only on the new/changed surfaces (Invitati sheet/segment/switch/filters, Sala line, Presenze, public card, location sheet and the two fieldsets, breakdown) since contrast is what themes change; no other screens.
- **QA-10 (note)** AC16 old-client history: add a unit test with a frozen copy of the old label parser asserting `party_prices` in an event does not throw and renders without detail (the plan relies on reading `model.ts:366-374`). Parity (BR10): include a person who says No, a deleted party person, and an infant at the party so `location_estimate_counts` main+party equals Invitati and Presenze; step tests run only that step's suites, the full plan (pgTAP, unit, integration, e2e) once on the integrated result.

## F2 round 1 — product-owner objections
Coverage: every AC1-AC18 and BR1-BR10 has a task and a test; nothing out of scope (ADR-0006, two migrations, no new services). 0 blocking, 3 should, 1 could.
- **PO-1 (should) People at a deleted table.** Evidence: a soft-deleted table keeps `table_id` on its people (20261208100000:97 "also at a deleted table"); UI shows them "Senza tavolo". Plan step 3 sends `table_id: null` only "se la persona era seduta", so marking such a person from the form would hit `guests_party_only_check` (AC1/AC6 broken), and AC6's "lasciano il tavolo" confirmation must not list them. Proposal: marking party-only always clears `table_id` (form and bulk), confirmation lists only people at a live table; restoring that table later does not bring them back (BR4/BR5); Undo of the mark puts back the old `table_id` even if the table is deleted. pgTAP + unit case. Also: `guests_restore_seats` (Annulla of "Cambia posto") on a person marked meanwhile must give the readable "1 posto era già occupato"-style outcome, not a generic error (links QA-3).
- **PO-2 (should) Confronta 2, option card and location conflict dialog have no owner.** Evidence: Confronta 2 rows are built in `src/features/decisions/model.ts:865-873`; `OptionView`, `schemas.ts`, `OptionFormSheet.tsx`, `OptionCard.tsx`, `CompareOptions.tsx` (all reading `pricePerPerson`) are in no task; T12 owns only `decisions/data.ts`, `field-labels.ts`, `model.test.ts`. AC15 (row "Prezzo party · Adulti € 40 · Bambini come gli adulti · Neonati gratis") and AC16 (party price readable in the conflict dialog, not only the label) are therefore not planned. Proposal: add those files to T12/T13 with unit cases for the Confronta 2 row and the conflict text.
- **PO-3 (should) Seating entry points beyond Sala.** Evidence: AC6 ("Assegna a tavolo" excluded, mixed outcome said) and AC1. Plan returns `skipped_party` from `assign_table` but no task gives it text in the Invitati bulk outcome (`SelectionBar`/`use-guest-actions`), and the person sheet's "Tavolo" field and "Cambia posto" are not said to be hidden/disabled for a party-only person (only "la UI non le offre" in Stato attuale). Proposal: T4 shows "N solo al party saltati" in the "Assegna a tavolo" outcome (like "2 sposi saltati"); GuestSheet hides "Tavolo"/"Cambia posto" while "Solo al party" is chosen, with the AC1 help text as reason; unit cases.
- **PO-4 (could) Explicit test cases for small AC texts.** AC1 "Salva e aggiungi un altro" keeps "Viene a"; AC4 empty filter "Nessuno viene solo al party." + "Togli il filtro"; AC12 field-level warning (party > 0, adults empty) and "Conta solo chi viene a tutto." help on "A persona"; BR9 fake names in new seed/specs. Proposal: one line each in the unit/component rows.

## F2 round 1 — architect responses
20 accepted (PO-1 in part), 0 rejected entirely; plan.md updated (Change log 2026-12-10), now 18 tasks.
- DES-18 / PO-2 accepted: `decisions/` model, types, schemas → T12; OptionFormSheet, OptionCard, CompareOptions, DecisionDetail, components.test → T13. Confronta 2 row, conflict text and AC14 messages replace `CompareOptions.tsx:27`.
- DES-19 / PO-3 accepted (T4): "Tavolo" and "Cambia posto" are hidden while "Solo al party" is chosen. A table picked in the same edit is cleared silently. "N solo al party saltati" appears in the "Assegna a tavolo" outcome.
- DES-20 accepted: the conflict rows for guest and location become component cases (T4, T13).
- DES-21 accepted: added as a visual check line in T15.
- DES-22 / DES-23 accepted: test cases added.
- QA-1 accepted: new T18 (qa-engineer) freezes the golden fixture from `main` before T11. T11 depends on T18 and must not edit the fixture.
- QA-2 accepted: the two probes are independent. Tests cover "only m3" and "neither", one degraded case each. The old-client contract runs with both migrations applied. Added to Risks and Critical points.
- QA-3 accepted: added cases for the insert path, delete/restore, assign_group/delete/restore on party people, witnesses in `p_move`, and undo on a deleted person.
- QA-4 accepted: exact keys on both `rsvp_page` and `rsvp_submit`; mixed, all-party and other-group links. `anon` cannot read the column directly (`rsvp_rls.test.sql` → T1). The all-party component test asserts the page has no lunch/ceremony text.
- QA-5 accepted: CSV cases (a)-(e) added. Existing position tests get updated, not loosened.
- QA-6 accepted: arithmetic is already bigint end to end (`estimate.ts:38-51`). Added a test with every line at its maximum at once.
- QA-7, QA-8, QA-9, QA-10 accepted: "Nuovo gruppo misto" e2e step; long flow at 320 px plus a short desktop pass; 8 s undo window tested with fake timers; ports and seed notes; axe themes only on new or changed surfaces in F4; frozen old history parser; parity cases with No, deleted and infant.
- PO-1 accepted in part.
  - Accepted: marking always clears `table_id`, including a pointer to a deleted table. The confirmation lists only people at live tables. Restoring a table later does not seat them again. The Annulla of "Cambia posto" maps `party_only_table` to a readable message.
  - Rejected: "Undo puts back a deleted `table_id`". A deleted table already reads as "Senza tavolo". Pointing back to it would let `guests_a_seat` hand out a seat at a deleted table. Undo restores the table only if it is live, the same as `assign_table` undo (20261208200000:603-605).
- PO-4 accepted: the small AC texts are now component cases.
- No new critical point and no question for the developer.

## Architecture stop (Gate B) — 2026-12-10
- F2 round 1 closed: QA 0/6/4, DES 0/4/2, PO 0/3/1; the architect accepted everything except part of PO-1 (Annulla never points back to a deleted table; technical, architect decides, same as the existing assign_table undo). plan.md 18 tasks in 5 steps.
- Presented the solution and the critical points. Waiting for the developer.
- **Gate B approved 2026-12-10** ("Sì, approvo"). Covers the routine git work (commits on the branch, push of the branch — public repo, PR, CI/review fixes). No pauses between steps requested.

## F3 build
- **Deviation (coordinator, 2026-12-10):** T11 changed `estimate()` to 4 arguments and `People` → `Headcount`. To keep the branch green between steps, the T11 developer also adapted the 5 callers mechanically (empty party prices, party 0; commit 4937e44). Behaviour unchanged; the real party UI and reads stay in T12/T13. T11 started early (after T18) and is reviewed with S4.
- **S1 done — 2026-12-10.** T1 (8fbc591, f8a3805, 8162619), T2 (3e8cb0c), T3 (482d500, 1bed2e5, 47c6a2c); T18 (c93e29f) and T11 (a70f4b2, 4937e44) built early, reviewed with S4. code-1: 1 blocking + 2 should + 4 notes, all closed. security-1: 2 should + 2 notes, all closed. Coordinator decision: "Cambia posto" Annulla stays atomic, with a readable message. verify pass (unit 2476, pgTAP 36 files / 3417). REV-5: check in S2 that the domain helpers get callers.
- **S2 built — 2026-12-10.** T4 (cec25ee, 3ccd274, c1da6c6), T5 (4adcfba, 9d6cc92), T6 (5737540, e3da861). code-2: 3 should + 6 notes, all closed. Coordinator decisions: REV-8 — the form Annulla appears only on "Segnato solo al party." / "Ora viene a tutto.", plain saves stay "Modifiche salvate." without Annulla; T5 kept the existing empty-candidates wording. Unused S1 helpers removed or wired (S1 REV-5 closed).
- **S3 code built — 2026-12-10.** T7 (350cdbc, 74e4f92), T8 (0821e09, 5ed7d75, 6b6bab5, 7a59219), T9 (fe1b5e5, 20f89d2). code-3 (with a security focus): 1 blocking (old CSV header in export tests) + 1 should + 2 notes, all closed. No security finding. T15 (QA part 1) in progress.
- **T15 QA part 1 — 2026-12-10** (d35322e). Results: acceptance 34/34; e2e party spec 9 passed (320 px + desktop); degraded 2/2 (m2 and r03); axe 1/1 with 0 findings. No app bug found. Coordinator decisions on the QA notes: QA-1 row errors keep the existing convention of no trailing period, as the other import errors do. QA-3: the "non hanno tavolo" line shows with the "Senza tavolo" filter, as the plan requires.
- **S2 + S3 done — 2026-12-10.** verify pass (unit 2530). Part 1 (AC1-AC10) is complete. S4 started (T10).
- **S4 done — 2026-12-10.** T18 (c93e29f), T11 (a70f4b2, 4937e44, c839211) and T10 (7d39447, fda016e). Reviews:
  - code-4 approved with 5 notes. security-2 approved with 2 nits.
  - Golden data unchanged since c93e29f. pgTAP 36 files / 3470 tests.
  - Coordinator decision on REV-2: the party infant row keeps "× gratis = € 0", consistent with today's frozen infant row. design.md item 13 is aligned at the design check.
  - REV-1 (swapped prices) and REV-4 (`incompleteText` callers, party counts in reads) are checked in S5.
- **S5 done — 2026-12-10.** T12 (cc6af4a, bbd73df, e3992b7), T13 (c66eb98), T14 (4668017), T16 (6ce8b19), T17 (a4be416).
  - Review code-5: 1 should and 4 notes; the should is closed.
  - Coordinator decision: the double-counting alert is singular for 1.
  - T16: acceptance 51/51; location-costs e2e 58/58 on mobile and desktop, no flakes; degraded passes; axe finds 0.
  - QA-A (pre-existing, not party-specific): "Per quante persone?" closes if "Cambia" is clicked before the live total settles. It is a follow-up, out of scope.
  - QA-B: same as the S4 REV-2 decision.
  - Format check is not a CI gate. Prettier warnings on 2 files are left as they are.
- **F3 integration, 2026-12-10.** `adf verify` passes on ec10008: lint, typecheck, unit 2581, build.
  - QA-1 PASS:
    - pgTAP 3470.
    - integration and acceptance 1300.
    - e2e 580/584. The 4 failures were stale tests on the new `invito` CSV column (rsvp.tools.spec), fixed in a734ea2 with no assertion weakened.
    - 500-guests run alone: PASS.
    - Flakes: 0.
  - design-1 approved:
    - DES-V1: public page checked after restarting the dev server with the fake RSVP secret.
    - DES-V2: withdrawn (the hint is linked when shown; test d3daab3).
    - DES-V4: closed by BR4.
    - V3, V5, V6: notes with no action.
  - design.md is aligned with the approved decisions.
- **F4, 2026-12-10.** Docs: T17 (a4be416) updated six functional pages; the Guida reads them, and the AC17 line is in scelte.md. ADR-0006 is accepted. Both migrations carry header comments.
  - Follow-ups, out of scope:
    - QA-A: the "Per quante persone?" dialog closes if "Cambia" is clicked before the live total settles (pre-existing).
    - DES-V3: at 320 px toasts cover the content (pre-existing).
    - Hydration warning on `<details open>` on the public page.
