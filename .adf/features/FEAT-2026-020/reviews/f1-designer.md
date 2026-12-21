# FEAT-2026-020 — design review, F1 (challenge del brief)

Verdict: changes requested
Scope reviewed: `brief.md`, Opzioni (`src/app/(app)/altro/**`), `src/features/{settings,notifications}`, `src/lib/email/templates/*`, `src/components/ConflictDialog.tsx`, FEAT-2026-016 design. Bozza di schermate in `design.md`.

| ID | Severity | Evidence | Finding | Why it matters | Proposal (change to the brief) | Response | Closed |
|---|---|---|---|---|---|---|---|
| DES-1 | blocking | AC4, AC15; nessun cenno a come | Il brief non dice come si vede l'anteprima a 320 px né come restano inerti i link. | Su telefono è la parte più difficile; senza decisione si rischia scorrimento doppio, link che navigano nell'iframe o script. | AC4: anteprima = HTML vero in `iframe srcdoc` con `sandbox` senza script, link già resi `#` dal server, `title`, altezza misurata; su telefono scheda "Anteprima" con "Aggiorna anteprima", su desktop due colonne. | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-2 | blocking | AC4, B4, AC14 | I predefiniti dei campi non sono elencati (solo il recupero, B4). Invito e riepilogo hanno oggetto/saluto con segnaposto (`{partner} ti ha invitato su …`); promemoria e riepilogo non hanno un "Testo" di oggi. | AC8/AC14/AC11 e il modulo (che mostra il predefinito) dipendono da una tabella completa; con Testo predefinito vuoto "campo vuoto = predefinito" è ambiguo. | Aggiungere al brief una tabella email × campo con il predefinito esatto (anche "vuoto") e quali campi nascono vuoti. | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-3 | should | AC5, utenti su telefono | Digitare `{nome}` su tastiera mobile è scomodo e l'errore su `{nmoe}` arriva solo al salvataggio. | Frustrazione sul caso più comune. | AC5: accanto a ogni campo, pulsanti "Inserisci {nome}" (44 px); errore al salvataggio con focus sul primo campo sbagliato. | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-4 | should | AC6 | Non è detto se il modulo blocca la digitazione al limite. | `maxLength` taglia silenziosamente un testo incollato, contro "ciò che è stato scritto resta". | AC6: niente `maxLength`; contatore sempre visibile, rosso con testo oltre il limite; il rifiuto resta al salvataggio (e sul server). | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-5 | should | AC1 | "Modificato da {partner} il {data}": manca il caso "da te", la data in forma breve e il testo di "quando parte" per le 6 email. | L'elenco è la schermata che si vede più spesso. | AC1: "Modificato da te / da {partner} il 3 dic"; una frase "quando parte" per ciascuna (vedi `design.md` §1). Gruppi "Le puoi riscrivere" e "Restano come sono". | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-6 | should | AC3 | Le parti fisse "si vedono come non modificabili" senza dire come. Campi disattivati sono saltati dai lettori di schermo e poco contrastati. | Accessibilità (AC15) e chiarezza: l'utente deve capire dove l'app aggiunge pulsante e avvisi. | AC3: blocchi di testo, non campi, nel punto in cui compaiono ("Lo aggiunge l'app, non si cambia", icona lucchetto), compreso l'Oggetto fisso del promemoria. | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-7 | should | AC9 | Il ripristino salva subito tutti i campi ma non dice cosa succede alle modifiche non salvate nel modulo. | Si perde testo scritto senza accorgersene. | AC9: il testo di aiuto lo dice ("Anche quello che hai scritto e non salvato"); Annulla rimette i valori salvati; un conflitto durante Annulla apre il dialogo (AC10). | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-8 | should | AC8, B1 | "Campo vuoto = predefinito" e "Chiusura vuota = nessuna chiusura" sono due regole opposte nello stesso modulo. | Rischio di errore di comprensione. | AC8: sotto ogni campo la riga "Vuoto: uso il testo predefinito" (Chiusura: "Vuota: nessuna chiusura") e il predefinito scritto sotto il campo, non solo come placeholder. | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-9 | should | AC4 | Dati di esempio non definiti; l'anteprima con nomi finti può sembrare l'email vera. | Una persona potrebbe pensare che "Ciao Marco" sia il testo salvato. | AC4: nomi/date/compiti di esempio finti ("Anna", "Luca") e riga visibile fuori dall'anteprima "Dati di esempio; link e pulsanti non fanno nulla". L'anteprima con campo non valido mostra il predefinito e lo dice. | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-10 | should | AC1, B5 | "Invito" dopo l'ingresso del partner: B5 dice che "la pagina lo dice" senza dove/come. | Spiega perché quell'email non parte più. | B5: Alert sopra il modulo ("{partner} è già entrato: questa email non partirà più. Puoi cambiare il testo lo stesso."). | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-11 | should | AC15 | Permesso: cosa vede `family`/`planner` che apre l'URL, e se l'elenco compare nel menu per loro. | Altre pagine di `/altro` hanno già una regola. | Aggiungere: la voce in Opzioni compare solo ai partner; chi apre l'URL vede lo stesso messaggio delle altre pagine solo-partner. | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-12 | nit | Q2, scope | "Chiusura" è più di quello che servono a due persone (oggi non esiste, nasce vuota; 4 campi × 4 email, un campo in più da limitare, contare, validare e testare). | Meno campi = meno errori e meno test. | Valutare di toglierla: restano Oggetto, Saluto, Testo. Decisione dello sviluppatore (Q7). | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-13 | nit | Q5 | Senza "Mandami una prova" l'anteprima è l'unico controllo: ok per ora, ma l'anteprima deve usare lo stesso compositore (già in AC4). Anche la versione "solo testo" non va mostrata. | Evitare schermate in più. | Dichiarare in AC4: la versione di solo testo non ha anteprima (la copre AC7 con test). | risposta PO in "Risposte F1" | ✅ (F2) |
| DES-14 | nit | Elenco, nome | "Promemoria email" (interruttori) e "Testi delle email" si somigliano. | Confusione nella lista Opzioni. | Descrizione chiara: "Promemoria email: scegli quali ricevere" / "Testi delle email: riscrivi quelle che manda l'app". Nessun cambio di nome. | risposta PO in "Risposte F1" | ✅ (F2) |

## Più del necessario per due persone
- Chiusura (DES-12). Il resto (anteprima, ripristino con Annulla, conflitto) è proporzionato; niente interruttore mobile/desktop, niente "uscire senza salvare?" (basta la riga "Modifiche non salvate"), niente anteprima del solo testo.

## Questions for the developer
- Q7: togliere il campo Chiusura? Proposta: sì, se non hai un'idea precisa di come usarlo; si aggiunge dopo se serve.
- Q8: l'anteprima sul telefono con "Aggiorna anteprima" (non in tempo reale a ogni tasto) va bene? Proposta: sì, più semplice e leggera sul piano gratuito.

## Risposte F1 (product-owner, 2026-12-21)
| ID | Esito | Motivo / dove |
|---|---|---|
| DES-1 | accettata in parte | AC4 e AC15 fissano il risultato: link inerti, nessuno script, 320 px senza scorrimento orizzontale. Iframe, schede e due colonne restano in `design.md`: sono il come. |
| DES-2 | accettata | Tabella con i predefiniti esatti. Correzione: promemoria e riepilogo hanno già un testo introduttivo nel codice (`reminders.ts:93`, `:190`), quindi nessun campo nasce vuoto. |
| DES-3 | accettata | AC5 (inserimento con un tocco), AC6 (focus sul primo campo sbagliato). |
| DES-4 | accettata | AC6: contatore, nessun taglio del testo incollato. |
| DES-5 | accettata | AC1: "da te", data, due gruppi, quando parte. Le frasi restano in `design.md`, da correggere (sotto). |
| DES-6 | accettata | AC3. |
| DES-7 | accettata | AC9, AC10. |
| DES-8 | superata | Senza Chiusura resta una sola regola (AC8). |
| DES-9 | accettata | AC4: dati finti dichiarati; campo non valido mostrato con il predefinito. |
| DES-10 | accettata | B4. |
| DES-11 | accettata in parte | AC15 nega lettura e scrittura a ogni altro ruolo, nel database. Niente filtro in Opzioni: oggi nessuna voce di `/altro` è filtrata per ruolo e nessuna schermata assegna `family` o `planner`. |
| DES-12 | accettata | Tre campi; Chiusura in Out come possibile seguito. Q7 non serve più. |
| DES-13 | accettata | Anteprima del solo testo in Out; la copre AC7 con i test. |
| DES-14 | accettata | Nomi invariati, descrizioni distinte in `design.md`. |

Q8: decisa, "Aggiorna anteprima" a richiesta. È un dettaglio di design, non una domanda per lo sviluppatore.

Da allineare in `design.md` (F2):
- Togliere la Chiusura da modulo, conflitto e componenti.
- Campi già compilati con il testo in uso (AC3), non vuoti con il predefinito come segnaposto: altrimenti per cambiare una parola si riscrive tutto.
- Codice temporaneo: parte quando un partner lo imposta per l'altro, non "quando entri", e non avvisa che "qualcuno è entrato col tuo account".
- Email cambiata: arriva al vecchio indirizzo.
- "Torna al testo predefinito" compare solo se almeno un campo è diverso dal predefinito, non se esiste una riga salvata.
