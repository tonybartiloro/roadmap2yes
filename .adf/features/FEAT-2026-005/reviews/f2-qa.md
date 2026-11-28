# FEAT-2026-005 — F2: obiezioni del QA sul piano di test

Riassunto: 2 blocking, 8 should, 2 nit. Tutti i 15 AC hanno almeno un test, ma il rischio più alto (RPC DEFINER, flag di ripristino, orologio, lotti, token) è coperto solo dallo sviluppatore e in parte non è testabile come scritto. Nessun test è stato scritto o eseguito in F2.

## Blocking

**QA-25 (blocking) — L'orologio non è iniettabile in tutta la catena della scadenza.**
Evidenza: `rsvp_page`/`rsvp_submit` hanno già `p_now` (`rsvp_public.sql:222,269`). Il piano lo dà solo a `rsvp_set_deadline`; `rsvp_status` (lato coppia: `deadline_closed`, "stasera"), `rsvp_mark_presence`, `rsvp_restore_responses` (`answered_at ≤ now()`) no. `answered_at` e `chosen_at` si timbrano con `now()` del DB: AC14/BR9 (`answered_at < chosen_at`) non si possono spostare nel tempo con il cookie `r2y-test-now`.
Proposta:
- `p_now timestamptz default null` anche in `rsvp_status` (il server passa `resolveNow()`), usato da `private.rsvp_deadline_closed`; `restore` valida `answered_at ≤ coalesce(p_now, now())`;
- AC14 e BR9: pgTAP e unit con timestamp fissi (righe scritte con il flag o con service role), e in e2e un helper di `seed.ts` che scrive `answered_at`/`chosen_at` (come `moveDate`/`chooseDate`); niente attese reali;
- le fixture usano solo offset relativi al `now` del test o date fisse del 2027 con `p_now`: mai `now()` reale contro date fisse (a marzo 2027 i test diventerebbero rossi da soli, vedi REV-41 nel precedente `rsvp.time.spec.ts:57`);
- vale la sequenza del precedente: link creati prima di spostare l'orologio.

> **Risposta (architect): accettata in parte.** `rsvp_status` ha già `p_now` (`rsvp.sql:259`): ora calcola anche `deadline_closed`. `p_now` arriva da `resolveNow()` a `rsvp_status`, `rsvp_set_deadline`, `rsvp_page` e `rsvp_submit`. Gli istanti timbrati restano `now()` del DB; AC14/BR9 si provano con fixture fisse (pgTAP via service role o col flag, e2e con `setAnsweredAt`/`setDateChosenAt` in `seed.ts`), con date fisse del 2027 e `p_now`, mai `now()` reale (plan "Orologio", P11). **Respinto solo** "`restore` valida `answered_at ≤ coalesce(p_now, now())`": `answered_at` è sempre timbrato da `now()` del DB, quindi con l'orologio e2e nel passato un Annulla legittimo verrebbe rifiutato. Il limite resta `now()` del DB. `mark_presence` non decide nulla in base al tempo, quindi niente `p_now`.

**QA-26 (blocking) — Sicurezza delle 5 RPC: matrice, proprietà e momento.**
Evidenza: tutti i pgTAP di T9/T10 sono dello sviluppatore e arrivano a S4, ma `qa_catalog_matrix`, `qa_cross_wedding` e `rsvp_rls` sono i file di verifica indipendente del progetto. Il piano elenca casi, non una matrice.
Proposta (proprietà del QA, file nuovo `supabase/tests/qa_rsvp_couple_security.test.sql`, scritto in S4 in parallelo a T9, non a T17):
- per ognuna delle 5 RPC × {`anon`, `authenticated` senza matrimonio, partner solo `guests/read`, family, planner, partner di un altro matrimonio, partner `guests/write`}: 42501 oppure nessun effetto; `has_function_privilege` false per `anon`/`public`; `search_path` fissato;
- id di altri matrimoni, inesistenti ed eliminati in `mark_presence` e `restore`: `skipped`/`left` indistinguibili tra altro matrimonio e inesistente (nessun oracolo di esistenza);
- flag: preimpostato a `on` prima di `set_response`, `mark_presence`, `rsvp_submit` e prima di una scrittura diretta di trigger → firma `couple`/`guest` e `now()`; dopo `restore` riuscito, dopo `restore` con errore catturato nella stessa transazione e dopo `42501` il flag è `off` (`current_setting(..., true)`); `restore` con `source` falso (`guest`, accettato per D7: un test lo documenta), `source` fuori elenco, `answered_at` futuro, token vecchio;
- nessun grant di scrittura diretto su `rsvp_responses` e `rsvp_settings` (catalogo), `audit_log` senza `status/diet/diet_note` dopo set/mark/restore, con `responses_until` in audit;
- acceptance HTTP (stile `rls-api.test.ts`): le RPC nuove con chiave pubblicabile e con JWT senza `guests/write`; `rpc/set_config` non raggiungibile da PostgREST.
Lo sviluppatore tiene i test di contratto (T9/T10); il QA lancia i suoi alla fine di S4 e S5.

> **Risposta (architect): accettata.** Nuovo task **T20** (qa-engineer, S4, in parallelo a T9): `supabase/tests/qa_rsvp_couple_security.test.sql` + `tests/acceptance/rsvp.couple-api.test.ts`, con la matrice e i casi elencati sopra. Il contratto (`skipped`/`left`) non distingue tra id di un altro matrimonio, inesistente o eliminato. Eseguito alla fine di S4 e S5. ADR-0004 → Compliance aggiornato.

## Should

**QA-27 (should) — PR2 non è verificabile su staging prima del merge.**
Evidenza: Release plan: la preview gira "senza migrazione" (P6). Quindi gli AC di PR2 non si provano mai prima di produzione (`merge_deploys_production`), e F5 non ha nulla da controllare. La compatibilità "codice vecchio/schema nuovo" e "nuovo/vecchio" è dichiarata ma non ha test.
Proposta:
- chiedere al release-manager di applicare la migrazione al progetto Supabase di staging prima del merge (costo zero), così F5 prova AC4-AC11 sulla preview;
- schema nuovo/codice vecchio: pgTAP che le chiavi vecchie di `rsvp_status`, `rsvp_page` e l'esito non chiuso di `rsvp_submit` restano un sovrainsieme identico; Vitest di `pickPage` con il payload nuovo;
- codice nuovo/schema vecchio: un caso nel progetto e2e `degraded` con `stub-supabase.ts` che serve `rsvp_status` senza `responses_until` → scritture nascoste, `deadline` null, nessun errore (oltre al mock unit di `writesReady`).

> **Risposta (architect): accettata in parte (decisione del coordinatore, P12).** **Respinto** applicare la migrazione allo staging prima del merge: il progetto non ha uno staging remoto attivo per le feature (`FEAT-2026-004/status.yaml: staging: not-applicable`), e `migrate.yml` gira solo da `main` (`:41`). Cambiarlo toccherebbe le regole di sicurezza del workflow (REV-8), fuori perimetro. **Accettati** gli altri due punti: pgTAP che le chiavi vecchie di `rsvp_status`, `rsvp_page` e `rsvp_submit` restano un sovrainsieme identico; Vitest di `pickPage` con il payload nuovo (T12); caso `degraded` con `stub-supabase.ts` (T17). Prima del merge si verifica tutto sullo stack Supabase locale con la migrazione; dopo, i controlli post-deploy in produzione.

**QA-28 (should) — In CI gli e2e desktop, `time` e WebKit non girano sulle PR.**
Evidenza: `ci.yml`: sulla PR gira solo `e2e-mobile` (360 px); `e2e-full` (desktop, WebKit, time) solo su push a `main`, nightly o etichetta `e2e-full`. Il merge è la produzione: `rsvp.time.spec.ts` e il WebKit della coda fallirebbero dopo il deploy. L'NFR chiede 320 px, la CI usa 360.
Proposta: gate esplicito in S3 e S7: etichetta `e2e-full` su entrambe le PR e verde prima del merge; un test a 320 px (`test.use({ viewport })`) per scheda Presenze, foglio dei filtri, coda e conferma; `themes.spec.ts` visita Invitati con scheda e riepilogo, così la matrice dei 12 temi li copre di notte senza lavoro in più.

> **Risposta (architect): accettata** (confermata dal coordinatore). Etichetta `e2e-full` e job verde su entrambe le PR prima del merge (Steps S3/S7, Release plan). 320 px con `test.use({viewport})` in T6 e T17; `themes.spec.ts` con risposte seminate (T6, poi T17).

**QA-29 (should) — Lotti da 1000 e limite di 1 MB: serve DB vero e il caso peggiore.**
Evidenza: "5000 persone in < 200 ms" è un test di tempo, instabile su CI condivisa. "1001 id → 2 lotti, lotto fallito → rollback e `partial`" non dice se è un mock. Con note da 200 caratteri multibyte, 1000 voci di `restoreResponses` possono avvicinarsi a 1 MB una volta serializzate dalla Server Action (P7 ipotizza, non misura).
Proposta:
- complessità: asserire in unit che `presenceOf`/`linkState` non fanno scansioni (spia sulle chiamate, o 5000 persone con soglia larga di 2 s solo come guardia), non 200 ms;
- integrazione (Docker): 2500 persone, `markPresence` → lotti 1000/1000/500, secondo lotto fallito (RPC fatta fallire da una persona eliminata nel mezzo o da un trigger di test) → rollback del primo con `restore`, esito `partial`; `rsvp_mark_presence` con 1000 ok e 1001 `too_many_items`; Annulla per 5000 in 5 blocchi, con "n lasciati" corretto;
- misurare il corpo di `restoreResponsesAction` con 1000 voci, note da 200 emoji: se supera 800 KB, blocchi da 500.

> **Risposta (architect): accettata.** Unit: niente scansioni, con una guardia larga di 2 s. Integrazione su Docker: 2500 persone, lotti 1000/1000/500 con il secondo fatto fallire, Annulla di 5000 in 5 blocchi, corpo misurato con soglia a 800 KB → blocchi da 500 (Solution, Test plan).

**QA-30 (should) — Il gettone `updated_at` deve arrivare intero, non come `Date` JS.**
Evidenza: `updated_at` è `timestamptz` con microsecondi; `new Date()` li tronca a ms. Se `loadRsvp`/`token` passano da `Date`, il confronto dell'RPC fallisce sempre (falsi conflitti in AC5, tutto `left` in AC7) e i test con date a millisecondi non lo vedono.
Proposta: il gettone è una stringa opaca dal DB al client e ritorno; un test di integrazione su DB vero (scrittura, lettura con `loadRsvp`, `setResponse` con quel valore → nessun conflitto; dopo scrittura altrui → conflitto) e uno per `mark` → `restore`. Vale anche in unit: tipo `string`, mai `Date`.

> **Risposta (architect): accettata.** Stringa opaca in `data.ts`/`view.ts` e in ADR-0004 §2; i due test d'integrazione stanno in Test plan (riga "Integration (DB vero)").

**QA-31 (should) — La concorrenza non si prova in una transazione pgTAP.**
Evidenza: "insert concorrente", `for update` e "invitato risponde durante l'Annulla" richiedono due connessioni. pgTAP gira in una sola transazione.
Proposta: in pgTAP solo i casi sequenziali (token diverso, riga tolta e rimessa); i casi veri in `tests/acceptance/rsvp.concurrency.test.ts` (già esiste, `Promise.all` su due client): `set_response` contro `rsvp_submit`, due `set_response` con lo stesso token (uno solo vince), `mark_presence` contro `restore` sullo stesso id (nessun deadlock, lock in ordine di id).

> **Risposta (architect): accettata.** In pgTAP restano solo i casi sequenziali; i tre casi concorrenti vanno in `tests/acceptance/rsvp.concurrency.test.ts`, di proprietà del QA (T17).

**QA-32 (should) — Dati sanitari: più punti di uscita da verificare.**
Proposta, oltre a T17:
- nota "canary" unica nei test e2e e di integrazione: l'output del server web (stdout/stderr di Next, catturato dal runner) non la contiene dopo set/mark/restore/CSV/errori; `audit_log` e "Novità" no;
- e2e: durante "Esporta CSV" nessuna richiesta di rete porta la nota (il CSV è generato nel browser); `localStorage`/`sessionStorage`/URL non contengono lo stato dell'Annulla;
- l'azione `markPresence` restituisce `previous` al client: test che la risposta non venga messa in cache né in `revalidate` tag e che manchi per chi non ha `guests/write`.

> **Risposta (architect): accettata.** Nota "canary" nell'output del server, nell'audit, in "Novità", nelle richieste di rete, nello storage e negli URL; `previous` senza cache e solo con `guests/write` (Solution `actions.ts`, T6, T17).

**QA-33 (should) — Scadenza alle 23:59 Europe/Rome: istanti esatti e fusi del browser.**
Proposta (pgTAP con `p_now`, riferimenti in UTC):
- 2027-03-27 (CET): aperta a 22:59:59Z, chiusa a 23:00:00Z;
- 2027-03-28 (cambio d'ora, CEST da 02:00): aperta a 21:59:59Z, chiusa a 22:00:00Z; il giorno dopo la chiusura non retrocede;
- 2027-10-31 (si torna a CET): aperta a 22:59:59Z, chiusa a 23:00:00Z;
- `set_deadline` "oggi" accettato alle 23:30 locali e rifiutato la notte dopo (00:30 Rome, giorno dopo) anche con `p_now` in UTC dello stesso giorno;
- unit: "Rispondi entro il {data}" e `effectiveDeadline` nel run `test:tz` esistente con TZ lontani (Pacific/Auckland, America/Los_Angeles): una `date` non si sposta di giorno;
- e2e `time`: stesso seme della scadenza = oggi al 23:30 e 00:30 Rome, con e senza JS (cookie prima dell'invio, come `rsvp.time.spec.ts:72`).

> **Risposta (architect): accettata.** Istanti UTC esatti nella riga pgTAP di `rsvp_couple.test.sql`, `test:tz` nella riga unit, 23:30/00:30 nell'e2e `time`.

**QA-34 (should) — Passi dell'AC non coperti o coperti solo dalla UI.**
Elenco:
- AC12: "reimportare non cambia risposte" va asserito sul DB (numero di righe e `updated_at` di `rsvp_responses` invariati), non solo dalla UI; casi CSV: nota con virgola, virgolette, a capo, emoji, `=`/`@`; eliminati fuori; persona No con colonne vuote;
- AC9: scadenza vista da entrambi i partner (due contesti) nella scheda e nel foglio del link; avviso "dopo la data" e "dopo i link" (quale vale, vale la prima);
- AC13: la parte "a risposte chiuse con avviso (D9)" e la coda dopo la scadenza dei link sono di PR2/T16 ma senza e2e: aggiungerle a `rsvp.couple.spec.ts`; `navigator.share` assente in Chromium: stub dichiarato nel test;
- AC6: "almeno 10 s" con timer finti (component), non con attesa reale;
- AC14: "Ho capito" visto dall'altro partner, riscelta della stessa data dopo riapertura, azzeramento automatico (BR9);
- T17 deve includere gli e2e che toccano la barra di selezione: `invitati.tavoli.mobile.spec.ts`, `themes.spec.ts`, `support/axe.ts` oltre a `invitati.mobile/desktop`.

> **Risposta (architect): accettata.** AC12: verifica sul DB e casi CSV (T6, unit CSV). AC9 a due partner, AC13 con D9 e dopo i link, `navigator.share` stub dichiarato, AC14 completo (e2e PR2). AC6 con timer finti (component). File aggiunti a T17.

## Nit

**QA-35 (nit) — Proporzione degli e2e di PR2.**
Undici scenari sono molti. Il livello giusto per "Annulla del foglio" e per la conferma è il componente (con timer finti); in e2e restano: risposta a mano + conflitto a due contesti, "Segna presenza" + Annulla, pagina chiusa senza JS + invio tardivo, scadenza "oggi", avviso data con l'altro partner, sola lettura. La matrice dei 12 temi resta fuori, come proposto.

> **Risposta (architect): accettata.** La riga e2e di PR2 elenca solo questi scenari; il resto è a livello di componente.

**QA-36 (nit) — Ordine di esecuzione.**
A fine passo solo i test del passo (S1-S3, S4-S7); sull'insieme integrato il piano una volta (pgTAP, unit, integration, acceptance, e2e con `E2E_PORT=3300`, `E2E_CLOCK=1`), poi solo i falliti. Gate C (iPhone, WhatsApp interno) restano manuali del developer: non verificabili da QA.

> **Risposta (architect): accettata.** Paragrafo "Ordine di esecuzione" sotto il Test plan.
