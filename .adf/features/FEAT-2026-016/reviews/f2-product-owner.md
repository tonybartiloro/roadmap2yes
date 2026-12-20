# F2 challenge — product-owner — FEAT-2026-016

Letti: `plan.md` (draft), `docs/adr/0008-lista-nozze-pagina-pubblica-scritture-col-token.md`, contro `brief.md` (Gate A 2026-12-19, D1-D11 confermate). Esito: AC1-AC14 e BR1-BR10 hanno tutti un task; nulla fuori dallo scope (anteprima, tempo reale, avvisi, CSV restano fuori). 0 blocking · 1 should · 5 note · 1 question-for-developer.

## PO-1 (should) — Mancano i test della visibilità di D4 e delle righe di privacy di AC2
- **Evidenza:** AC2 e D4 (confermata) vogliono la sezione anche dopo la scadenza delle risposte, sulla pagina chiusa e per chi ha risposto No, con "Puoi ancora scegliere un regalo". `rsvp_submit` rifiuta dopo la scadenza; il piano non dice che `rsvp_gift_choose` non lo fa, e nel Test plan nessun caso copre pagina chiusa, scadenza passata o destinatario con tutti No. Anche le righe fisse di AC2 ("le scelte le vedono solo {A} e {B}", fallback "gli sposi", "gli altri invitati non le vedono", "valgono per tutto il gruppo") non compaiono tra i casi unit.
- **Proposta:** pgTAP: `rsvp_page` restituisce `gifts` e `rsvp_gift_choose` dà `reserved` dopo la scadenza delle risposte e per un destinatario con soli No. Unit/e2e: sezione sotto `RsvpClosedGate` con il banner di chiusura sempre primo; righe di privacy con il fallback. Una riga nella Soluzione §2: la scadenza delle risposte non vale per la lista (vale solo il link funzionante).

## PO-2 (note) — Piccoli buchi di test su AC11 e AC13
- **Evidenza:** AC11 "Nuovo link … il nuovo link la ritrova" e il link dormiente che torna a funzionare (R-04 BR4) non hanno un caso esplicito; AC13 "nulla in Novità" si regge sull'assenza della tabella dalla whitelist (`home/data.ts`), senza test.
- **Proposta:** pgTAP: dopo "Nuovo link" lo stato della voce è `mine` dal nuovo token; gruppo eliminato e ripristinato → `mine` di nuovo. Unit: una scelta dell'invitato non produce righe in Novità.

## PO-3 (note) — P3 è coerente con il brief; due dettagli
- **Evidenza:** P3 mostra il nome del destinatario solo con `guests/read`, altrimenti "un invitato". Oggi i partner hanno sempre `guests/read`, quindi AC8, AC6 ("L'ha appena prenotato {destinatario}") e AC10 non cambiano per la coppia; riguarda solo ruoli futuri (family/planner), coerente con la privacy di Invitati.
- **Proposta:** (a) senza nome, "Da chi" di "Segna ricevuto" (AC10) resta **vuoto**, mai precompilato con "un invitato" (finirebbe come testo nei ricevuti); (b) la Guida dice che i nomi si vedono solo con il permesso su Invitati.

## PO-4 (note) — P6 (prezzo solo se > € 0) è coerente con D1
- **Evidenza:** D1: prezzo "se c'è"; in R-05 lo 0 è valido (BR1) ma "circa € 0" verso un invitato non aiuta a scegliere e sembra un errore.
- **Proposta:** accettare P6; la Guida lo dice in una riga ("un prezzo di zero euro non si mostra agli invitati").

## PO-5 (note, question-for-developer) — Residuo del link inoltrato
- **Evidenza:** ADR-0008 scrive "residuo accettato: chiunque abbia un link, anche inoltrato, può prenotare fino a 5 Regali a nome del destinatario". È coerente con il brief (Users and permissions: chi ha il link agisce per tutto il destinatario) e con R-04 (lo stesso vale già per le risposte), ma l'accettazione di un rischio è una decisione dello sviluppatore, non dell'ADR.
- **Domanda:** lo sviluppatore accetta questo residuo? **Proposta:** sì, perché è lo stesso modello delle risposte e la coppia vede "Prenotato da", può togliere la scelta o revocare il link. Va nominato nel riepilogo del Gate B e spiegato nella Guida (`conferme-di-presenza.md`: chi ha il link può scegliere anche i regali a nome del gruppo; come rimediare).

## PO-6 (note) — "Hai scelto N regali su 5" oltre il limite
- **Evidenza:** BR7 consente più di 5 scelte (ripristini della coppia, cambi del destinatario): la riga di AC7 direbbe "Hai scelto 6 regali su 5".
- **Proposta:** con N > 5 il testo diventa "Hai scelto 6 regali (massimo 5)" o equivalente in `design.md`; un caso unit.

## Risposte F2
- PO-1 accettata: P8 (la lista ignora la scadenza, conta solo il link funzionante); pgTAP dopo la scadenza e con soli No; unit sotto `RsvpClosedGate` col banner primo e righe di privacy col ripiego "gli sposi"; e2e pagina chiusa e risposta No.
- PO-2 accettata: pgTAP "Nuovo link" e link dormiente → `mine`; caso di integrazione "nessuna riga in Novità" in T8b.
- PO-3 accettata: "Da chi" vuoto senza nome (Soluzione §4, unit); riga nella Guida.
- PO-4 accettata: P6 confermata; riga nella Guida.
- PO-5 accettata come domanda allo sviluppatore: il residuo è nei Critical points come decisione del Gate B (proposta: accettarlo); ADR-0008 resta "proposed"; spiegazione in `conferme-di-presenza.md`.
- PO-6 accettata: mai "6 su 5"; testo dal designer in `design.md` (proposta "Hai scelto 6 regali (massimo 5)"), caso unit.
