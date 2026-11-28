# FEAT-2026-005 — RSVP: strumenti della coppia: implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (approvato 2026-11-28, D1-D14) | design.md (finale; qui solo rimandi alle sezioni) | L | draft |

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| Nuovi servizi e infrastruttura | Nessuno | — | — |
| Nuove dipendenze | Nessuna (npm, servizi, configurazione) | — | — |
| Modello dati e migrazioni | **PR1: nessuna.** **PR2: una additiva** `20261204100000_rsvp_couple.sql`: tabella `rsvp_settings`, 5 RPC nuove, `create or replace` (firme invariate) di `rsvp_responses_stamp`, `rsvp_status`, `rsvp_page`, `rsvp_submit` | Niente tolto né cancellato; il codice in produzione gira sullo schema nuovo | Codice: Instant Rollback. Schema: solo in avanti |
| Sicurezza e dati personali | 5 RPC `SECURITY DEFINER` con `guests/write` del proprio matrimonio, nessun grant di scrittura. **Eccezione a REV-7 (D7):** solo il ripristino riscrive origine e data (flag di transazione): un partner può falsificare "dall'invitato" nel proprio matrimonio (ADR-0004). Pubbliche: chiave `deadline`, invio "chiuso" | Round di sicurezza su S1, S4, S5; matrice QA (T20) | Sì |
| Dati sanitari | Solo verso la coppia: CSV (avviso), riepilogo chiuso, stato dell'Annulla in memoria, JSON (c'è già). Mai in audit, log, "Novità", analytics | Il CSV si può perdere: menu e documentazione lo dicono | Sì |
| Impatto sul resto | Pagina pubblica: "Rispondi entro", sola lettura, invio tardivo rifiutato, WhatsApp. Invitati: scheda, filtri, "Assegna…" (e2e di R-03). Import ignora 2 colonne. ADR-0003: gettone `updated_at` | Pagina pubblica già in produzione: chiavi in pgTAP, e2e senza JS | Sì |
| Operazioni irreversibili | Nessuna. "Elimina definitivamente" resta com'è | — | — |

## Current state
- **Risposte.** Solo SELECT per `authenticated` (`20261203100000_rsvp.sql:11-12,171-178`). Il trigger firma origine (`auth.uid()`) e `answered_at = now()` e salta la riscrittura identica (`:115-136`): oggi "dall'invitato, 12 marzo" non si ripristina. Audit senza `status/diet/diet_note` (`:147-148`). "In attesa" = nessuna riga.
- **Concorrenza.** `updated_at` cambia a ogni scrittura reale (`core.sql:60-71`); `version` riparte da 1 alla ricreazione (ABA). `useConflict` vuole una `version` numerica (`src/features/budget/use-conflict.tsx:53-60`).
- **Lettura.** `rsvp_status(p_now)` → `{expires_on, links, resend_guest_ids}` (`rsvp.sql:259-296`); `loadRsvp` senza `source`/`updated_at` (`src/features/rsvp/data.ts:75-81`); senza schema la lista si apre senza stati (`invitati/page.tsx:84-106`).
- **Pagina pubblica.** Chiavi chiuse di `rsvp_page`, sequenza risolvi → valida → limitatore → scrivi di `rsvp_submit` (`20261203200000_rsvp_public.sql:222-258,269-348`); `pickPage` e `SubmitResult` (`public-rpc.ts:52-57,100-115`).
- **Invitati.** Presenza in sola lettura con "dall'invitato" fisso (`GuestSheet.tsx:63-98`); `GuestFilters`/`filterGuests` (`src/domain/guests/filters.ts:6-65`); menu e `Summary` (`GuestsScreen.tsx:276-309,468-484`); `find`/`includes` n×m (`rsvp/view.ts:127,156-158`). Selezione ≤ 5000 (`schemas.ts:27`), lotti da 1000 con rollback e `partial` (`guests/data.ts:603-685`), toast da 10 s (`timeline/copy.ts:28`).
- **CSV.** 8 colonne (`csv-export.ts:10-19`); intestazione valida solo con colonne note (`csv-import.ts:305-317`); celle oltre l'ottava ignorate (`:435-439`); Opzioni usa la stessa funzione (`domain/export/build.ts:144-159`).
- **Data e rilascio.** `decisions.chosen_at` alla scelta, null alla riapertura (`decisions_timeline.sql:44,899,960`). `migrate.yml` in parallelo al deploy, solo da `main` (`migrate.yml:17-19,41`). Server Action ≤ 1 MB (`next/dist/docs/.../serverActions.md:61`).

## Solution
Forme già in uso: dominio puro + test, RPC `SECURITY DEFINER` (P0001/42501), server action con zod, componenti shadcn montati da `GuestsScreen`. Fiducia e flag di ripristino: **ADR-0004**.

### PR1 — solo client (AC1-AC3, AC8, AC12, AC13)
- **Dati derivati, puri** (`src/features/rsvp/summary.ts`): `buildRsvpIndex(snapshot, model)` (Map per persona: presenza, preferenze, stato del link del destinatario; ARC-14); `presenceCounts(live, index)` → `{yes, no, pending, yesAdults, yesChildren, yesInfants, seats}` (neonati fuori dai posti, BR4; intera lista, D3); `dietSummary(live, index)` → `{yesCount, withPrefs, byDiet[{value, names}], notes[{name, text}]}`. In `view.ts` Map e Set al posto di `find`/`includes`.
- **Filtri** (`src/domain/guests/filters.ts`): `GuestFilters` + `presence: "yes"|"no"|"pending"|null`, `withDiet: boolean`, `link: "none"|"to_share"|"shared"|"resend"|"expired"|null`; contesto + `rsvp?: {presence(id), hasDiet(id), link(id)}` (il dominio non importa le feature); senza `rsvp` i tre filtri non agiscono e sono nascosti; `activeFilterCount` li conta.
- **Componenti** (design §1.1-1.3): `PresenceCard.tsx`, `DietSummary.tsx`, sezione "Risposte" di `FiltersSheet` + chip.
- **CSV (AC12, design §1.5)**:
  - `guestsToCsv(guests, groups, partners, rsvp?)` con `rsvp = Map<guestId, {status, diet, dietNote}>`. Le colonne `presenza` e `preferenze alimentari` (etichette di `DIET_OPTIONS`, poi la nota, attraverso `toCsv`) ci sono **solo con `rsvp`**: senza dati RSVP il file resta di 8 colonne invece di dire "in attesa" per tutti (P10);
  - `exportMenuAction(…, rsvp?)`: con `rsvp` la descrizione di AC12; senza, quella di oggi + "Presenze non disponibili ora: il file avrà solo l'anagrafica." (PO-2, DES-97). In Opzioni (file preparato dal server, mai nei log) il suggerimento di "Invitati (CSV)" aggiunge la frase di AC12 e `build.ts` passa `input.rsvpResponses`: lì l'export fallisce per intero se RSVP non si legge;
  - importazione: `headerMap` accetta le due intestazioni come ignorate, `ImportPreview.ignoredColumns` + nota nell'anteprima; senza intestazione le colonne 9-10 sono già ignorate.
- **Coda (AC13, design §2)**:
  - `ShareActions.tsx` estratto da `LinkSheet` (Copia, Condividi, WhatsApp, segno solo dopo un'azione riuscita, QA-12), senza cambiare comportamento;
  - `queue.ts` (reducer puro): `missingOf` = destinatari senza link funzionante ("Da rimandare" compresi, D11). Alla fine del passo 1 si **fissano** la lista ordinata "Da condividere" (ordine di `buildSections`) e M. `mark`, `undo` (torna al destinatario annullato), `skip` e `restartSkipped` agiscono su quella lista, che non si ricalcola dall'istantanea aggiornata (DES-86). A ogni passo si guarda solo lo stato del corrente: se non è più "Da condividere" o il link non funziona, si salta con un messaggio (BR10);
  - `QueueSheet.tsx`: URL del corrente e del successivo **precaricati** (ARC-9); striscia "Appena segnato" senza timer (D12), che resta dopo `router.refresh()` ma non dopo un ricaricamento; focus e annunci come in design §2 e §9.
- **`GuestsScreen`** monta tutto, passa l'indice ai filtri e `rsvp` all'export.

### PR2 — migrazione, scritture, scadenza (AC4-AC7, AC9-AC11, AC14, AC15)
**Migrazione `20261204100000_rsvp_couple.sql`** (additiva):
- **`rsvp_settings`** (`wedding_id` PK/FK, `responses_until date`, `date_notice_dismissed_for timestamptz`, `version`, `created_*/updated_*`): trigger `set_audit_cols`, `bump_version`, `guard_row`, `audit_row()` completo (la scadenza non è un dato personale, AC15); RLS select `guests/read`, solo grant select; la riga nasce al primo salvataggio.
- **`private.rsvp_deadline_closed(wedding, now)`**: il giorno Europe/Rome di `now` è dopo `responses_until`. Unica regola, usata da `rsvp_status`, `rsvp_page`, `rsvp_submit`.
- **`rsvp_responses_stamp`** (`create or replace`): con `current_setting('r2y.rsvp_restore', true) = 'on'` tiene `source` e `answered_at` così come scritti (INSERT e UPDATE; "identico" li include); altrimenti come oggi. Il flag lo accende **solo** `rsvp_restore_responses`, che lo spegne prima di uscire; `rsvp_set_response`, `rsvp_mark_presence` e `rsvp_submit` lo forzano a `off` all'inizio (P2).
- **RPC della coppia** (`authenticated`, DEFINER, `guests/write` + matrimonio del chiamante, persona viva). `Resp` = `{status, diet, diet_note, source, answered_at, updated_at}`.

| RPC | Contratto |
|---|---|
| `rsvp_set_response(p_guest_id uuid, p_status text, p_diet text[], p_diet_note text, p_expected timestamptz) → jsonb` | `p_status` null = In attesa (cancella la riga). `p_expected` = `updated_at` letto, oppure null se non c'era riga. Blocca la riga con `for update`; se la riga attuale è diversa da `p_expected` → `{ok:false, conflict:true, current: Resp\|null}`. Nessuna riga e `p_expected` null → insert `on conflict do nothing`; 0 righe = conflitto (insert concorrente). Altrimenti scrive → `{ok:true, changed, previous: Resp\|null, response: Resp\|null}`. Errori: `guest_not_found`, `guest_deleted`, `invalid_response` (preferenze con No/null, voce non ammessa, nota > 200). Nessun controllo di scadenza (AC4) |
| `rsvp_mark_presence(p_ids uuid[], p_status text) → jsonb` | ≤ 1000 id (`too_many_items`). Blocca le righe in ordine di id. Chi ha già `p_status` resta com'è (BR8). Sì da No o da nessuna riga → Sì senza preferenze; No le azzera; null cancella. Id di altri matrimoni o di persone eliminate → `skipped`. → `{changed:[{id, previous: Resp\|null, token: updated_at\|null}], unchanged, skipped}`. Ultimo salvataggio vince (AC7) |
| `rsvp_restore_responses(p_items jsonb) → jsonb` | ≤ 1000 `[{id, token, previous: {status, diet, diet_note, source, answered_at}\|null}]`. Per ogni persona viva del matrimonio: se l'`updated_at` attuale (o null) ≠ `token` → `left` (BR7); id di altri matrimoni, inesistenti o eliminati → `left` anche loro, senza distinguerli. Altrimenti, col flag acceso, ricrea o aggiorna `previous` (oppure cancella se è null). Valida `source ∈ {guest,couple}` e `answered_at ≤ now()` del DB: `answered_at` lo timbra sempre `now()`, mai `p_now` (P11); errori di CHECK → `invalid_items`. → `{restored, left}` |
| `rsvp_set_deadline(p_until date, p_expected_version int, p_now timestamptz default null) → jsonb` | null = toglie. Data < oggi (Europe/Rome di `p_now`) → `deadline_past`; versione diversa → `deadline_changed`. → `{version, responses_until}` |
| `rsvp_dismiss_date_notice(p_chosen_at timestamptz) → jsonb` | Salva `date_notice_dismissed_for` solo se è uguale all'attuale `chosen_at` della data; altrimenti `date_changed` |

- **`rsvp_status(p_now)`** (il parametro c'è già) aggiunge `responses_until`, `deadline_closed` (calcolato con `p_now`), `deadline_version` (gettone della scadenza, mosso solo da `rsvp_set_deadline`, REV-50/SEC-10), `wedding_date`, `date_chosen_at`, `date_notice_dismissed_for`. Le chiavi sono nuove, quindi il codice vecchio le ignora.
- **Orologio (P11).** I test di AC14/BR9 fissano `answered_at` e `chosen_at`: in pgTAP via service role o col flag, in e2e con gli helper `setAnsweredAt`/`setDateChosenAt` di `seed.ts` (come `moveDate`). Le fixture usano date fisse del 2027 con `p_now`, oppure offset dal `now` del test; mai `now()` reale contro date fisse (REV-41).
- **`rsvp_page`** aggiunge solo `deadline: {on, closed} | null` (AC10).
- **`rsvp_submit`**: subito dopo la risoluzione del link, prima di validazione, limitatore e scritture, se le risposte sono chiuse restituisce `{ok:false, closed:true, deadline:{on, closed:true}, people}` (P4). Il resto è invariato.
- **Grant**: `revoke all` poi `grant execute` delle 5 RPC ad `authenticated`; allowlist aggiornate.

**Server (Next.js)**
- `data.ts` (nessun log, solo testi fissi): `loadRsvp` legge anche `source, updated_at` e le chiavi nuove. `updated_at` è una **stringa opaca** dal DB al client e ritorno, mai `Date`, che perderebbe i microsecondi (QA-30). `writesReady` = c'è la chiave `responses_until`; senza, le scritture sono nascoste (P6). `setResponse`, `markPresence` (lotti da 1000 lato server con rollback via restore, come `bulkGuests`), `restoreResponses` (≤ 1000), `setDeadline`, `dismissDateNotice`.
- `actions.ts`: zod (`id` uuid, `status ∈ {yes,no,null}`, `diet` ⊆ 4 valori, nota ≤ 200, `ids` ≤ 5000). `markPresenceAction` chiama `revalidatePath` una volta sola, non usa cache né tag, e `previous` arriva solo a chi ha `guests/write` (QA-32). `restoreResponsesAction` accetta ≤ 1000 voci e non chiama `revalidatePath`: il client divide in blocchi e alla fine chiama `router.refresh()` (1 MB, P7); se un corpo misurato (note di 200 emoji) supera 800 KB, blocchi da 500 (QA-29). Al primo blocco fallito ci si ferma: "Annulla non completato: {R} ripristinate, {N} no. Ricarica la pagina e controlla." (PO-1).
- `view.ts`: `RsvpResponse` aggiunge `source` e `updatedAt`; `whatsappText` riceve `deadline` e aggiunge "Rispondi entro il {data}." finché non è passata (ARC-15); nuove funzioni pure `effectiveDeadline` (la prima tra scadenza e link), `deadlineWarnings` e `dateNoticeCount` (persone vive con `answered_at < date_chosen_at`, nascosto se `dismissed_for = date_chosen_at`; BR9).
- Export JSON: `rsvpSettings: {responsesUntil}` (AC15).
- Pagina pubblica (design §7):
  - `RsvpPageData.deadline`; `SubmitResult` e `RsvpFormState` aggiungono `closed` (con `people`, `deadlineOn`);
  - `deadline.closed` → `RsvpClosed` (`RsvpSummary` in sola lettura); dopo un invio rifiutato, banner `role="alert"` `tabIndex=-1` come **primo elemento**, prima dell'`<h1>`, con il focus se c'è JS (DES-67, DES-91); tutto renderizzato dal server;
  - una sola funzione per la data della scadenza ("12 giugno"), usata da banner, riga e WhatsApp (DES-92).

**UI della coppia** (design §3-§6; testi e stati sono lì)
- Foglio persona: `ResponseFields.tsx` (solo in modifica, con `guests/write` e `writesReady`). Un solo "Salva" **in sequenza** (DES-65, DES-85): prima l'anagrafica, poi la risposta **solo se cambiata**, mai due dialoghi insieme. Se il conflitto dell'anagrafica viene annullato non si scrive nulla; se si risolve, segue la risposta col suo controllo. Dopo un fallimento parziale il nuovo tentativo riscrive solo la risposta. `ResponseConflict.tsx` usa direttamente `ConflictDialog` ("L'invitato"/"Il tuo partner" secondo `current.source`; "Salva comunque" passa `current.updated_at` o null). Annulla nel toast **solo** se sono state cancellate preferenze (AC6, confermato dal coordinatore).
- `SelectionBar` [Segna presenza] [Assegna…] [Elimina] [Fine] (DES-72); `MarkPresenceDialog.tsx` con l'anteprima di `markPresencePreview` ("in base a quello che vedi") e l'esito vero nel toast (`changed`, `unchanged`, DES-95); `use-presence-actions` espone `{done, total}`: progresso, dialogo non chiudibile, "Ripristino…" (DES-90, PO-1).
- `DeadlineSheet.tsx` (testi fissi per `deadline_past`/`deadline_changed`, frase BR6, DES-94); `DateNotice.tsx` (DES-93); scadenza nel foglio del link e avviso D9 nella coda.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Policy RLS di scrittura con `guests/write` | Niente RPC | Conflitto, "In attesa", ripristino e lotti nel client; contro ADR-0002 | ARC-1 |
| Annulla senza ripristino dell'origine (B) | Nessuna eccezione a REV-7 | AC14 conterebbe male | D7 |
| Scadenza su `weddings` / gettone `version` | Niente tabella / uniforme | `wedding/write`; ABA | ARC-4, ARC-3 |
| Una chiamata fino a 5000 | Atomico | Limite di 1000 per RPC; Annulla > 1 MB | P7 |
| "Chiuso" calcolato in TS | Nessuna modifica pubblica | Due regole divergenti | ARC-5 |
| Migrazione in una PR a sé, o su staging prima del merge | Ordine garantito | Terza PR (contro D8); `migrate.yml` gira solo da `main` | P6, P12 |

## Impacts
- **Dati e migrazioni.** PR1 nessuna; PR2 una additiva. Il codice di PR1 gira sullo schema nuovo (chiavi nuove ignorate, invio "chiuso" = vista neutra). Indietro solo con una migrazione nuova; non prevista.
- **Contratti.** RPC e chiavi additive sopra; `GuestFilters` (+3, `NO_FILTERS`); `guestsToCsv`/`exportMenuAction` con `rsvp` facoltativo; `ImportPreview.ignoredColumns`; `RsvpSnapshot`, `RsvpResponse`, `SubmitResult`, `RsvpFormState`; JSON + `rsvpSettings`.
- **Prestazioni.** Indice per persona costruito una volta (O(n)); "Segna presenza" su 5000 = 5 RPC + un ridisegno; la coda precarica 2 URL; pagina pubblica + una sottoquery su `rsvp_settings` (PK).
- **Sicurezza.** Critical points e ADR-0004; round su S1, S4 e S5. **Dipendenze e configurazione:** nessuna.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Flag di ripristino acceso o usato da un'altra scrittura (origine falsa) | L | H | Locale alla transazione, spento a fine funzione, forzato a `off` altrove; matrice QA (T20); round di sicurezza |
| Regressione della pagina pubblica in produzione | M | H | Chiavi esatte in pgTAP (sovrainsieme delle vecchie); `pickPage` rifiuta `deadline` malformato; e2e senza JS; acceptance HTTP |
| PR2 non provabile su un ambiente remoto prima del merge | H | M | Stack Supabase locale con la migrazione + `e2e-full` sulla PR; compatibilità provata nei due sensi (P12) |
| Finestra codice nuovo / schema vecchio al merge | H (minuti) | L | `writesReady`, `deadline` null; approvazione immediata di `migrate` |
| Errore di un giorno sulla scadenza (cambio d'ora) | M | M | Una funzione SQL; istanti UTC esatti in pgTAP; `test:tz` per le date nel client |
| Lotto fallito in "Segna presenza" o nell'Annulla | L | M | Rollback e `partial` come in R-03; Annulla che si ferma e lo dice (PO-1) |
| Falsi conflitti per `updated_at` troncato a millisecondi | M | H | Stringa opaca; integrazione su DB vero (QA-30) |
| Dati sanitari nei log o nella rete | L | H | Nessun `console`; nota "canary" cercata nell'output del server e nelle richieste (QA-32) |
| e2e di R-03 rotti da "Assegna…"; condivisione iOS | H / M | L / M | T17 li aggiorna; URL precaricati, WebKit, iPhone al Gate C |

## Steps
| Step | PR | Tasks | What the developer can see or check at the end | Security round |
|---|---|---|---|---|
| S1 Logica e CSV | PR1 | T1, T2 | Unit verdi: conteggi, riepilogo, filtri con 5000 persone; CSV con le 2 colonne e l'avviso; reimportare non cambia nulla | **sì** (dati sanitari nel CSV) |
| S2 Schermo Invitati | PR1 | T3, T4, T5 | In locale: scheda Presenze come filtro, sezione Risposte, riepilogo alimentare, coda "Invia i link" fino a "Hai mandato tutti i link" | no |
| S3 Prove, documenti, rilascio PR1 | PR1 | T6, T7, T8 | e2e + axe verdi, `e2e-full` verde sulla PR; documentazione; **PR1 unita = produzione**, controlli superati | no |
| S4 Migrazione | PR2 | T9, T10, T20 | `npm run db:reset && npm run db:test` verdi, compresa la matrice di sicurezza del QA | **sì** |
| S5 Server e pagina pubblica | PR2 | T11, T12 | Integrazione verde; pagina di prova chiusa senza JS; invio tardivo rifiutato con l'avviso | **sì** |
| S6 UI della coppia | PR2 | T13, T14, T16, T15 | Risposta a mano, conflitto, Annulla, "Segna presenza", scadenza, avviso data, coda a risposte chiuse | no (code + design) |
| S7 Prove, documenti, rilascio PR2 | PR2 | T17, T18, T19 | e2e (anche `time`, `degraded`, WebKit) + axe verdi, `e2e-full` verde sulla PR; ADR-0004 accettato; **PR2 unita = produzione**, controlli superati | no |

## Tasks
| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Logica pura: indice RSVP, conteggi, riepilogo alimentare (`summary.ts`); Map/Set in `view.ts`; filtri RSVP nel dominio con lookup e conteggio dei filtri attivi; test con 5000 persone | developer | `src/features/rsvp/summary.ts`, `summary.test.ts`, `src/features/rsvp/view.ts`, `view.test.ts`, `src/domain/guests/filters.ts`, `src/domain/guests/index.ts`, `src/domain/guests/guests.test.ts` | — | AC1, AC3, AC8 |
| T2 | CSV: 2 colonne facoltative, etichette, neutralizzazione della nota; import che ignora le 2 intestazioni (con e senza intestazione, 10 colonne) e anteprima; descrizione con e senza `rsvp` (PO-2); CSV e suggerimento di Opzioni | developer | `src/domain/guests/csv-export.ts`, `csv-export.test.ts`, `csv-import.ts`, `csv-import.test.ts`, `src/features/guests/ImportPreview.tsx`, `ExportButton.tsx`, `src/features/export/ExportPanel.tsx`, `ExportPanel.test.tsx`, `src/domain/export/build.ts`, `export.test.ts` | — | AC12 |
| T3 | `PresenceCard`, `DietSummary`, sezione "Risposte" e chip di `FiltersSheet`; test dei componenti | developer | `src/features/rsvp/PresenceCard.tsx`, `src/features/rsvp/DietSummary.tsx`, `src/features/guests/FiltersSheet.tsx`, `src/features/rsvp/presence.test.tsx` | T1 | AC1-AC3, AC8 |
| T4 | Coda: `ShareActions` estratto da `LinkSheet` (comportamento invariato), `queue.ts` (reducer su lista fissata: mark → refresh → undo → skip → restart) + unit, `QueueSheet` (design §2: passo 1 e le sue uscite, precarico, focus a ogni transizione e all'apritore, due `role="status"`, messaggio per un solo destinatario, errori) | developer | `src/features/rsvp/ShareActions.tsx`, `LinkSheet.tsx`, `queue.ts`, `queue.test.ts`, `QueueSheet.tsx`, `src/features/rsvp/components.test.tsx` | — | AC13 |
| T5 | Integrazione PR1 in `GuestsScreen`: scheda sotto il riepilogo, riepilogo alimentare accanto a "Per lato", indice nei filtri e nei chip, "Invia i link" (Altro + scheda), export con `rsvp`; test | developer | `src/features/guests/GuestsScreen.tsx`, `src/features/guests/components.test.tsx` | T1-T4 | AC1-AC3, AC8, AC12, AC13 |
| T6 | e2e PR1 (320 px con `test.use({viewport})` e desktop): scheda e filtri, "12 di 42", riepilogo alimentare, CSV scaricato senza richieste di rete che portino la nota, reimport con `rsvp_responses` invariato sul DB, coda (appunti in Chromium, `navigator.share` assente dichiarato, WhatsApp `href`, Salta/Ricomincia, striscia che resta dopo un refresh ma non dopo un ricaricamento), sola lettura; axe; WebKit della coda; `themes.spec.ts` con risposte seminate (12 temi di notte) | qa-engineer | `e2e/rsvp.tools.spec.ts`, `e2e/a11y.spec.ts`, `e2e/cross-browser.spec.ts`, `e2e/themes.spec.ts`, `e2e/support/seed.ts` | T5 | AC1-AC3, AC8, AC12, AC13 |
| T7 | Documentazione PR1 (vedi piano) | technical-writer | `docs/functional/conferme-di-presenza.md`, `invitati.md`, `esportazione.md` | T5 | — |
| T8 | Checklist di rilascio PR1 | release-manager | `docs/technical/ambienti-e-rilascio.md` (sezione R-07 PR1) | T7 | — |
| T9 | Migrazione, parte della coppia: `rsvp_settings`, `rsvp_deadline_closed`, trigger con flag, 5 RPC, `rsvp_status`; pgTAP; allowlist; tipi del DB | developer | `supabase/migrations/20261204100000_rsvp_couple.sql`, `supabase/tests/rsvp_couple.test.sql` (nuovo), `rsvp_rls.test.sql`, `rsvp_model.test.sql`, `core_schema.test.sql`, `qa_catalog_matrix.test.sql`, `qa_cross_wedding.test.sql`, `src/lib/supabase/database.types.ts` | T8 (PR1 unita) | AC4-AC7, AC9, AC14, AC15 |
| T20 | Matrice di sicurezza indipendente, scritta in parallelo a T9 ed eseguita alla fine di S4 e S5 (QA-26): 5 RPC × 7 ruoli (`anon`, autenticato senza matrimonio, sola lettura, family, planner, altro matrimonio, `guests/write`); `has_function_privilege`, `search_path`; nessun oracolo di esistenza in `skipped`/`left`; flag (preimpostato, dopo un `restore` riuscito, fallito o negato); `source` falso accettato per D7 e documentato; catalogo senza grant di scrittura; audit; HTTP con chiave pubblicabile e con JWT senza `guests/write`, `rpc/set_config` irraggiungibile | qa-engineer | `supabase/tests/qa_rsvp_couple_security.test.sql` (nuovo), `tests/acceptance/rsvp.couple-api.test.ts` (nuovo) | T8 (contratti in questo piano) | AC15 |
| T10 | Migrazione, parte pubblica (stesso file, in coda a T9): `rsvp_page` + `deadline`, `rsvp_submit` chiuso; pgTAP | developer | `supabase/migrations/20261204100000_rsvp_couple.sql`, `supabase/tests/rsvp_public.test.sql`, `src/lib/supabase/database.types.ts` | T9 | AC10, AC11, AC15 |
| T11 | Server della coppia: `loadRsvp` (+ `writesReady`), funzioni dati e azioni, `view.ts` (tipi, `whatsappText` con scadenza, `effectiveDeadline`, `deadlineWarnings`, `dateNoticeCount`, `markPresencePreview`), export JSON con la scadenza; unit + integrazione | developer | `src/features/rsvp/data.ts`, `data.test.ts`, `actions.ts`, `view.ts`, `view.test.ts`, `src/features/export/data.ts`, `data.test.ts`, `src/domain/export/types.ts`, `build.ts`, `export.test.ts`, `src/app/(app)/invitati/page.tsx`, `tests/integration/rsvp.couple.test.ts` (nuovo) | T9 | AC4-AC7, AC9, AC10, AC14, AC15 |
| T12 | Pagina pubblica: `pickPage`, `SubmitResult`, `submitRsvp`, `RsvpFormState`, `RsvpClosed`, "Rispondi entro", vista dopo un invio rifiutato; test | developer | `src/features/rsvp/public-rpc.ts`, `public-rpc.test.ts`, `public-actions.ts`, `public-actions.test.ts`, `src/features/rsvp/public/*`, `src/app/(public)/rsvp/[token]/page.tsx` | T10 | AC10, AC11 |
| T13 | Foglio persona: `ResponseFields` (44 px; un test confronta ordine, etichette e `NOTE_MAX` con il modulo pubblico, P5), salvataggio in sequenza solo se cambiata (i due ordini di conflitto), salvataggio parziale e nuovo tentativo, `ResponseConflict`, avviso preferenze + Annulla con timer finti; test | developer | `src/features/guests/GuestSheet.tsx`, `src/features/rsvp/ResponseFields.tsx`, `src/features/rsvp/ResponseConflict.tsx`, `src/features/guests/guest-sheet-response.test.tsx` (nuovo) | T11 | AC4-AC6 |
| T14 | `SelectionBar` con "Segna presenza" e "Assegna…", `MarkPresenceDialog` (progresso, esito vero), `DeadlineSheet` (testi dei codici, frase BR6), `DateNotice` (stati di design §6), hook `use-presence-actions.ts` (lotti, `{done,total}`, Annulla che si ferma al primo blocco fallito, `router.refresh()`); test | developer | `src/features/guests/SelectionBar.tsx`, `src/features/rsvp/MarkPresenceDialog.tsx`, `DeadlineSheet.tsx`, `DateNotice.tsx`, `use-presence-actions.ts`, `src/features/rsvp/couple-tools.test.tsx` (nuovo) | T11 | AC7, AC9, AC14 |
| T15 | Integrazione PR2 in `GuestsScreen`: props del foglio (`source`, `updatedAt`, scrittura), "Segna presenza", "Scadenza delle risposte" in Altro e nella riga della scheda, `DateNotice`, scadenza a `LinkSheet` e alla coda; test | developer | `src/features/guests/GuestsScreen.tsx`, `src/features/rsvp/PresenceCard.tsx`, `src/features/guests/components.test.tsx` | T13, T14, T16 | AC4-AC7, AC9, AC14 |
| T16 | Scadenza nel foglio del link e nella coda: "Le risposte si chiudono il…", avviso D9 "Chi apre il link vede solo le risposte", messaggio WhatsApp con "Rispondi entro"; test | developer | `src/features/rsvp/LinkSheet.tsx`, `ShareActions.tsx`, `QueueSheet.tsx`, `src/features/rsvp/components.test.tsx` | T11 | AC9, AC10, AC13 |
| T17 | Prove QA PR2: acceptance HTTP (vista chiusa senza JS, banner prima dell'`<h1>`, invio tardivo); concorrenza con due client (`set_response` contro `rsvp_submit`, due `set_response` con lo stesso gettone, `mark` contro `restore`, QA-31); log, rete e "Novità" senza la nota "canary" (QA-32); e2e coppia (QA-35) ed e2e `time` (QA-33); caso `degraded` codice nuovo / schema vecchio (P12); e2e di R-03 per "Assegna…"; axe | qa-engineer | `tests/acceptance/rsvp.deadline.test.ts` (nuovo), `rsvp.concurrency.test.ts`, `tests/integration/rsvp.logs.test.ts`, `home.data.test.ts`, `e2e/rsvp.couple.spec.ts` (nuovo), `rsvp.time.spec.ts`, `rsvp.public.spec.ts`, `degraded.spec.ts`, `support/stub-supabase.ts`, `invitati.mobile.spec.ts`, `invitati.desktop.spec.ts`, `invitati.tavoli.mobile.spec.ts`, `themes.spec.ts`, `a11y.spec.ts`, `support/axe.ts`, `support/seed.ts` | T12, T15 | AC4-AC7, AC9-AC11, AC14, AC15 |
| T18 | Documentazione PR2, ADR-0004 → accepted, nota di follow-up in ADR-0003 e ADR-0002 | technical-writer | `docs/functional/*` (le 3 pagine di T7), `docs/technical/modello-dati.md`, `sicurezza.md`, `architettura.md`, `sviluppo-locale-e-test.md`, `docs/adr/0004-…`, `0003-…`, `0002-…` | T15 | — |
| T19 | Checklist di rilascio PR2 (ordine della migrazione, controlli, rollback) | release-manager | `docs/technical/ambienti-e-rilascio.md` (sezione R-07 PR2) | T18 | — |

**In parallelo (al massimo 3):** T1, T2 e T4 subito; T3 dopo T1; T5 dopo T1-T4; T6 e T7 in parallelo dopo T5. PR2: T9 e T20 insieme; T9 → T10 (stesso file della migrazione e dei tipi); T11 dopo T9 (in parallelo con T10 e T20); T12 dopo T10; poi T13, T14 e T16 in parallelo (file disgiunti); T15 dopo i tre; T17 e T18 in parallelo dopo T15. File che passano di mano tra le PR: `LinkSheet.tsx` e il test rsvp (T4 → T16); `GuestsScreen.tsx`, `PresenceCard.tsx` e il test guests (T5/T3 → T15).

## Test plan
| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
| Unit | `summary.ts`, `filters.ts`, `view.ts` | Sì + No + In attesa = vivi; eliminati fuori; neonati nei Sì, non nei posti; numeri uguali con filtri; preferenze in ogni voce; note di R-03 assenti; stati vuoti; `withDiet` solo Sì; filtro link = stato del destinatario; chip "Presenza: No" come via d'uscita con "No 0" (DES-98); **nessuna scansione** in `presenceOf`/`linkState` (spia; 5000 persone con guardia larga di 2 s, QA-29) | AC1, AC3, AC8, BR4, BR5, BR11 | developer |
| Unit | CSV | Colonne solo con `rsvp`; descrizione con e senza (PO-2); "sì"/"no"/vuoto; nota con virgola, virgolette, a capo, emoji, `=`/`+`/`-`/`@`; persona No con celle vuote; eliminati fuori; reimport con e senza intestazione (10 colonne), `ignoredColumns`; Opzioni uguale | AC12 | developer |
| Unit | `queue.ts`, `markPresencePreview`, `deadlineWarnings`, `effectiveDeadline`, `dateNoticeCount`, `whatsappText` | Reducer della coda su lista fissata (mark, refresh, undo, skip, restart; M invariato); "Da rimandare" in `missing`; numeri della conferma; avviso dopo la data / dopo i link (vale la prima); conteggio con `answered_at` = `chosen_at` escluso, `dismissed_for`; date stabili nel run `test:tz` (Auckland, Los Angeles, QA-33) | AC7, AC9, AC10, AC13, AC14 | developer |
| Component | Scheda, filtri, riepilogo, coda, foglio, conferma, scadenza, avviso | Nomi accessibili, `aria-pressed`, 0 come testo; coda: focus a ogni transizione e all'apritore, due `role="status"`; foglio: cognome senza `setResponse`, i due ordini di conflitto, parziale + nuovo tentativo solo della risposta, Annulla ≥ 10 s con timer finti; conferma: progresso, non chiudibile, esito vero; Annulla a blocchi con il secondo blocco fallito (PO-1); scadenza: "stasera", `deadline_past`, `deadline_changed`, frase BR6; avviso: singolare/plurale, sola lettura, focus, errore | AC1-AC9, AC13, AC14 | developer |
| pgTAP (contratto) | `rsvp_couple.test.sql` | `set_response`: `couple` e data; anche a risposte chiuse, a link scaduti e senza link (PO-4); null cancella; identico → `changed:false`; conflitti sequenziali (gettone diverso, riga cancellata, tolta e rimessa); `guest_deleted`, `invalid_response`. BR3: `set_response` poi `rsvp_submit` → `guest` e data nuova. `mark_presence`: BR8, Sì/No/null, 1000 ok, 1001 `too_many_items`, `skipped`. `restore`: origine e data ripristinate, `left`, `answered_at` futuro rifiutato. AC14 con `answered_at`/`chosen_at` fissi. `set_deadline` e `rsvp_deadline_closed` con `p_now` UTC: 2027-03-27 22:59:59Z aperta / 23:00Z chiusa; 2027-03-28 21:59:59Z / 22:00Z; 2027-10-31 22:59:59Z / 23:00Z; "oggi" accettato alle 23:30 e rifiutato alle 00:30 Rome; `deadline_changed`; audit | AC4-AC7, AC9, AC14 | developer |
| pgTAP (contratto) | `rsvp_public.test.sql`, `rsvp_rls`, allowlist | Chiavi esatte di `rsvp_page` e dei 4 esiti di `rsvp_submit`, **sovrainsieme identico** delle chiavi vecchie anche per `rsvp_status` (P12); invio chiuso: nessuna scrittura, limitatore intatto, `people`; riapertura; neutra dopo i link; RLS di `rsvp_settings` | AC10, AC11, AC15 | developer |
| pgTAP (QA) | `qa_rsvp_couple_security.test.sql` (T20) | Matrice di T20 | AC15 | qa-engineer |
| Integration (DB vero) | `rsvp.couple.test.ts`, `data.test.ts`, export | Senza `guests/write` → `forbidden`; gettone: `loadRsvp` → `setResponse` con quel valore = nessun conflitto, dopo una scrittura altrui = conflitto; `mark` → `restore` (QA-30); 2500 persone → lotti 1000/1000/500, secondo lotto fatto fallire → rollback e `partial`; Annulla di 5000 in 5 blocchi con `left` corretto; corpo di 1000 voci con note emoji misurato (QA-29); `writesReady=false` (mock); JSON con `rsvpSettings` | AC4, AC5, AC7, AC15 | developer |
| Concorrenza (QA) | `rsvp.concurrency.test.ts`, due client | Casi di T17; nessun deadlock | AC5, AC7 | qa-engineer |
| Integration / acceptance (QA) | Log, rete, "Novità"; pagina chiusa; API | Nota "canary" assente da stdout/stderr del server, audit, "Novità", richieste di rete, storage e URL; `previous` non in cache; GET senza JS: sola lettura senza `<form>`, banner prima dell'`<h1>` dopo un invio tardivo; HTTP di T20 | AC10, AC11, AC15 | qa-engineer |
| E2E | PR1 `rsvp.tools.spec.ts`; PR2 `rsvp.couple.spec.ts`, `rsvp.time.spec.ts`, `rsvp.public.spec.ts`, `degraded.spec.ts` | PR1: T6. PR2 (QA-35): risposta a mano + conflitto a due contesti; "Segna presenza" + Annulla; scadenza "oggi" vista da **due partner** (scheda e foglio del link); pagina chiusa senza JS + invio tardivo (cookie prima dell'invio, 23:30 e 00:30 Rome); coda a risposte chiuse (D9) e dopo i link; avviso data con l'altro partner, riscelta della stessa data, azzeramento (seme di `seed.ts`); sola lettura; `degraded`: schema vecchio → scritture nascoste, nessun errore | AC1-AC14 | qa-engineer |
| E2E | axe + WebKit + temi | Componenti nuovi in 2 temi; `themes.spec.ts` con dati RSVP (12 temi di notte); WebKit: coda e pagina chiusa | NFR | qa-engineer |
| Manuale (Gate C) | iPhone e Android | Coda con WhatsApp e ritorno, Condividi; pagina chiusa dal browser interno di WhatsApp | AC10, AC13 | developer |

**Ordine di esecuzione (QA-36):** a fine step solo i test dello step; sull'insieme integrato una volta tutto (pgTAP, unit, integrazione, acceptance, e2e con `E2E_PORT=3300`, `E2E_CLOCK=1`), poi solo i falliti. Su ogni PR, prima del merge: etichetta `e2e-full` e job verde (QA-28).

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional | `conferme-di-presenza.md`, `invitati.md`, `esportazione.md` (Guida automatica) | PR1: scheda, filtri, riepilogo alimentare, coda, colonne del CSV + **avviso dati sanitari** + import che le ignora; via le righe "Non c'è ancora". PR2: risposta a mano, Annulla, "Segna presenza", "Assegna…", scadenza (23:59, sola lettura, messaggi già mandati invariati), avviso data, JSON con la scadenza |
| Technical | `modello-dati.md`, `architettura.md`, `sicurezza.md`, `sviluppo-locale-e-test.md`, `ambienti-e-rilascio.md` | `rsvp_settings`, RPC, flag, chiavi nuove; eccezione a REV-7 e dati sanitari (ADR-0004); orologio e fixture; rilascio di PR1 e PR2 (T8, T19) |
| ADR | `docs/adr/0004-risposte-della-coppia-annulla-e-scadenza.md`; follow-up in `0003`, `0002` | **Sì (L, precedente)**: scritture della coppia, flag ed eccezione a REV-7, gettone `updated_at`, scadenza in SQL, orologio. Proposed → accepted al Gate B |

## Release plan
**Rilascio 1 — PR1 (solo client)**
- Percorso: PR → CI (+ etichetta `e2e-full`, verde) → preview Vercel → merge squash su `main` = **produzione** (`merge_deploys_production: true`). `migrate.yml` non parte: nessuna migrazione. Feature flag: nessuno. Rollback: Instant Rollback di Vercel.
- Controlli post-deploy (invitato finto `@example.test`, cancellato alla fine): scheda coerente con la lista; filtro Sì → "N di M"; riepilogo chiuso; CSV con 10 colonne e avviso; reimport con "ignorate"; coda: copia, "Condiviso il", Annulla.

**Rilascio 2 — PR2 (migrazione + scritture + scadenza)**, solo dopo che il Rilascio 1 è verde.
- Percorso: PR → CI (pgTAP sulla migrazione) + `e2e-full` verde → merge squash su `main` = produzione. **Nessuno staging remoto** (come FEAT-2026-004, `staging: not-applicable`): `migrate.yml` gira solo da `main` e la preview non ha la migrazione, quindi le scritture lì restano nascoste. La verifica prima del merge è lo stack Supabase locale con la migrazione (tutti i livelli di test) più la compatibilità provata nei due sensi: chiavi vecchie come sovrainsieme in pgTAP, `degraded` in e2e (P12).
- **Ordine al merge**:
  - il deploy di Vercel e `migrate.yml` partono in parallelo (`migrate.yml:17-19`);
  - il release-manager approva il job `migrate` (environment `production`) **subito**: per qualche minuto le scritture restano nascoste senza messaggi (DES-96);
  - il codice vecchio sullo schema nuovo ignora le chiavi nuove; il codice nuovo sullo schema vecchio ha `writesReady=false` e `deadline` null.
- Feature flag: nessuno. Finché nessuno imposta la scadenza, la pagina pubblica non cambia.
- **Rollback** (decisione del coordinatore su PO-3): l'Instant Rollback del codice di PR2 si usa **solo per un guasto vero**. Schema e dati restano. Il codice di PR1 non conosce la scadenza, ma il DB continua ad applicarla in `rsvp_submit`. Quindi, con una scadenza passata, la pagina mostra il modulo e l'invio dà la vista neutra "link non funzionante": le risposte **non** si riaprono e nessun dato si perde (P13). La scadenza non si tocca. Il release-manager scrive questo stato degradato nel log del rilascio e lo comunica subito allo sviluppatore. Correzioni dello schema solo con una migrazione nuova, in avanti.
- Controlli post-deploy (invitato finto, cancellato alla fine): (1) `migrate` verde; (2) risposta a mano "da voi" + Annulla; (3) "Segna presenza" su 2 persone + Annulla; (4) scadenza = oggi → "stasera alle 23:59", link in incognito → "Rispondi entro", scadenza tolta; (5) audit senza `status/diet`, con `rsvp_settings`; (6) JSON con la scadenza; (7) `curl -I`: intestazioni invariate.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| P1 | Il gettone di concorrenza della risposta è `updated_at` (null = nessuna riga); la risposta si confronta per intero (ARC-3, AC5) | architect | 2026-11-28 |
| P2 | Ripristino con flag di transazione `r2y.rsvp_restore`, acceso solo da `rsvp_restore_responses`; le altre RPC che scrivono lo forzano a `off` (ARC-2 A, D7, ADR-0004) | architect | 2026-11-28 |
| P3 | Scadenza in `rsvp_settings` con versione, scritta solo da RPC con `guests/write` (ARC-4) | architect | 2026-11-28 |
| P4 | `rsvp_submit` controlla la chiusura prima della validazione: un invio tardivo malformato è "chiuso" e non consuma il limite | architect | 2026-11-28 |
| P5 | `ResponseFields` della coppia condivide con il modulo pubblico costanti, etichette e limiti (`DIET_OPTIONS`, `NOTE_MAX`), non il markup: il modulo pubblico è in produzione, funziona senza JS e ha nomi di campo per persona. Confermata dal designer (design §3.1), con un test che confronta ordine, etichette e limite | architect, designer | 2026-11-28 |
| P6 | Migrazione e deploy in parallelo (`migrate.yml`); codice tollerante nei due sensi invece di una terza PR | architect | 2026-11-28 |
| P7 | "Segna presenza": lotti lato server con rollback (R-03); Annulla a blocchi dal client (corpo > 1 MB con le note); un solo refresh alla fine | architect | 2026-11-28 |
| P8 | `rsvp_status.wedding_date` per l'avviso di AC9, non `expires_on − 30` | architect | 2026-11-28 |
| P9 | Nessun conflitto se la riga torna allo stato visto: non si perde nulla | architect | 2026-11-28 |
| P10 | Colonne RSVP del CSV solo con i dati RSVP letti, e il menu lo dice (PO-2); il modello d'esempio dell'import resta di 8 colonne | architect | 2026-11-28 |
| P11 | Orologio: `p_now` (da `resolveNow()`) dove il tempo decide (`rsvp_status`, `rsvp_set_deadline`, `rsvp_page`, `rsvp_submit`); gli istanti timbrati restano `now()` del DB, e i test li fissano con fixture. `restore` confronta `answered_at` con `now()` del DB, non con `p_now`: con l'orologio e2e nel passato un Annulla legittimo verrebbe rifiutato (QA-25) | architect | 2026-11-28 |
| P12 | Nessuno staging remoto per PR2 (`migrate.yml` solo da `main`, nessun servizio nuovo): stack locale + compatibilità nei due sensi (pgTAP sovrainsieme, `degraded`) + `e2e-full` sulla PR (QA-27, QA-28) | coordinatore, architect | 2026-11-28 |
| P13 | Rollback di PR2 solo per un guasto vero; lo stato degradato (scadenza ancora applicata dal DB, invio tardivo = vista neutra, nessuna scrittura della coppia) va nel log e allo sviluppatore subito (PO-3) | coordinatore | 2026-11-28 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|
| 2026-11-28 | Round F2: orologio iniettabile (P11), matrice di sicurezza del QA T20 in S4, gettone come stringa, concorrenza, "canary", lotti misurati, `e2e-full` sulle PR, compatibilità nei due sensi senza staging (P12), rollback (P13); coda su lista fissata, salvataggio in sequenza, progresso e Annulla a blocchi che si ferma (PO-1), descrizione del CSV (PO-2), banner primo elemento; T2, T4, T6, T13, T14, T17 aggiornati | QA-25..36, DES-85..98, PO-1..6 | coordinatore (autorizzazione dello sviluppatore) |
| 2026-11-28 | F3: token della scadenza separato (`deadline_version`, REV-50/SEC-10); errore `deadline_invalid` (SEC-12); "Segna presenza" a lotti dal client con annullamento automatico se un lotto fallisce (tutto o niente) ed esito sconosciuto in caso di errore di rete (REV-71); messaggio WhatsApp con una sola frase "Rispondi da qui entro il {data}" (DES-113) e articoli "l'8/all'8" (DES-110); avviso "Le risposte sono chiuse" anche nel foglio del link | review e design check in F3 | coordinatore (autorizzazione permanente dello sviluppatore) |

## Outcome

**Rilascio 1 (PR1, solo client)** — in produzione dal 2026-11-28: PR #9 unita con squash (b382a16), CI verde compreso `e2e-full`, deploy Vercel pronto, controlli senza credenziali superati. Controlli 27-33 (con accesso in produzione) affidati allo sviluppatore.

**Rilascio 2 (PR2, migrazione + scritture + scadenza)** — PR2 pronta: S4-S7 costruiti e revisionati (codice: code-4..7; sicurezza: security-2, security-3; design: design-2), QA integrato `reviews/qa-2.md` verde (pgTAP 2180, unit 1732, integrazione/acceptance 1029, e2e 432/433 con 1 skip previsto). Merge su `main` = produzione con la migrazione additiva `20261204100000_rsvp_couple.sql`; esito registrato in `log.md` e, dopo il merge, nel F0 della feature successiva.

**Seguiti**:
- pgTAP: il test 59 di `rsvp_public` è stato reso robusto (conteggio a delta) in T10.
- Gate C manuale (sviluppatore): iPhone (safe area sotto le barre di selezione e filtri, campo data nativo), foglio di condivisione e passaggio a WhatsApp, VoiceOver/TalkBack, membro in sola lettura, "Segna presenza" su 5000 persone nel browser.
- Da FEAT-2026-004: DES-63, ordine del saluto nel messaggio WhatsApp, DES-62.
