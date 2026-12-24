# Pagina Inviti rifatta e "Manda una prova": design (bozzetto da approvare)

Bozzetto `mock.html` (Velluto chiaro, dati inventati). Varianti: `?msg=email`, `?send=1`, `?test=mail|video|wa|ok|ko|limit|draft`, `?v=stati|perchi|lettura`. Immagini: `computer-*.png` (1280), `telefono-*.png` (390). Regole di grafica: FEAT-2026-029. Comportamento: `docs/functional/inviti.md`. Tecnica della prova: `prova-tecnica.md`. Nel bozzetto carte e miniature sono la carta ferma vera; l'animazione resta una sola.

## 1. Struttura
1. Testata com'è (Invitati, linguette, Aiuto).
2. **Riepilogo** (scheda sottile): mandati, da mandare, da rimandare, una frase, **un solo** pulsante "Manda gli inviti". Sotto, solo se servono, gli avvisi su oro tenue, ciascuno con il suo collegamento.
3. **Matrimonio | Party**: titoli a linguetta con filo `primary`. Comandano tutto ciò che segue. Accanto, la frase sul salvataggio.
4. Computer: a sinistra le schede **Aspetto** (stile, colori), **Cosa c'è scritto** (frase, ora dell'evento, chi viene per primo), **Messaggi** (Chat | Email), poi Save the date; a destra, fissa, l'anteprima (384 px; 340 sotto 1180) con Per chi, Rivedi, A tutto schermo, **Manda una prova**.
5. Sotto 1024 px: una colonna, stesso ordine, con l'anteprima subito dopo Matrimonio | Party.

## 2. Testi e misure
| Elemento | Computer | Telefono | Carattere |
|---|---|---|---|
| Titolo di pagina | 44/48 | 36/40 | Cormorant 600 |
| Numeri del riepilogo | 34/36 | 34/36 | Cormorant 600 |
| Matrimonio, Party | 32/36 | 28/32 | Cormorant 600 |
| Titolo di scheda e del foglio | 23/28, 28/32 | uguale | Cormorant 600 |
| Etichetta di campo | 14/20 | uguale | Figtree 600, una sola per tutte |
| Testo, campi | 16/24 | uguale | Figtree 400 |
| Note, contatori, nomi di stile e colore | 14/20 `muted-foreground` | uguale | Figtree 400 (il scelto 600) |
| Pulsanti | 16 | uguale | Figtree 600, alti 44 |

Solo pesi 400 e 600. Schede: angoli 24, dentro 24 (16), tra schede 16, senza bordo. Scelta: anello 2 px `primary` staccato (niente bordi da 4 px, nessuno spostamento), più spunta o nome in grassetto. Campi tutti su `card` con filo `input`, anche le aree di testo.

## 3. Comportamenti
| Dove | Come |
|---|---|
| Manda gli inviti | Menu (sul telefono foglio dal basso): **Manda a tutti per email** (quanti hanno l'indirizzo; apre la finestra di oggi) · **In chat, uno alla volta** (va in Persone e apre "Invia i link"). Email spente o senza indirizzi: un pulsante solo "Manda in chat". Email interrotte: la prima voce è "Riprendi (46 rimasti)". Nessuno da mandare: niente pulsante |
| Messaggi | Si vede il messaggio finito (fumetto; email con mittente, oggetto, testo, pulsante). "Modifica il messaggio" apre i campi sotto. Chi può solo leggere non ha il pulsante |
| Scrivendo | "Inserisci" (Nomi, Data, Luogo, Ora, Voi, Sposi) solo sotto il campo che ha il focus. "Salva" (uno per testo, come oggi) solo se modificato; "Torna al testo predefinito" solo se il testo è diverso da quello |
| Bozze | Etichetta "Non salvato" sul campo, punto sulla linguetta Chat/Email e sull'evento. Restano cambiando evento, canale o scheda (Persone, Tavoli): vanno tenute sopra la scheda. Chiusura o ricarica: avviso del browser (`use-leave-guard`) |
| Per chi | La scelta non si perde mai. Se non viene all'evento mostrato: "Mario viene solo al party. Per il matrimonio vedete Marta, Luca, Sofia, Leo e Nina." Tornando, riappare Mario |
| A tutto schermo | Copre tutto, anche menu, barra e miniature (livello superiore del browser, già nel worktree) |
| Animazione | Una sola viva; miniature ferme. Con il foglio aperto l'anteprima si ferma (`VideoBusy`) |

## 4. Manda una prova
Foglio a destra (dal basso sul telefono). Parte da ciò che è sullo schermo, bozze comprese: miniatura, evento e nomi (cambiabili lì), stile e colori. Si sceglie **Dove**: Email (indirizzo proposto il proprio, modificabile) · Video in chat (telefono: condivisione; computer: "Scarica il video") · Copia · WhatsApp · Telegram (questi ultimi "Senza video"). Poi "Che cosa arriva" (oggetto con "[Prova]", o testo e link) e, fisso in basso: "È solo una prova. Non conta come invito mandato, nessun invitato riceve nulla e le risposte non vengono salvate." Il pulsante dice il canale. Dal foglio non si salva niente.

| Stato | Cosa si vede |
|---|---|
| Preparazione / invio | "Un attimo…" (video: "Preparo il video…" con Annulla) |
| Riuscita, email | "Prova mandata a …. Guardate anche nello spam. Il link si apre per 72 ore e dice: «È una prova: le risposte non vengono salvate.»" Pulsante secondario "Manda un'altra prova" |
| Riuscita, chat | "Ho aperto WhatsApp: la chat la scegliete voi." / "Copiato." + la frase sulle 72 ore |
| Fallita | `role="alert"`: "La prova non è partita. {motivo}. Non è cambiato niente." **Riprova** |
| Esito incerto | "Non so se è partita: guarda la casella." Nessun nuovo tentativo da solo |
| Limite 5 in 10 minuti | "5 prove in pochi minuti: aspettate un momento. Potete rimandarne una per email fra {n} minuti. In chat potete provare subito." Pulsante spento |
| Limite 20 al giorno | "Per oggi le prove per email sono finite (20). In chat potete provare ancora." |
| Email spente / non leggibili | Email spenta con il motivo e il collegamento a Opzioni; si parte su Video in chat |
| Testi non salvati | "La prova usa quello che vedete. Gli invitati ricevono quelli salvati." |
| Testo non valido o con dato mancante | Pulsante spento, stesso motivo dell'invio vero |
| Senza data | Niente email né video, con "Vai a Data e location"; restano testo e link |
| Senza nomi degli sposi | "Manda una prova" spento: "Mancano i vostri nomi." **Vai a Opzioni** |
| Senza invitati | Nomi di esempio, detto come in anteprima |

## 5. Stati della pagina
| Stato | Cosa si vede |
|---|---|
| Lettura sola | Frase "Potete vedere gli inviti, non cambiarli."; scelte spente, niente invio, prova, Salva; anteprima e Chat/Email funzionano |
| Manca data, luogo o sposi | Avviso nel riepilogo con il collegamento; nomi di esempio dichiarati sotto Per chi |
| Save the date cambiato | Avviso nel riepilogo (testo di oggi) e riga nel suo riquadro |
| Salvataggio fallito | Messaggio e "Riprova" dentro la scheda toccata |
| Conflitto con il partner | Dialogo di oggi |
| Caricamento / errore | Scheletro con la forma nuova / "Non sono riuscito a caricare gli inviti. Riprova." |
| Animazione non disponibile | Carta ferma e la frase di oggi |

## 6. Dove è finita ogni cosa di oggi
| Oggi | Ora |
|---|---|
| Riepilogo: numeri, "Vedi chi è da rimandare (n)" | Riepilogo; il numero "da rimandare" è il collegamento (nome letto per intero) |
| "Mancano…", note sul servizio email | Avvisi nel riepilogo |
| "Gli invitati vedono l'invito quando lo mandi" | Riepilogo |
| "Per provare, aggiungi un invitato finto…" | Tolta: c'è la prova. In guida la sezione "Provare con un invitato finto" si sostituisce |
| Manda a tutti / Riprendi | Menu "Manda gli inviti" |
| Save the date (voce, avvisi, errore di segno) | In fondo alla colonna, riquadro senza ombra, "Facoltativo" |
| "Le modifiche valgono subito…" | Riga accanto a Matrimonio/Party |
| Stile, colori e nota "per tutti gli inviti dell'evento" | Aspetto (la nota è detta dalla riga sotto il titolo dell'evento) |
| Frase, contatore, {vi}, errori e avvisi | Cosa c'è scritto; errore o avviso sotto il campo |
| Due ore | Si vede quella dell'evento scelto |
| Chi viene per primo | Cosa c'è scritto (vale per i due eventi) |
| Per chi, anteprima, Rivedi, A tutto schermo | Colonna destra |
| Messaggi chiusi, tre testi | Sempre visibile, Chat o Email |

## 7. Accessibilità e adattamento
- Evento, stile, colori, ordine, canale della prova: gruppi radio (frecce, un solo Tab). Chat | Email: tablist. Menu: `aria-expanded`, Esc, focus di ritorno.
- Foglio: focus al titolo, chiude con Esc, focus torna a "Manda una prova"; esiti in `role="status"`, errori in `role="alert"`; il piede fisso non copre il focus.
- "Inserisci" resta finché il focus è nel campo o nei suoi pulsanti; bersagli 44 px anche se la pastiglia ne mostra 32.
- 320 px: nessuno scorrimento laterale; Rivedi e A tutto schermo uno sotto l'altro. 1024-1179: il riepilogo va su due righe, ora e ordine su due righe.
- Nomi di sezione e `data-testid` restano ("Riepilogo", "Aspetto", "Messaggi", `invites-tab`, `invite-preview`).

## 8. Controlli visivi per l'accettazione
- [ ] A 320, 390, 768, 1024, 1280, 1920, chiaro e scuro, quattro temi: niente tagli, sovrapposizioni o testo ai bordi.
- [ ] Solo pesi 400 e 600; etichette tutte uguali; Cormorant mai sotto 20 px.
- [ ] Bordi superiori delle colonne allineati al pixel; miniature, colori e campi affiancati alti uguali.
- [ ] Un solo pulsante pieno a riposo ("Manda gli inviti"); nessun "Inserisci" né "Salva" senza focus o modifiche.
- [ ] A tutto schermo: nessuna miniatura, menu o barra sopra l'invito.
- [ ] Cambio evento, canale e scheda: bozze e "Per chi" restano.
- [ ] Tutti gli stati di §4 e §5; prova in ogni canale senza cambi a conteggi, invitati e inviti mandati.
- [ ] Tastiera e axe senza errori.

## 9. Domande per voi
| # | Domanda | Proposta |
|---|---|---|
| 1 | Un solo "Manda gli inviti" con email o chat, al posto di "Manda a tutti"? | Sì |
| 2 | Messaggi mostrati finiti, con i campi solo su "Modifica"? | Sì |
| 3 | Chi può solo leggere non manda prove? | Sì |
