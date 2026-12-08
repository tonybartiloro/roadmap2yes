# FEAT-2026-009 — Controllo visivo del designer (F3, giro 1)

Verdetto: **approvato con 2 "should" e 4 "note"**, nessun bloccante. Ambiente: `next dev` su 127.0.0.1:3411 (fermato), Supabase locale, account demo del seed (`demo.a@example.test`), dati finti "Prova ...". Browser integrato; tema scuro (predefinito, tema "giardino") e chiaro (emulato) a 768 e 1280.

## Verificato
- **Barra a 7 voci** (misura con JS, etichette su una riga, nessuno scorrimento orizzontale, `scrollWidth` = larghezza): 320 px a 11 px (somma 320,0 con Figtree; con Work Sans, Inter, Bricolage, Jost, Karla, Lato, Outfit, Public Sans, Source Sans 3 senza overflow e senza a capo); 360 px a 12 px (Figtree e Work Sans); 375 px a 12 px (Figtree, Inter, Work Sans). Bersagli: altezza 56 px, larghezza minima 44 px. "Regali" attiva con barra sopra; tra Invitati e Opzioni. Rail a 768 (icone con etichetta) e a 1280.
- **Lista nozze** a 360 (schede Lista/Ricevuti, riquadri 2 x 2, sheet dal basso), a 768 (schede, pannello laterale) e a 1280 (due colonne, riquadri in riga). Bersagli dei pulsanti 44 px a 360.
- **Riepilogo**: "Da ringraziare" apre la scheda Ricevuti con il filtro attivo e il focus sul titolo "Ricevuti" (H2, `tabindex=-1`).
- **Vuoto totale** (1280 px): testo introduttivo, "Lista vuota" e "Ricevuti vuoto" come da design.
- **Regalo**: nuovo, Promesso (dialogo piccolo, Invio salva, toast, focus su "Altre azioni"), "Segna ricevuto".
- **Quota**: con obiettivo (40%, barra, `role=progressbar`), oltre l'obiettivo ("Obiettivo raggiunto · € 3.700 di € 3.000", 123%, `aria-valuenow` 100), senza obiettivo ("€ 80 raccolti", niente barra), **obiettivo 0 (P8)**: "€ 50 raccolti", niente barra né percentuale, non conta in "senza prezzo" (riepilogo "1 senza prezzo" = solo la quota senza obiettivo). Contributi apribili con da chi, importo, data.
- **Ricevuto**: foglio con voce preselezionata per la Quota, importo obbligatorio ("Per una quota serve l'importo."), "Fuori lista" con campo "Cosa", toast "Segnato come ricevuto" + "Vedi".
- **Ringraziato** in un tocco: toast "Ringraziato il 8 dic 2026" con "Cambia data" e "Annulla"; Annulla ripristina e il focus torna alla riga; `ThankDateDialog` si apre con la data selezionata e si chiude con Esc.
- **Eliminare**: voce con ricevuti, dialogo "Eliminare «Prova Viaggio»? Il regalo ricevuto resta, come fuori lista." (Annulla / Elimina), toast "Voce eliminata" con Annulla; Annulla ripristina la voce e il collegamento del ricevuto.
- **Errori per campo**: tipo, nome, "Da chi", "Cosa", importo; riepilogo "Controlla i campi segnati..." con focus sul primo; nome oltre 80 = "Il nome può avere al massimo 80 caratteri.".
- **Aiuto** apre `/guida/lista-nozze` e la pagina si rende (un H1, testo coerente con la schermata; nell'elenco "Opzioni" resta attiva, come le altre guide).
- Tema chiaro e scuro a 1280 (due colonne) e chiaro a 768: leggibili, nessun importo troncato.

## Findings
- **DESV-1 (should)** `src/features/gifts/ReceivedPanel.tsx` (filtro "Da ringraziare (N)"): `aria-pressed` cambia ma l'aspetto no (misurato: stesso sfondo, colore, bordo e peso in vero e in falso; dopo il salto dal riepilogo il filtro è attivo ma sembra spento). Proposta: stato attivo con `bg-primary text-primary-foreground` o bordo `border-primary` + icona di spunta, come gli altri interruttori di Invitati.
- **DESV-2 (should)** schede mobile (`GiftsScreen.tsx`): la scheda attiva è solo un riquadro più scuro/chiaro; il design chiede grassetto + barra come la barra di navigazione. Contrasto tra attiva e non attiva basso nel tema scuro. Proposta: `font-semibold` e sottolineatura `border-b-2 border-primary` sull'attiva.
- **DESV-3 (note)** `ItemRow.tsx` riga 100-101: una Quota con obiettivo 0 mostra "Quota · € 0" in testa, mentre P8 la tratta come "nessun obiettivo". Proposta: mostrare l'importo solo se > 0 per le Quote (così coincide con "Quota" senza obiettivo).
- **DESV-4 (note)** `ReceivedSheet.tsx` riga 176-177: "Da chi" e "Cosa" oltre il limite danno il messaggio di campo vuoto ("Scrivi da chi arriva il regalo."), non quello di lunghezza (`giverLong`, `whatLong` esistono in `schemas.ts`). Con `maxLength` sul campo l'utente non ci arriva digitando; resta per incolla programmatico. Stesso per il link oltre 2.000 in `ItemSheet.tsx` riga 58: dice "inizia con http://". Proposta: messaggi di lunghezza separati, ora nel design (riga "Campi: troppo lunghi").
- **DESV-5 (note)** foglio dal basso a 360 px: il titolo ha il rientro di 24 px, i campi di 40 px (disallineati a sinistra); a 1280 px sono allineati. Proposta: stesso padding orizzontale per intestazione e modulo.
- **DESV-6 (note)** il pulsante "Aiuto" del foglio e le uscite con Esc rimandano il focus al pulsante che ha aperto il foglio (corretto); nessun problema, ma il toast "Segnato come ricevuto" a 360 px copre l'ultima riga visibile finché dura (8 s). Accettabile; se il QA lo segnala, alzarlo sopra la barra di 8 px.

## Non verificato (e perché)
- Sola lettura, limiti 200 / 1.000, `not_migrated`, `error.tsx`: servono un altro ruolo, 200 voci o uno schema vecchio; coperti dai test unit/e2e, non da me.
- Errori di database (`item_deleted`, `kind_locked`, `item_already_received`, `23514`, 42501, `not_found`) e il dialogo di conflitto con i valori leggibili: richiedono due contesti o righe modificate fuori dall'interfaccia.
- "Togli promesso", "Togli ringraziato", eliminazione di un ricevuto, "Mostra altri 20" e "Hai ringraziato tutti".
- Stato vuoto a 320 px; axe e i 12 temi (solo le misure della barra con 10 font); layout a 1023 / 1024 px esatti.

## Responses
| ID | Response |
|---|---|
| DESV-1 | Fixed: `aria-pressed:` classes on the filter (primary border/background, bold). Test asserts the classes. |
| DESV-2 | Fixed in `GiftsScreen` className only (bold + `border-b-2 border-primary`, inactive regular); shared `ui/tabs` untouched. |
| DESV-3 | Fixed in `ItemRow`: no amount in the header for a Quota with goal 0. Test added. |
| DESV-4 | Fixed: `MESSAGES.urlLong` in `schemas.ts`; both sheets use the length messages. `schemas.test.ts` added. |
| DESV-5 | Fixed: removed the extra `px-4` on the form in both sheets (content already has `p-6`). |
| DESV-6 | Accepted, no change. |

## Re-check (designer, 2026-12-08, 360 px, light and dark, dev server stopped)
| ID | Status | Evidence |
|---|---|---|
| DESV-1 | Closed | Filter on: primary background, bold 700; off: card background, 600 (measured in both themes). |
| DESV-2 | Closed | Active tab bold 700 with 2 px primary bottom bar; inactive 400 (screenshots in both themes). |
| DESV-3 | Closed | "Prova Zero" header shows only "Quota"; "€ 50 raccolti", no bar. |
| DESV-4 | Closed | Giver 121 and what 81: length messages (120, 80); link over 2000: "Il link può avere al massimo 2.000 caratteri." |
| DESV-5 | Closed | Title and fields both at x = 24 px in both sheets. |
| DESV-6 | Accepted | No change. |
