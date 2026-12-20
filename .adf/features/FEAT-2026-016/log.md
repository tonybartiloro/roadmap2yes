# FEAT-2026-016 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-19
- Request: `/adf:feature R-15` (roadmap approvata il 2026-12-05): lista nozze sulla pagina personale degli invitati di R-04, "Lo regalo io" con annullamento, la coppia vede chi ha prenotato cosa.
- Housekeeping: FEAT-2026-015 chiusa (done, R-14 done, Outcome compilato; portati qui i commit 9ac1f30 e adc3e6c rimasti sul suo branch).
- Size: L (la roadmap diceva M) — scritture da una pagina pubblica senza login (token del link), dati di terzi, concorrenza tra prenotazioni, abusi; come R-04, il rischio decide la taglia.
- Team: product-owner, architect, designer, developer, qa-engineer, reviewer (+ round di sicurezza), technical-writer, release-manager.

## F1 round 1 — 2026-12-19
- Brief del product-owner: 14 AC, BR1-BR10, D1-D11 proposte.
- Architetto (reviews/f1-architect.md): 0 blocking, 6 should, 7 note → tutte accettate (limite di tentativi separato, scelte idempotenti, gare con le azioni della coppia, ADR in F2, "Annulla importazione" protegge chi ha scelte).
- Designer (reviews/f1-designer.md, design.md bozza): 3 blocking, 13 should, 2 note → 17 accettate; DES-14 in parte (anteprima "come la vede un invitato" rimandata a un seguito).
- Domande per lo sviluppatore: 11, con le risposte proposte già nel brief (D1-D11). Stop dei requisiti (voce di roadmap: Gate A via roadmap dopo le risposte).

## Gate A — 2026-12-19
- Lo sviluppatore conferma tutte le risposte proposte ("Si confermo tutte"): D1-D11 confermate. Gate A registrato via roadmap R-15. Taglia L confermata. Avvio F2.

## F2 round 1 — 2026-12-19
- Piano dell'architetto (plan.md) e ADR-0008 proposed.
- QA (reviews/f2-qa.md): 2 blocking, 4 should, 3 note; PO (f2-product-owner.md): 1 should, 5 note; designer (f2-designer.md, design.md finale): 5 should, 2 note → tutte accettate dall'architetto (DES-22 con adattamento: l'ancora non arriva al server). Nuovo T8a (QA scrive la matrice di catalogo), gifts sempre presente in rsvp_page (P7), la lista ignora la scadenza (P8).
- Domande per lo sviluppatore al Gate B: rischio del link inoltrato (PO-5), testo oltre 5 regali (PO-6).

## Gate B — 2026-12-19
- Lo sviluppatore approva l'architettura ("Sì, approvo"), con il residuo del link inoltrato (ADR-0008 accepted) e il testo oltre il limite "Hai scelto N regali (massimo 5)" (P9). Copre commit, push del branch e PR (repo pubblico); il merge su main resta al Gate C. Aggiornamenti senza pause. Avvio F3, S1: T1 ∥ T8a.

## F3 S1 — 2026-12-19
- T8a b3c3667 (QA): righe del catalogo e matrice di sicurezza, da eseguire dopo T1. Conflitto: `qa_gifts_security.test.sql` 132-138 vieta "gift" nelle funzioni rsvp_*; il coordinatore assegna il file a T8a (QA lo allenta a "nessun riferimento diretto a gift_items o gifts_received") dopo T1. Piccola deviazione, nel change log.
- T1 0bcbb3c, abb4057, fix 1f5afb0 (import che conserva i gruppi con scelte, indice item_id, helper unici per "preso" e limite, FK → neutro); T8a b3c3667, 6d87125, 543ca53 (assegnati a QA anche qa_gifts_security e qa_cross_wedding).
- code-1 e security-1 approvate al round 2, nessuna aperta. SEC-3 → S2 (wrapper), SEC-4 → ADR in T9.
- db:test 4356 pass; adf verify S1 pass (content 999a32769501). Avvio S2: T2 ∥ T3.

## F3 S2 — 2026-12-19
- T2 bc1c4f3 + fbbaa55 (GIFT_IDLE fuori dal file "use server"); T3 37ca1ab; T4 388b951; T5 68fff96.
- Deviazioni accettate dal coordinatore: T4 tocca `RsvpClosed.tsx` (props `topLink`/`after`, due righe) per tenere il banner primo; T5 non passa le prenotazioni a ItemsPanel (file di T6): `GiftsScreen.tsx` passa a T6 per quel collegamento.
- Avvio review S2: codice + sicurezza (azione pubblica).
- Fix review: REV-8 8edf4a1 (/regali degrada senza interruttore), REV-9..12 97950c4 (test d'ordine vero, guardie, GIFT_IDLE, sezione non rimontata alla chiusura; `RsvpClosed.tsx` prop `bare`), REV-13 decee84 (commit del coordinatore: il primo era stato spazzato e annullato da un commit parallelo), SEC-12 cfce4f1.
- code-2 approvata al round 2, security-2 approvata (SEC-3 chiusa). Unit 488 rsvp+gifts; adf verify S2 pass (content d2ba2de385d7). Lezione: sviluppatori in parallelo devono fare git add solo dei propri file. Avvio S3: T6 ∥ T7.

## F3 S3 — 2026-12-19
- T6 217dc3c + a7446f1 (a T6 anche `GiftsScreen.tsx`, `ItemSheet.tsx`, `PromiseDialog.tsx` per collegare le scelte, il blocco del tipo e la gara persa su "Segna promesso"); T7 4fd9d92 (chiavi di giftReservations come nel piano §5; lettura separata con ripiego sullo schema vecchio).
- Avvio review S3 (solo codice: nessuna superficie pubblica nuova).
- Fix review S3: T6 0ff0dfc (REV-20 "Da chi" in modifica, REV-22, REV-23 test, REV-24 recipient.ts; T6 aggiunge un test in screen.test.tsx), T7 d0b93f9 (REV-21 testo e2e, REV-25). code-3 approvata al round 2. Unit 510 gifts/export/guests; adf verify S3 pass (content 59c96c79c8d2). Avvio S4: T8b (QA) ∥ T9 (documentazione; ADR all'architetto per SEC-4).

## F3 S4 — 2026-12-19
- T9: ADR-0008 2031ccc (architetto: residuo anche sulle Quote, helper unici, P7/P8), docs 2feb061 + 91e07eb. Export con id del destinatario come nella parte Invitati: lettura voluta di AC13.
- T8b f9743ab, fbc222a: nessun bug dell'app; mutazioni sui lock provate. Nota QA: un Regalo cambiato in Quota mentre un invitato prenota (anche da pagina vecchia) lo rendeva partecipante in silenzio → decisione del coordinatore (opzione A, contro AC6): `rsvp_gift_choose` riceve il tipo mostrato (`p_kind`), se non coincide non scrive e risponde `gone`. 78b14ad (T1), 52f8c73 (T2 + campo nascosto in GiftSection), 051c1dd (QA). Change log del piano.
- QA accetta `gifts.test.ts:452` (gifts nullo a interruttore spento). 7 fallimenti jobs/email-off/unsubscribe: ambiente (mailpit spento), 17/17 dopo `mail:start`.
- db:test 4367 pass; acceptance gift 25; e2e rsvp.lista/regali.mobile/export 30 pass, 0 flaky. Avvio review S4: codice + sicurezza su p_kind.
- S4 chiuso: code-4 approvato al round 2 (REV-30..37), security-2 S4 (p_kind) approvato senza rilievi. Ritocchi c94cb0d, 1aced04. Avvio integrazione: `adf verify --with-e2e`, poi QA piano completo una volta (12 temi) e controllo visivo del designer.
- Integrazione: `adf verify --with-e2e` pass (702 e2e). QA qa-2 (8774938): 12 temi axe, progetti time/degraded/email-off 46, db:test 4367, integrazione 1509, nessun errore; nota QA-10 (db:reset prima di db:test dopo e2e). Designer design-1 round 1-4: DES-30/31/32/36 chiusi (94a6c35, f1d83c2, 49cf931): esito in un riquadro sospeso dopo il titolo, 0 px di spostamento, la riga scelta mai coperta. Review fix (e370d1f) approvata; REV-40..43 2791100, REV-41 f046045. Avvio verifica finale.
- Verifica finale pass (contenuto 503e7d170ada; e2e 710 pass, 35 skipped, 0 falliti). F4: documentazione già aggiornata in T9 (2feb061, 91e07eb, b9638a1; ADR 2031ccc, 54b2122). Tappa pronto al rilascio.

## F4 → modifica — 2026-12-20
- Tappa pronto al rilascio: lo sviluppatore vuole l'interruttore **acceso** all'inizio (app non ancora distribuita agli invitati) e il via a push e PR. Nessuna riga = lista visibile; brief AC1/D4 e change log del piano aggiornati. Avvio developer (migrazione in place, vista coppia, export, test, docs), poi review e `adf verify --with-e2e`.
- ea24fd3 (developer): default acceso, test e docs. Review code-5 approvata (0 blocking); REV-50/52/53/54 sistemati dal coordinatore, REV-51 chiuso: la migrazione non è mai stata applicata in produzione (ultima 20261212100000). Avvio `adf verify --with-e2e`.
- Verifica pass (contenuto 09d420a0eb91; e2e 710 pass, 35 skipped, 0 falliti). F5: push e PR (coperti dal Gate B).
- PR #25 aperta. Gate C 2026-12-20: lo sviluppatore approva il merge su main ("Fai il merge su main"), dopo CI verde.
- Merge PR #25 (squash 7cad1eb). Migrate prod ok (34s). DB prod in sola lettura: default `visible` true, RLS su entrambe le tabelle, `anon` senza select sulle tabelle né execute sulle funzioni, 0 righe. Deploy dpl_9VCZHTAmZKjxeyeqtfWaN4pYRfxP READY. Smoke /accesso 200, /favicon.ico 200, /rsvp/<token falso> 404 con noindex e no-store, /regali → /accesso. Nessun errore runtime nell'ultima ora. FEAT-2026-016 done, R-15 done.
