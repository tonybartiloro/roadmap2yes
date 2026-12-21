# FEAT-2026-020 — F2, controllo del piano dal lato prodotto (2026-12-21)

Verdetto: **il piano rispetta i requisiti approvati**, nessuna obiezione bloccante. Tutti gli AC1-AC15 hanno almeno un task e un test. Nulla è fuori scope. Mancano i test di due regole (PO-3) e i punti critici vanno completati prima del Gate B (PO-1, PO-2).

Letti: `plan.md`, ADR-0009, `brief.md`. `design.md` è ancora la bozza F1: T10 e T11 vanno ricontrollati quando si chiude.

| ID | Gravità | Evidenza | Problema | Modifica proposta |
|---|---|---|---|---|
| PO-1 | should | "Critical points"; "Release plan" → Rollback; H1-H6; ADR "Da confermare" | Tre fatti che pesano sul Gate B stanno solo più in basso: la soluzione poggia su ipotesi non ancora provate; il recupero non si potrà provare in produzione prima di Resend; con Resend acceso, tornare alla versione precedente spegne il recupero. | Aggiungere due righe. **"Cosa non è ancora provato"**: le ipotesi H1-H6 si provano per prime, se H1-H4 falliscono ci si ferma e si torna da te; in produzione il recupero si prova solo dopo l'attivazione di Resend. **"Tornare indietro"**: oggi senza effetti; con Resend acceso il recupero via email si spegne e resta il codice temporaneo dell'altro partner. |
| PO-2 | should | "Critical points", riga servizi: "50 dell'app più al massimo 20 di recupero"; i tetti sono applicati solo nel job (`run-daily-job.ts:326`) | Inviti e notifiche di sicurezza non rientrano nei 50. Il totale non è garantito sotto 100, anche se in pratica sono pochissimi e li fa partire solo un partner. | Scrivere: "50 di promemoria e riepilogo, al massimo 20 di recupero, più i pochi inviti e avvisi che partono da un'azione vostra". Nessun tetto nuovo. |
| PO-3 | should | Test plan; B4, B5 | B4 (avviso sull'invito quando il partner è già entrato) è solo tra gli AC di T9, senza test. B5 (dominio senza `www.` accettato) non è tra i casi condivisi: un controllo troppo severo passerebbe inosservato. | B4: aggiungerla a T11 e ai test Component (partner entrato e non entrato, modulo modificabile in entrambi). B5: caso "esempio.test" accettato in `email-text-cases.ts`. |
| PO-4 | should | §2, `control_char`; P5 | Sono rifiutati anche i caratteri che invertono la direzione del testo e i surrogati spaiati, ma P5 non lo dice. Sono d'accordo: possono mascherare un testo, e chi scrive in italiano non li usa. Però un'emoji composta, che contiene un carattere invisibile, deve passare. | Registrarlo in P5. Aggiungere ai casi condivisi un'emoji composta (per esempio una famiglia) accettata e un carattere di inversione rifiutato. |
| PO-5 | should | T11 e test Component: "ripristino assente sui predefiniti; Annulla" | AC9 chiede altro: l'avviso, dato prima, che si perdono anche le modifiche non salvate; Annulla che resta almeno 8 secondi e rimette i testi salvati, non la bozza. | Aggiungere i tre casi ai test Component. |
| PO-6 | note | §5, `saveEmailText` | "Salva" senza differenze alzerebbe la versione: "Modificato da te" su un testo scritto dall'altro, e un conflitto inutile per chi sta modificando. | Se i testi normalizzati sono uguali a quelli salvati, rispondere "salvato" senza scrivere. Un caso di test. |
| PO-7 | note | Documentation plan, `promemoria-email.md` | La Guida dice ancora che il recupero lo manda il servizio di accesso e non ha il logo: la riga del piano non lo cita. | Aggiungere: "via la frase sul recupero senza logo". |

## Copertura
- **AC:** tutti coperti. AC9 in parte finché PO-5 è aperta.
- **Regole:** B1-B3, B6, B7, B10 con task e test. B8 e B9 sono rischi accettati: bastano la documentazione prevista e, per B9, l'SMTP spento nel runbook. B11 non chiede un test. B4 e B5: PO-3.
- **Fuori scope:** nulla. L'area di permesso `email_texts` serve ad AC15 e non dà nulla a `family` e `planner`.

## Conferme
- **P5:** d'accordo su entrambi i dettagli, scritti in B10 come chiarimenti. Il tab in un testo di email non ha un uso utile; un oggetto o un saluto vuoto sarebbe un'email rotta, e il predefinito segue già AC8 e AC11.
- **P7** (nessun nuovo tentativo) e **P8** (una sola PR): coerenti con AC12 e AC13, nessun effetto sui requisiti.
- **Requisiti approvati:** invariati, nessuna nuova domanda per lo sviluppatore.

## Risposte F2 (architect, 2026-12-21)
| ID | Esito | Motivo / dove |
|---|---|---|
| PO-1 | accettata | Righe "Cosa non è ancora provato" e "Tornare indietro" nei punti critici. |
| PO-2 | accettata | Riga dei servizi riscritta: inviti e avvisi non hanno un tetto. Precisato anche nell'ADR. |
| PO-3 | accettata | B4 in T11 e nei test dei componenti; "esempio.test" nei casi condivisi. |
| PO-4 | accettata | P5 aggiornata; emoji composta e carattere di inversione nei casi. |
| PO-5 | accettata | Tre casi nei test dei componenti. |
| PO-6 | accettata, estesa | Nessuna differenza, nessuna scrittura (P9). In più, Annulla si offre solo se il ripristino ha scritto: altrimenti cancellerebbe in silenzio un ripristino dell'altro. |
| PO-7 | accettata | Riga di `promemoria-email.md` nel piano della documentazione. |

Una domanda per lo sviluppatore c'è: la frase del recupero (PD-1), al Gate B.
