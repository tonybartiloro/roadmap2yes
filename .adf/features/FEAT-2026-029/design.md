# Nuova grafica: UX/UI design

Bozzetto: `mock.html` (stessa cartella). Senza parametri mostra tutto; `?v=home|periodo|nodate|oggi|old`, `&m=dark`, `&t=velluto|mediterraneo|provenza`, `&n=1` nomi lunghi, `&foto=no` immagine assente. I valori esatti sono nel suo CSS. Punto di partenza: `.adf/state/analisi-ui/`.

## 1. Uscite

| Uscita | Contenuto | Le altre pagine intanto |
|---|---|---|
| **1** | Token, caratteri, componenti di base, barra e menu, testata delle pagine, Home, Altro | Cambiano solo colori, caratteri, angoli, pulsanti e testata (§7) |
| **2** | Invitati e Soldi, avviso quando la stima supera il budget | Percorso, Scelte, Regali, Opzioni e Guida restano come dopo la 1 |
| **3** | Percorso, Data e location, Regali, Opzioni, Guida | Nessuna pagina vecchia |

Nessuna uscita richiede migrazioni o scritture sui dati salvati.

## 2. Token

### Significato dei colori
| Colore | Vuol dire | Mai usato per |
|---|---|---|
| Colore del tema (`primary`, salvia in Giardino) | si può toccare; dove siete | stati |
| Verde `yes` | sì, fatto, pagato | pulsanti |
| Vino `wine` | tocca a voi adesso, no, scaduto, oltre il budget | decorazione, pulsanti normali |
| Oro `gold` | in attesa, stimato, provvisorio | testo (per quello c'è `gold-text`) |
| Cipria `soft` | persone e novità (solo fondo) | stati |

`yes`, `wine`, `gold` sono uguali nei quattro temi. Ogni stato ha sempre anche una parola o un'icona. Rispetto al bozzetto approvato cambiano due cose, per rispettare "un colore, un significato": le categorie di spesa hanno barre di un solo colore (prima verde, vino e oro a caso) e "Manda gli inviti" è un pulsante `primary`, non vino.

### Valori
Si tengono i nomi di oggi; in `types.ts` si aggiungono `soft`, `paper` e i semantici `wineSoft`, `gold`, `goldText`, `goldSoft`. `success` = yes, `destructive` = wine, `warning` = gold-text, `accent` = gold.

| Tema | background | foreground | card | muted | muted-fg | primary | primary-fg | border | input | soft | paper |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Giardino chiaro | #F3F4EF | #1E2A23 | #FFFFFF | #E6ECE4 | #5A665E | #2F5141 | #FFFFFF | #E3E8E0 | #7A867D | #F5DEDB | #E6D7CD |
| Giardino scuro | #101612 | #F0F2EA | #1B241E | #28342C | #A2ADA4 | #A9CDB4 | #12211A | #2B372F | #76847A | #3B2429 | #1F241D |
| Velluto chiaro | #F8F3F1 | #2B1519 | #FFFFFF | #F1E4E1 | #6B5256 | #6E1F35 | #FFFFFF | #EDE0DD | #8E7276 | #F6DCD8 | #E4D8C8 |
| Velluto scuro | #170E10 | #F6E8E6 | #23171A | #332327 | #C0A6A9 | #EBA0B0 | #2E0C16 | #39282C | #8A6F73 | #42232A | #2B1B19 |
| Mediterraneo chiaro | #F1F5F6 | #13293D | #FFFFFF | #E2EBEF | #526472 | #1B5E8C | #FFFFFF | #DEE8EC | #6F8494 | #DCE9F0 | #DCDCD8 |
| Mediterraneo scuro | #0D171F | #E8F0F5 | #17242E | #223440 | #9FB4C4 | #8CC3E6 | #0A1A26 | #263843 | #6E8799 | #20394A | #1D2429 |
| Provenza chiaro | #F5F3F8 | #2A2238 | #FFFFFF | #E9E4F1 | #5F5772 | #5B4590 | #FFFFFF | #E5DFEE | #80769A | #EADFF2 | #DED4D5 |
| Provenza scuro | #14111B | #EEE9F6 | #1F1A29 | #2D2639 | #B4ABC7 | #BFADEE | #1D1230 | #322A40 | #80789A | #382B4A | #261E26 |

| Comuni | yes | wine | wine-soft | gold | gold-text | gold-soft |
|---|---|---|---|---|---|---|
| Chiaro | #2F6B4F | #8C2238 | #F7E1DE | #A67620 | #7A5200 | #F6EAD0 |
| Scuro | #8FD1AE | #F0A3AD | #3B2429 | #E2BD74 | #EBCB8B | #372F1E |

### Contrasti calcolati (il valore peggiore su tutti i fondi ammessi)
Formula WCAG di `src/themes/contrast.ts`. Fondi: background, card, muted; per foreground, muted-fg, primary e wine anche `soft`.

| Coppia | Minimo | Giard. C / S | Vell. C / S | Medit. C / S | Prov. C / S |
|---|---|---|---|---|---|
| foreground | 4,5 | 11,59 / 11,49 | 13,19 / 11,69 | 12,00 / 10,43 | 11,80 / 10,92 |
| muted-foreground | 4,5 | 4,67 / 5,59 | 5,44 / 6,15 | 4,95 / 5,61 | 5,28 / 5,94 |
| primary | 4,5 | 6,88 / 7,46 | 8,45 / 6,76 | 5,60 / 6,33 | 6,05 / 6,46 |
| testo su primary | 4,5 | 8,84 / 9,60 | 10,99 / 8,63 | 6,93 / 9,30 | 7,78 / 8,82 |
| yes | 4,5 | 5,23 / 7,35 | 5,07 / 8,43 | 5,20 / 7,28 | 5,04 / 8,21 |
| wine (anche su wine-soft) | 4,5 | 6,81 / 6,51 | 6,72 / 7,00 | 6,98 / 6,04 | 6,80 / 6,54 |
| gold-text (anche su gold-soft) | 4,5 | 5,76 / 8,31 | 5,57 / 8,46 | 5,72 / 8,23 | 5,54 / 8,46 |
| gold, solo grafica, su background e card | 3 | 3,62 / 8,92 | 3,64 / 9,73 | 3,65 / 8,85 | 3,64 / 9,50 |
| input (bordo dei campi) | 3 | 3,15 / 3,30 | 3,51 / 3,26 | 3,21 / 3,42 | 3,38 / 3,50 |

`border` e il fondo vuoto di anelli e barre sono decorativi: il numero è sempre scritto. `contrast.test.ts` prende queste coppie; `yes` non va su `soft` e `gold` non va su `muted` (non verificati).

### Caratteri
Cormorant Garamond 600 e 500 corsivo; Figtree 400 e 600. **Mai Cormorant sotto 20 px.** Cifre allineate con `font-feature-settings:"lnum" 1`, non con `font-variant-numeric`: la classe `tabular-nums` lo cancellerebbe.

| Ruolo | Telefono | Computer | Font |
|---|---|---|---|
| Conto dei giorni | 104/84 (84/70 in orizzontale) | 112-148, 4 cifre 84-116 | Cormorant 600 |
| Frase al posto del numero | 46/46 | 46-64 | Cormorant 600 |
| Numero grande (soldi, persone) | 56/52 | 56/52 | Cormorant 600 |
| Titolo di pagina (h1) | 36/40 | 44/48 | Cormorant 600 |
| Titolo in evidenza (h2) | 27/30 | 36/38 | Cormorant 600 |
| "giorni al sì" | 27/30 | 36/40 | Cormorant 500 corsivo |
| Titolo di riga o scheda (h3) | 16/24 | 16/24 | Figtree 600 |
| Testo · secondario · voci della barra | 16/24 · 14/20 · 12/16 | uguale | Figtree 400/600 |

### Forme
| | Valore |
|---|---|
| Angoli | scheda 20 (24 su computer) · campo, linguette, voce di menu 14 · piccoli 8 · barra 24 · pulsanti tondi |
| Ombre | scheda `0 1px 2px /.05, 0 8px 24px /.06`; barra `0 2px 6px /.10, 0 12px 32px /.18`. Scuro: scheda senza ombra, barra con filo `border` |
| Spazi | 4 · 8 · 12 · 16 · 24 · 32. Margine pagina 16 / 24 / 28; tra schede 12 / 14 / 16; dentro la scheda 18 / 24 |
| Bordi | nessuno sulle schede; solo campi, pulsante secondario e righe di un elenco |

## 3. Componenti

| Componente | File | Aspetto e stati |
|---|---|---|
| Pulsante | `ui/button.tsx` (cambia) | Alto 46, tondo. Principale pieno; secondario con filo `input`; leggero solo testo `primary`; elimina pieno `wine`. Hover: fondo al 90 %. Premuto: scala .98. Focus: anello 2 px `primary` staccato 2 px. Disattivo: 50 % più il motivo scritto vicino. In corso: testo "Un attimo…", larghezza ferma |
| Scheda | `ui/card.tsx` (cambia) | Senza bordo. Se si tocca è tutta un link: hover ombra più alta, focus anello |
| Campo | `ui/input`, `select` | Fondo `card`, filo `input`; errore filo `wine` + testo sotto con icona |
| Linguette | `ui/tabs.tsx` (cambia) | Un solo stile per tutte: fondo `muted`, scelta su `card` in grassetto. Sostituisce i quattro stili di oggi (uscite 2 e 3) |
| Filtro a pastiglia | nuovo `Chip` | 44 px di altezza utile; scelto pieno `primary` con segno di spunta |
| Anello | nuovo `Ring` | SVG 68 px, tratti colorati per stato, numero al centro, nome e unità sotto; tutta la scheda è un link. Zero: icona e invito ("aggiungi", "da definire"), mai "0". Etichetta letta: "Risposte: 23 sì, 5 no, 53 in attesa, su 81" |
| Barra a tratti | nuovo `StackedBar` | 14 px, tratti separati da 3 px, legenda sempre scritta. Sostituisce `BudgetBar` nella 2 |
| Riga di novità | nuovo `NoticeRow` | Cerchio `soft` con icona, titolo, dettaglio, freccia. Guasto: cerchio `wine-soft` |
| Etichetta di stato | `ui/badge` (cambia) | Punto + parola; provvisorio su `gold-soft` |
| Testata di pagina | nuovo `PageHeader` | §5 |
| Foglio, dialogo, toast | `ui/*` | Solo token: angoli 24 in alto, fondo `card` |
| Vuoto, errore | `EmptyState`, `ErrorState`, `SectionError` | Via il bordo tratteggiato; testo e azione di oggi |
| Caricamento | nuovo `Skeleton` | Blocchi `muted` con la forma finale; fermo con movimento ridotto |

## 4. Menu

| Larghezza | Cosa si vede |
|---|---|
| sotto 768 | Barra staccata dal bordo: 12 px ai lati e sotto + area sicura, alta 66, massimo 460. **Home, Percorso, Invitati, Soldi, Altro** |
| 768-1023 e telefono in orizzontale | Colonna da 84 px con le stesse 5 voci; a 390 px di altezza entrano tutte |
| da 1024 | Menu da 228 px: nomi della coppia, Home, Percorso, Invitati, Soldi, **Regali, Data e location, Opzioni**; in cima il logo (vedi "Logo e nome") |

- Voce attiva: fondo `muted`, grassetto, `aria-current="page"`. Dentro Regali o Data e location, sotto 1024 px resta accesa Altro con `aria-current="true"`.
- "Soldi" e "Data e location" sono solo i nomi: gli indirizzi restano `/budget` e `/scelte`. Cambiano anche i titoli delle pagine e i testi della guida.
- Senza permesso di lettura Invitati o Regali spariscono come oggi (`navVisibility`), anche dalla pagina Altro.

**Pagina Altro** (`/altro`): sotto 1024 px due schede grandi in alto, **Regali** ("3 da ringraziare") e **Data e location** ("3 settembre 2027, Tenuta di Castelvecchio"); poi Guida, l'elenco di oggi ed Esci. Da 1024 px le due schede non ci sono e il titolo è "Opzioni".

| Dove | Tocchi oggi | Dopo, telefono | Dopo, computer |
|---|---|---|---|
| Regali, Data e location | 1 | 2 | 1 |
| Una scelta (es. location) | 2 | 3 | 2 |
| Guida, Aspetto, altre opzioni | 2 | 2 | 2 |

Dalla Home il conto dei giorni porta a `/scelte/date` con un tocco, come "Cambia riferimento" oggi.

## 5. Testata delle pagine
`PageHeader`: titolo h1 a sinistra, a destra **Aiuto** e poi **+**. Sostituisce `AppHeader` (per il logo vedi "Logo e nome") e le testate scritte a mano.
- Aiuto: tondo 44 px, fondo `card`, `aria-label="Aiuto"`, stesse destinazioni di `HELP_PAGES`.
- "+": tondo pieno `primary`; da 768 px diventa "+ Aggiungi". Il nome letto dice cosa aggiunge ("Aggiungi un regalo"). Assente in sola lettura.
- Pagine interne: a sinistra freccia "Indietro" 44 px con il nome della sezione letto. Massimo due azioni; le altre nella pagina.
- Titolo lungo: va a capo, non si taglia. Non resta fissa allo scorrimento.

## 6. Home

### Ordine
| | Telefono | 768-1023 / orizzontale | Computer (12 colonne) |
|---|---|---|---|
| 1 | Rose, nomi, conto, data, Aiuto | metà sinistra | 7 colonne |
| 2 | Avviso email, se guasta o spenta | riga intera | riga intera, sopra |
| 3 | Da fare adesso | metà destra | 5 colonne |
| 4 | Tre anelli: Risposte, Budget, Attività | riga intera | sostituiti da Risposte, Soldi, I vostri inviti (4+4+4) |
| 5 | Una riga di novità o "Invita Tito" | riga intera | "Invita Tito" sì; le risposte sono già nel riquadro |
| 6 | Pagamenti vicini, solo se ce ne sono | riga intera | dentro Soldi |

Tra 1024 e 1199 px Risposte e Soldi prendono metà ciascuno e "I vostri inviti" non c'è. Contenuto largo al massimo 1456 px. "I vostri inviti" riusa `InviteCard` con i colori scelti dalla coppia: HTML, nessuna immagine.
Le novità di oggi restano dietro la riga ("5 novità") in un foglio; l'interruttore "Mostra anche i compiti di {partner}" passa nel foglio delle attività aperto da "Poi: …".

### Stati
| Stato | Testata | Sotto |
|---|---|---|
| Data scelta | **254** *giorni al sì* · venerdì 3 settembre 2027 | tutto |
| Manca un giorno | **1** *giorno al sì* | tutto |
| Provvisoria o periodo | **254** *giorni, se fosse* · il 3 settembre 2027 · "Data provvisoria" (periodo: "Tra maggio e giugno 2028") | tutto |
| Nessuna data | **Quando vi sposate?** · "Da qui partono tutte le scadenze." · **Scegli la data** | altro primo passo, non la data una seconda volta |
| Data provvisoria passata | **Scegliete una nuova data** · "Il 3 settembre 2027 è passato." · **Scegli la data** | tutto |
| Giorno del matrimonio | **Oggi sposi** · data | "Godetevi la giornata": ora se c'è, luogo, "74 persone vi aspettano". Niente attività, anelli, avvisi |
| Dopo | **12** *giorni da sposi* | "Da ringraziare: 3 regali" → Regali; poi solo pagamenti aperti |
| Cosa da fare | | "Da fare adesso" · titolo · dettaglio · **Fatto** e **Apri** · "Poi: …" |
| In ritardo | | etichetta "In ritardo dal 3 settembre" in `wine` con icona; non più "Hai ancora tempo per recuperare" su ogni riga |
| Decisione o pagamento | | solo **Apri**: "Fatto" vale per le attività |
| Niente di urgente | | "Per ora niente di urgente" + il prossimo passo con la sua data |
| Tutto fatto | | "Avete fatto tutto" · "20 attività su 20" · **Apri il Percorso** |
| Nessun invitato / nessun budget | | anelli "Invitati, aggiungi" e "Budget, da definire" |
| Stima oltre il budget | | anello pieno `wine`, "101%", "oltre di € 168" |
| Partner senza accesso | un solo nome se l'altro manca | riga "Invita Tito" → `/altro/invito`; mai a chi non può invitare |
| Prima visita del secondo partner | | `WelcomeCard` di oggi, prima di "Da fare adesso" |
| Email guaste / spente | | `NoticeRow` con i testi di `EmailOffBanner` e "Controlla" |
| Sola lettura | | niente **Fatto**, niente "+"; anello assente se manca il permesso di leggere, gli altri si allargano |
| Caricamento | carta del tema, nomi | scheletri con le altezze finali |
| Un blocco non si legge | | solo quel blocco mostra `SectionError` con "Riprova" |

**Fatto**: usa `setTaskStatusAction`; toast "Fatto" con **Annulla**; se fallisce torna com'era con "Non sono riuscito a salvare. Riprova." Doppio tocco: un solo invio.
**Letture nuove** (sezioni separate, sola lettura): risposte per stato e ultime 3 da `answered_at`, totale stimato con le funzioni di `domain/other-costs`, attività fatte su totale, regali da ringraziare.
**Titoli**: h1 = nomi della coppia (nascosto alla vista su computer, dove sono nel menu). Il conto è letto intero: "Mancano 254 giorni al sì, venerdì 3 settembre 2027".

### Movimento
| Dove | Cosa |
|---|---|
| Arrivo in Home | i blocchi salgono di 8 px, 500 ms, una volta per sessione |
| Anelli | si riempiono in 600 ms |
| Fatto | segno di spunta 250 ms, poi la scheda sfuma nella successiva |
| Fogli | come oggi |

Niente altro. Con movimento ridotto tutto è già al suo posto. Le rose non si muovono mai.

## 7. Le pagine non ancora rifatte
| Rischio | Rimedio nell'uscita 1 |
|---|---|
| 98 riquadri con bordo scritto a mano, in 64 file | `--border` diventa quasi uguale al fondo: il bordo sparisce senza toccare i file |
| Titoli piccoli: Cormorant rende meno di Fraunces | sostituzione meccanica di `text-[28px] leading-9` (26) e `text-[22px] leading-7` (19) con `text-page` 36/40 e `text-section` 27/30; h3 in Figtree 600 |
| Angoli e pulsanti diversi | `--radius-*` e `Button` centrali |
| Testate diverse | `PageHeader` su tutte le pagine |
| Barra più alta: 3 elementi fissi (`SelectionBar`, `MoveBar`, `ThemeGallery`) calcolano a mano lo spazio | variabile unica `--bar-space` = 66 + 12 + 12 + area sicura; usata anche da `scroll-padding-bottom` |
| Ombre e fondi letterali | controllo su ogni pagina a 320, 390, 844×390, 1280 in chiaro e scuro |

Nel bozzetto: Regali (`?v=old`).

## 8. Immagine delle rose
| | |
|---|---|
| File | 8 WebP, `public/roses/{tema}-{light,dark}.webp`, 900×664, qualità 72 |
| Peso misurato | da 18,3 a 24,0 KB ciascuno; se ne scarica uno solo |
| Origine | ultimo fotogramma della scena "Fioritura", senza testi e petali in volo. Giardino = Pesca, Velluto = Rosso, Mediterraneo = Bianco e verde, Provenza = Glicine. Lo scuro è una vera seconda ripresa su carta scura, non un velo |
| Come si fanno | una volta sola sul computer dello sviluppatore, con uno script accanto a `invite-sheet.ts`; i file entrano nel repo. **Nessun WebGL nelle pagine dell'app** |
| Uso | sfondo CSS scelto da `[data-theme][data-mode]`; `aria-hidden`, niente testo alternativo. Scuro: luminosità 80 % |
| Leggibilità | alone color `paper` dietro il testo; il testo parte sotto le rose. Peggior pixel misurato dietro i testi visibili, da 320 a 1920 px, 4 temi: **7,05:1** |
| Se non arriva | resta il fondo `paper`, stesso testo (10,6:1). Nessuno spostamento: l'altezza non dipende dall'immagine |
| Solo in Home | le altre pagine non hanno immagini |

**Peso.** Limite: 120 KB in tutto per la nuova grafica al primo accesso alla Home.
| Voce | KB |
|---|---|
| Cormorant 600 + 500 corsivo | 47,3 |
| Figtree (un file, già usato oggi) | 20,2 |
| Rose | fino a 24,0 |
| **Totale** | **91,5** (oggi 38,3 di caratteri: +53,2) |

Restano circa 28 KB per CSS e codice in più; vanno misurati sulla build con `check:fonts` e un controllo nuovo sulle immagini (massimo 30 KB l'una). I pesi dei caratteri sono quelli serviti da Google (latino).

## 9. Temi
Quattro, ognuno con le sue rose, tutti con gli stessi caratteri.

| Tema | Riceve chi oggi ha |
|---|---|
| **Giardino**: salvia e pesca (predefinito) | Giardino, Essenziale, Art déco |
| **Velluto**: bordeaux e rose rosse | Velluto, Rosa antico, Toscana, Boho, Sera, Vivace |
| **Mediterraneo**: blu e rose bianche | Mediterraneo, Amalfi |
| **Provenza**: lavanda e glicine | Provenza |

- **Il valore salvato non si tocca.** `approved.ts` traduce il vecchio nome quando lo legge: database, cookie, `x-r2y-theme`, email. Cambia solo se la coppia sceglie un tema in Aspetto. Tornando alla versione precedente ognuno ritrova il suo.
- La traduzione va fatta prima di `isApprovedThemeId`, altrimenti gli otto temi tolti cadono tutti su Giardino.
- Aspetto, per chi aveva un tema tolto: "Toscana non c'è più. Ora vedete Velluto, il più vicino: potete cambiarlo quando volete."
- Chiaro, scuro, come il dispositivo: resta per dispositivo.
- `fonts.ts` passa da 24 famiglie a 2.

**Pagine degli invitati ed email**
| | Uscita 1 |
|---|---|
| Pagina di risposta, lista nozze per gli ospiti | nuovi colori, caratteri e pulsanti; stessi testi, ordine e link. Testo 18 px. Niente rose né barra |
| Invito animato e carta ferma | invariati: hanno colori propri |
| Video ed email già mandati, "Inviti mandati" | invariati |
| Email nuove | stessa struttura, colori del nuovo Giardino per tutti, logo dal tema tradotto; sempre chiare; titoli in Georgia |
| Logo nelle email | **i 12 file `public/brand/email/logo-*.png` restano**: le email già ricevute li caricano ancora |
| Accesso, invito al partner, pagina di guasto | token del tema; `global-error.tsx` e `manifest.ts` hanno colori scritti a mano da aggiornare |

## 10. Uscite 2 e 3, in parole
**Invitati.** Testata con cerca e "+". Numero grande "81 persone", barra sì / no / in attesa con legenda che filtra. Pastiglie: Tutti, In attesa, Tavoli, Diete, Inviti. La lista comincia entro metà schermo a 390 px. Riga: iniziali sovrapposte, nome, "6 persone · Tavolo 2", stato a parole; le azioni nel foglio della riga. "Manda gli inviti" sta sopra la lista, non galleggia. Computer: elenco a sinistra, dettaglio a destra. Sala: ogni tavolo ha il nome, anche a 320 px.

**Soldi.** "Vi restano € 28.780" grande, sotto "di € 48.500 · spesa stimata € 19.720". Barra pagato / concordato / stimato / libero. Prossimo pagamento su `gold-soft`. Categorie con icona, importo e barra; quelle a zero raccolte in "5 ancora da stimare".
**Avviso oltre il budget**, primo elemento della pagina, fondo `wine-soft`: "La stima supera il budget di € 168." · **Vedi le voci più alte** · **Cambia il budget**. Al posto di "Vi restano": "Oltre il budget € 168", mai un numero negativo. Tra 95 % e 100 %, su `gold-soft`: "Siete vicini al budget: restano € 900." Se la stima è incompleta: "Stima parziale: mancano 5 voci."

**Percorso.** Linea verticale per mesi, il mese in corso aperto; in ritardo raccolte in alto una volta sola; "Fatto" sulla riga. **Data e location.** Due schede grandi con la scelta presa; confronto come oggi. **Regali.** Numero grande "Da ringraziare", poi lista con un'azione per riga. **Opzioni.** Elenco in tre gruppi: Voi, Matrimonio, Email. **Guida.** Testo largo 68 caratteri, indice a lato da 1024 px, schermate rifatte.

## 11. Accessibilità
- Bersagli ≥ 44×44, anche Aiuto, pastiglie e voci della barra; distanza ≥ 4 px.
- Tab: vai al contenuto → menu → testata → contenuto. Focus mai coperto dalla barra (`--bar-space`).
- Dopo "Fatto" il focus va al titolo della nuova attività; esito in `role="status"`, errori in `role="alert"`.
- Anelli e barre: SVG nascosto, testo vero accanto. Nessuna informazione solo nel colore.
- Zoom 200 % e testo ingrandito: gli anelli passano a una colonna sotto 280 px utili. Contrasto forzato: bordo di sistema sulle schede.
- Nomi lunghi a capo; importi con spazio unito tra € e cifra.

## 12. Domande per voi
| # | Domanda | Proposta |
|---|---|---|
| 1 | Quattro temi al posto di dodici? | Sì: Giardino, Velluto, Mediterraneo, Provenza; chi ha un altro vede il più vicino, senza cambiare la scelta salvata. |
| 2 | Nel bozzetto c'era "Ricordamelo", che oggi non esiste. Lo facciamo? | Non ora: nella prima uscita c'è "Apri"; il promemoria diventa una funzione a parte. |
| 3 | La pagina di risposta degli invitati cambia aspetto insieme all'app, anche per chi ha già il link? | Sì: stessi link, testi e risposte, solo colori e caratteri nuovi. |
| 4 | "Budget" diventa "Soldi" e "Scelte" diventa "Data e location" ovunque? | Sì, anche nei titoli e nella guida. |

## 13. Rischi
| Rischio | Cosa fare |
|---|---|
| Un tema tolto cade su Giardino, o viene riscritto | prova per tutti i 12 nomi; prova che nessuna lettura scriva `theme_id` |
| Una pagina vecchia mostra testi tagliati con i titoli più grandi | confronto prima/dopo di tutte le 25 pagine |
| "Fatto" toccato per sbaglio in Home su dati veri | Annulla nel toast, e si riapre dal Percorso |
| Home più lenta per le nuove letture | in parallelo, ognuna con errore proprio; la testata non le aspetta |
| Le rose rifatte cambiano se cambia la scena | i file sono fissi nel repo |

## 14. Verifiche visive, uscita 1
A 320, 390, 768, 844×390, 1024, 1280, 1920 px; chiaro e scuro; quattro temi; dati finti.
- [ ] Home in ogni stato di §6, anche con nomi lunghi e 1.254 giorni; nessuno scorrimento laterale.
- [ ] Barra: 5 voci, area sicura, mai sopra l'ultimo elemento né sopra il focus; in orizzontale Altro si raggiunge.
- [ ] Regali e Data e location: massimo 2 tocchi da ogni pagina; voce giusta accesa.
- [ ] Testata con Aiuto e "+" su tutte le pagine; "+" assente in sola lettura.
- [ ] Contrasto dei testi sulle rose ≥ 4,5:1 sul pixel peggiore; immagine bloccata: tutto leggibile.
- [ ] Le 25 pagine non rifatte: niente tagli, sovrapposizioni o bordi doppi; barre fisse sopra il menu.
- [ ] I 12 temi salvati mostrano il tema giusto e il valore nel database resta uguale.
- [ ] Pagina di risposta, lista nozze, email con ogni tema; un'email vecchia mostra ancora il logo.
- [ ] Movimento ridotto: niente si muove. Tastiera e axe senza errori.
- [ ] Peso al primo accesso alla Home ≤ 120 KB per la nuova grafica, misurato sulla build.

## 15. Pagine su computer
Bozzetto `mock-computer.html` (`?p=invitati|sala|soldi|percorso|data|regali|opzioni`, `&m=dark`), foglio `anteprima-computer.png`. Vale da 1024 px, per le uscite 2 e 3; completa §10. Testata con Aiuto e "+" come in §5.

| Pagina | 1024-1279 | 1280-1679 | da 1680 |
|---|---|---|---|
| Invitati | riepilogo sopra; lista + scheda 320 | scheda 380 | riepilogo · lista · scheda |
| Sala | mappa a tutta larghezza, sotto tavolo e "Da posizionare" | mappa + tavolo 330 | elenco tavoli · mappa · tavolo |
| Soldi | totale + pagamenti; categorie + categoria aperta | tre larghezze diverse, stesso ordine | totale e pagamenti · categorie · categoria |
| Percorso | linea + dettaglio | + indice dei mesi a sinistra | colonne più larghe |
| Data e location | le due scelte sopra, opzioni sotto, storico in fondo | scelte e storico a sinistra, opzioni | + storico a destra |
| Regali | numeri sopra; Lista e Ricevuti | numeri a sinistra, Lista, Ricevuti | uguale, più largo |
| Opzioni | tre gruppi (Voi, Matrimonio, Email), Guida, Info, Esci | uguale | uguale |

**Regola della selezione.** La colonna di destra mostra ciò che oggi si apre in un foglio o in un'altra pagina, con gli stessi componenti e gli stessi indirizzi (`/budget/[id]`, `/scelte/[key]`). All'apertura: prima persona, categoria con la spesa maggiore, attività più urgente, location. Riga scelta `aria-current="true"`; il focus resta sulla riga, il pannello è una regione con il nome. Moduli (Modifica, Aggiungi) e conferme restano fogli e dialoghi. Sotto 1024 non cambia nulla.

**Dove vanno le funzioni di oggi**
| Funzione | Posto su computer |
|---|---|
| Persone / Tavoli / Inviti, Elenco / Sala | linguette accanto al titolo; Inviti (Riepilogo, Aspetto, Messaggi) resta a due colonne com'è, non disegnata |
| Presenze, scadenza risposte, Per lato, Riepilogo alimentare, "di cui solo al party" | riquadro riepilogo; tavoli oltre capienza e avviso data cambiata subito sopra la lista |
| Seleziona, Eliminati di recente, Crea link per tutti, Invia i link, Scadenza | ⋯ accanto a Filtri; "Manda gli inviti" è Invia i link |
| Selezione multipla | `SelectionBar` nella colonna di destra, al posto della scheda |
| Azioni del gruppo (aggiungi, rinomina, elimina, come rispondono, dividi, nomi), Invia del gruppo | riga del gruppo |
| Tavoli, Elenco | schede in griglia (3-4 colonne) + tavolo aperto a destra |
| Tavolo: posti, cambia posto, testimoni, aggiungi, Sposta, elimina | colonna del tavolo; `MoveBar` sotto la mappa; Stampa e Mostra nomi sopra la mappa |
| Budget: Modifica, Storico, Assegnato/Previsto/Concordato/Pagato/Da pagare, Non assegnato, avvisi | riquadro del totale; avvisi (§10) primi |
| Percorso: riferimento, Cos'è?, scenari, Filtri, Miei/Tutti | barra sopra le tre colonne |
| Anteprima, email spente, data riaperta, ricalcolo | strisce a tutta larghezza sopra le colonne |
| Suggerimenti · Eliminati di recente · dettaglio attività | destra, sotto il dettaglio · sotto l'indice (sotto 1280 in fondo) · destra |
| Data aperta: Scegli, Imposta come riferimento, Anteprima, Torna automatico, Cos'è? | stesse colonne delle opzioni, scheda "La data" scelta |
| Confronta 2, confronto costi, scartate, Riapri, Altri costi, Porta/Vedi in Soldi | sopra, dentro e sotto le colonne delle opzioni; oltre 3 opzioni vanno a capo |
| Regali: interruttore e anteprima invitato; Partecipanti, Contributi, Altre azioni | colonna dei numeri; riga del regalo (⋯ = Altre azioni) |

Pastiglie di Invitati: Tutti, In attesa, Senza tavolo, Con diete, Inviti da mandare (precisa §10). In Regali resta il titolo "Lista nozze".

**Verifiche visive (uscite 2 e 3)**
- [ ] A 1024, 1280, 1440, 1920: nessuno scorrimento laterale né testo tagliato; colonne come in tabella.
- [ ] Ogni funzione della tabella è raggiungibile, anche da tastiera; sola lettura senza comandi di scrittura.
- [ ] Sala a 1024: nomi dei tavoli e posti leggibili. Stati vuoti della colonna di destra con un invito, mai bianchi.

## Logo e nome (2026-12-24, osservazione dello sviluppatore)
"il nome roadmap2yes è buttato in mezzo alla barra sinistra e abbiamo anche perso il logo per strada". Vince su ogni riga precedente che mette il logo in fondo al menu o lo toglie.
| Larghezza | Dove | Come |
|---|---|---|
| da 1024 | **in cima al menu** | `Logo` (simbolo e nome) alto 28, colore `primary`, porta alla Home; sotto un filo `border`, poi i nomi della coppia (Cormorant 23/26), poi le voci. Niente in fondo |
| 768-1023 e telefono in orizzontale | in cima alla colonna | solo il simbolo (`Mark`, 28), con nome accessibile "roadmap2yes, home"; a 390 px di altezza devono entrare ancora tutte le voci |
| sotto 768, Home | in alto a sinistra sulla testata, alla stessa altezza di Aiuto | pastiglia `card` alta 44, `Logo` 22 |
| sotto 768, altre pagine | sopra il titolo | riga alta 40-44 con `Logo` 22, senza fondo; scorre con la pagina |
Un solo logo visibile per pagina, un solo collegamento alla Home con quel nome per i lettori di schermo. Bozzetto: `mock.html`, `mock-computer.html`, foglio `logo.png`.
