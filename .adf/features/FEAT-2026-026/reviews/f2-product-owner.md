# FEAT-2026-026 — F2, sfida del product owner al piano

Ogni AC ha un task e un test; niente fuori scope; ogni uscita serve da sola. Mancano BR11 e parti di BR1 e BR15.

## Bloccanti (2)

**PO-1 — L'ordine dei nomi proposto in D-B non esiste per le famiglie (BR1, T3).**
- `create_guest_family` inserisce tutta la famiglia in una transazione e `created_at` ha default `now()` (`20261202100000_guests.sql:94`, `20261210100000_party_only.sql:424-449`): tutti hanno la stessa ora. Il pareggio lo decide l'id, `gen_random_uuid()`. Quindi anche la pagina di oggi mostra un ordine casuale, spesso con i figli prima dei genitori.
- La coppia vede un altro ordine, cognome e poi nome (`guests/view.ts:41`), e non può cambiarne nessuno.
- *Proposta:* adulti, poi bambini, poi neonati. Dentro ogni fascia l'ordine in cui sono stati scritti: M1 lo registra per le famiglie nuove; per quelle già inserite, dove non si sa, alfabetico per nome. Più "Sposta su / Sposta giù" per persona, perché nessuna regola sa se è "Marta e Luca" o "Luca e Marta". Stesso ordine in invito, messaggio, email e pagina. Il solo ordine cambiato non rende "Da rimandare".

**PO-2 — Un link già mandato a una persona sola si spegne quando qualcuno la raggiunge (BR15, T1).**
- Il piano non salva come invito una persona sola: resta "a sé", con il link personale. Se la coppia sposta Leo nell'invito di Sofia, nasce un invito nuovo e il link di Sofia, già mandato, smette di funzionare. BR15 dice che dentro "Scegli tu" i due link restano validi.
- *Proposta:* il link di Sofia deve continuare a valere, per Sofia e Leo. Il modo lo sceglie l'architetto (salvare anche gli inviti da uno, o far passare il link all'invito nuovo). Caso pgTAP dedicato.

## Da fare (5)

**PO-3 — BR11 non ha task né test.** Mancano "l'indirizzo è cambiato" sulla persona e "Aggiornato: " nell'oggetto quando si rimanda per dati cambiati. *Proposta:* il primo in T20/T29, il secondo in T28, con un test ciascuno.

**PO-4 — A interruttore spento il messaggio deve restare quello di oggi (AC1, D-C, T11).** T11 cambia il testo in `LinkSheet` e `QueueSheet` senza dire quando. "Questo è il nostro invito! Per aprirlo…" sarebbe falso se la pagina non mostra l'invito. *Proposta:* spento = `whatsappText` di oggi; acceso = frase della coppia. Test per entrambi.

**PO-5 — P5 toglie una cosa che oggi c'è.** Il messaggio si ritocca anche nel foglio del singolo destinatario (`LinkSheet.tsx:120,393`), non solo nella coda. *Proposta:* tenerlo lì, almeno per "Manda solo il messaggio"; `message_text` esiste già.

**PO-6 — D-A lascia un buco: spento, la pagina vera non si può provare.** `invitation` è `null`, quindi busta, "Rispondi" e browser interno di WhatsApp si vedono solo accendendo, cioè per tutti i link già mandati. E "Mandami una prova" arriva con l'uscita 2, non con la 1.
- *Proposta:* "A tutto schermo" mostra lo stesso percorso dell'invitato (chiuso, Apri, Salta, Rispondi) e si prova sul telefono. Alla prima accensione si apre subito il link di un gruppo finto; se qualcosa non va, si spegne. Scriverlo nella checklist, con "elimina definitivamente il gruppo finto".

**PO-7 — D-A copre solo l'invito, non la divisione.** Copertura dei link e regali cambiano per tutti al merge, senza interruttore. *Proposta:* nella checklist dell'uscita 1, subito dopo il merge, aprire un link di gruppo e uno personale già esistenti; dirlo anche a Gate C.

## Note (3)

**PO-8** — Chi è stato segnato "Condiviso" prima dell'uscita 2 non ha copia: "Non hai ancora mandato nessun invito" lo contraddirebbe. Testo: "Gli invii fatti prima di questa funzione non si possono rivedere."

**PO-9** — In uscita 1 il Riepilogo non può contare i "da rimandare" di AC12: mostri solo quanti link sono condivisi, senza uno zero ingannevole.

**PO-10** — Copie senza scadenza: accettato, è BR12 e segue ADR-0002. La guida dica come cancellarle, cioè eliminando definitivamente le persone.

## Punti aperti dell'architetto
| Punto | Parere |
|---|---|
| D-A | D'accordo, con PO-6 e PO-7. Cambia la verifica scritta nel brief: **serve lo sviluppatore**. |
| D-B | Non com'è scritta (PO-1): **serve lo sviluppatore**. |
| D-C | Accettata, decide il product owner: segue da AC1. Il foglio dica "Gli inviti sono spenti: accendili per mandare il video." Vale anche per le email. |
| D-D | Accettata, decide il product owner: "Jolanda e Tito", nell'ordine di "Chi viene per primo"; con un solo nome, quello. |
| P2 | Accettata: più favorevole, e la conferma conta i link davvero spenti. Va completata con PO-2. |
| P3 | Accettata: un campo senza effetto confonde. |
| P4 | Accettata: l'invitato non vede mai una frase con un buco. |

## Risposte F2 (architect, 2026-12-22)
- PO-1: accettata. Adulti, bambini, neonati; ordine di scrittura conservato per le famiglie nuove, alfabetico dove non si sa; "Sposta su / giù" con una tabella di tre colonne (M1, T5). Il solo ordine non rende "Da rimandare".
- PO-2: accettata. L'invito che nasce attorno a una persona sola continua a usare il suo link (`origin_guest_id`, M1); casi pgTAP dedicati.
- PO-3: accettata: "indirizzo cambiato" in T20 e T29, "Aggiornato: " in T25 e T28.
- PO-4: accettata (T11), con un test per i due casi.
- PO-5: accettata: P5 riscritta, testo modificabile nel foglio per "Manda solo il messaggio" (T19).
- PO-6: accettata e rafforzata: dall'uscita 1 una pagina di prova pubblica con dati finti si apre anche dentro WhatsApp; gruppo finto alla prima accensione nel Release plan.
- PO-7: accettata (Critical points, D-A, Release plan).
- PO-8: accettata (T21). PO-9: accettata (T11, contatori in T21). PO-10: accettata (Documentation plan).
- D-C e D-D: spostate nelle decisioni P7 e P8.
