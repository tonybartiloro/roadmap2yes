# FEAT-2026-017 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-20
- Request: roadmap R-17, aggiunta dallo sviluppatore il 2026-12-20 ("Manca costo per party di confettata ecc… quindi van modificate le voci di costo indicando un costo anche per chi viene solo al party"), da fare prima di R-16. Roadmap riapprovata.
- Contesto: un costo "A persona" conta solo le persone "a tutto" (`src/domain/location-costs/estimate.ts` `itemLine`, D4 di R-10); usato sia dagli altri costi della location sia dai costi stimati (`src/domain/other-costs/total.ts:36-43`). Importo bambini già presente (`child_amount_cents`) in 4 migrazioni (location_costs, per_unit, other_costs, operators).
- Housekeeping: FEAT-2026-016 chiusa su `chore/close-FEAT-2026-016` (50a329d), base di questo branch.
- Size: M — migrazione additiva su due tabelle di costi, dominio del totale condiviso, due moduli, confronti, Budget ed esportazione; nessuna superficie pubblica nuova.
- Team: product-owner, architect, designer (UI dei moduli e righe del calcolo), developer, qa-engineer, reviewer, technical-writer.

## F1 — 2026-12-20
- Brief (product-owner), challenge architetto (ARC-1..8: 1 blocking sul ritorno alla versione precedente, accettato) e designer (DES-1..9, tutti accettati). Risposte nei file di challenge. 13 AC, 7 decisioni proposte D1-D7. Esempio di design.md corretto (€ 586).
- Tappa requisiti (voce di roadmap: domande con risposte proposte + riassunto del brief in una sola tappa).
- Correzione dello sviluppatore alla tappa: non un importo separato ma un interruttore sul costo "A persona" della location ("anche chi viene solo al party", stesso importo). Brief riscritto: 12 AC, 6 decisioni proposte; Costi stimati del Budget fuori (seguito possibile).
- Gate A 2026-12-20 via roadmap R-17: lo sviluppatore conferma D1-D6 ("Sì, confermo"). F2: piano all'architetto.
- F2: piano (architetto), challenge QA-1..6, PO-20..22, DES-20..25: accettati tranne la parte facoltativa di DES-24 (fuori perimetro). P3 coordinatore: intestazione della riga conta le persone (neonati compresi) in entrambe le parti, parti di prezzo mai neonati. Niente PR separata T0 (proposta al Gate B). Brief AC3/AC5 allineati. Tappa architettura (Gate B).
- Gate B 2026-12-20: lo sviluppatore approva il piano, senza PR separata (P5: testo neutro dentro R-17). F3 S1: T1 ∥ T2.
- S1: T1 403d700 (dorato con persone solo al party), T2 5b7f714 + 27590c8 (migrazione, pgTAP, allowlist di core_schema: estensione dei file approvata dal coordinatore), T3 b5a04cf (itemLine con party, testi, nuovo codice `also_party`). db:test 4427 pass; src/domain 722 pass. Avvio review S1 (codice + attenzione sicurezza sulla migrazione).
- Review S1 code-1 approvata (0 blocking/should), nit REV-1..3 sistemati in 1c8f552; domanda: neonati soli al party senza "+ M" nell'intestazione = voluto (design.md).
- S2: T5 fea34ac (export: chiave solo se accesa, CSV identici). T4 5cbcd5f (sonda, interruttore, livello 3, testo neutro, test Scelte/Budget). Dubbi T4: niente switch disabilitato per chi legge (il foglio non si apre senza `decisions/write`: accettato, i lettori vedono la riga); "(anche solo al party) (solo se lo vuoi)" con due parentesi: alla review. Avvio T6 (QA) ∥ T7 (docs).
- T7 4816fc5 (Guida e pagine tecniche), T6 492a349 (matrice fra versioni 8 test, e2e 320 px 12/12 con repeat, axe; degraded non fatto: il proxy non ha la modalità della sonda, coperto da unit). QA-7 preesistente: Confronta 2 scorre di 20 px a 320 px (non R-17) → seguito. Avvio review S2.
- Review S2 code-2 approvata (0 blocking; REV-10..14 documenti sistemati in eb8b384, c23d891). Controllo design design-1 approvato (DES-40 = QA-7 preesistente su main; DES-41 lasciato). Avvio verifica completa con e2e e db:test.
- Verifica completa: 2 e2e falliti (R-10 cercava il vecchio aiuto "Conta solo chi viene a tutto."; testo cambiato di proposito dal design di R-17). Allineato il test (una riga), 2/2 pass. Rilancio verifica.
- Verifica finale pass (contenuto 9eddb3294afe): lint, typecheck, unit, build, e2e 716 pass / 35 skipped / 0 falliti; db:test 4427 pass. F4: documentazione già fatta in T7 (4816fc5, eb8b384). Tappa pronto al rilascio. Seguito: QA-7 Confronta 2 scorre di 20 px a 320 px (preesistente).
- F5: push e PR (coperti dal Gate B).
- PR #26 aperta. Gate C 2026-12-20: lo sviluppatore approva il merge su main se la CI è verde ("Si").
- CI PR #26 rossa (job db): matrice TS senza la sonda (606ecd4) e anon con 200 sulla sonda: `language sql immutable` piegata a costante su uno statement preparato da un utente autenticato, controllo EXECUTE saltato. Fix approvato dal coordinatore e comunicato allo sviluppatore: sonda plpgsql stable (390fca4), guardia pgTAP deterministica che fallisce sulla vecchia definizione (41c1be3). Review "CI fix" approvata. Locale: db:test 4431, test:integration 65/65 file (1532 pass). Altre funzioni sql immutable solo in `private`, non esposte.
- Merge PR #26 (squash 07002f6) dopo la seconda CI verde. Migrate prod ok; DB prod in sola lettura: ultima migrazione 20261220100000, sonda plpgsql/stable/invoker, anon senza execute, authenticated sì, `options_before_write` con search_path fisso. Deploy dpl_B6mNWDtuUhC6hiG6GtiTsJjDpJje READY. Smoke /accesso 200, /favicon.ico 200, /scelte → /accesso, /rsvp/<falso> 404; nessun errore runtime nell'ultima ora. FEAT-2026-017 done, R-17 done.
