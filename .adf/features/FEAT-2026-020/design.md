# FEAT-2026-020 — Design (F2, finale)

Riferimenti: `brief.md` (AC/B, non ripetuti); `plan.md` §5; obiezioni `reviews/f1-designer.md` (DES-1..14, chiuse) e `reviews/f2-designer.md` (PD-1..). Casa: FEAT-2026-016. Mobile-first 360 px (regge da 320), 12 temi, shadcn/ui, tono informale "tu", solo token dei temi. Dati finti: "Anna" (chi riceve), "Luca" (l'altro partner), `@example.test`.

## 1. Schermate

### 1.1 Voce in Opzioni
`src/app/(app)/altro/page.tsx`, array `LINKS`, subito dopo "Promemoria email": icona `Mail`, `/altro/testi-email`, "Testi delle email", "Riscrivi le email che manda l'app." (Promemoria email resta "Scegli quali email ricevere."). Nessun filtro per ruolo (risposta DES-11).

### 1.2 Elenco `/altro/testi-email`
`h1` "Testi delle email". Poi, in ordine: avviso schema vecchio (1.6) o avviso email spente, gruppo "Le puoi riscrivere" (4 righe), gruppo "Restano come sono" (2 righe, `h2` di ogni gruppo). Riga = stile di `/altro` (`min-h-14`, titolo, descrizione, `ChevronRight`), un solo link; stato come testo sotto la descrizione: `Badge` "Predefinito" oppure "Modificato da te il 3 dic" / "Modificato da {partner} il 3 dic" (data breve `d MMM`, mai solo colore).

| Email | Slug | Quando parte (descrizione) |
|---|---|---|
| Invito al partner | `invito` | Quando inviti il partner o rimandi l'invito. |
| Promemoria | `promemoria` | 7 giorni prima di una scadenza e il giorno stesso. |
| Riepilogo del lunedì | `riepilogo` | Ogni lunedì, se c'è qualcosa da dire. |
| Recupero del codice | `recupero-codice` | Quando qualcuno tocca "Hai dimenticato il codice?". |
| Codice temporaneo | `codice-temporaneo` | Quando un partner imposta un codice temporaneo per l'altro. Arriva a chi lo riceve. |
| Email di accesso cambiata | `email-cambiata` | Quando un partner cambia l'email con cui entra. Arriva al vecchio indirizzo. |

Avviso email spente (`Alert` + `MailX`, `role="status"`, come `src/app/(app)/altro/promemoria/page.tsx`): titolo "Le email sono spente" · "Puoi preparare i testi adesso: serviranno quando le email si accenderanno." Sulle pagine di modulo e anteprima lo stesso avviso, più corto, senza titolo.

### 1.3 Pagina di una email modificabile `/altro/testi-email/[email]`
Slug sconosciuto → `notFound()`. Ordine: link "← Testi delle email" · `h1` nome email · avvisi · **`Tabs` "Testo" | "Anteprima"** (ovunque, anche su desktop: un solo layout, `max-w-xl` come le altre pagine `/altro`; cambia la mia bozza F1 con le due colonne). Lo stato del modulo vive sopra le schede (`EmailTextForm`): cambiare scheda non perde nulla.

Avviso invito già usato (B4, solo `invito` e `partnerJoined`): `Alert` "{partner} è già entrato: questa email non partirà più. Puoi cambiare il testo lo stesso."

Scheda "Testo" (campi **precompilati** con il testo in uso, AC3):
```
Oggetto           (input, riga unica)           12/100
 Puoi usare: [Inserisci {nome}] [Inserisci {partner}]
Saluto            (input, riga unica)            9/80
 Puoi usare: [{nome}]
Testo             (textarea, 6 righe)          143/1000
 Puoi usare: [{nome}] [{partner}]
┌ 🔒 Lo aggiunge l'app, non si cambia ──────────┐  bg-muted, testo semplice
│ Pulsante «Entra nello spazio» e il suo link.  │
│ «Il link vale 7 giorni (fino al …) …»         │
│ «Se non te l'aspettavi, ignora …»             │
│ Piè di pagina: «Questa email non si può …»    │
└───────────────────────────────────────────────┘
Modifiche non salvate                     [Salva]
Torna al testo predefinito  (solo se serve)
 Rimette i testi di partenza di questa email, anche quello che hai scritto
 e non salvato. Hai 10 secondi per annullare.
```
- Posizione dei blocchi fissi: dove l'app li mette nell'email (invito: dopo il Testo; recupero: dopo il Testo; promemoria e riepilogo: "Elenco dei compiti …" e il resto dopo il Testo; Oggetto del promemoria: riga fissa in testa, "Oggetto: lo scrive l'app e dice quali compiti scadono"). Intestazione del blocco `<p class="font-semibold">` con icona `Lock` `aria-hidden`; frasi fisse tra «virgolette».
- Testo fisso per email (da `brief.md` "Parti fisse"); le frasi con date mostrano "…" al posto della data.
- Oggetto e Saluto: `<input type="text">` riga unica (gli a capo incollati diventano spazi dal browser: se arrivano al server valgono `multi_line`). Testo: textarea di `src/features/decisions/form-bits.tsx` (nessun `ui/textarea`; non crearne un terzo).
- Nessun `maxLength`. Contatore `n/limite` in caratteri Unicode del testo normalizzato (`normalizeText` + code point, come il server), in `text-muted-foreground`; oltre il limite `text-destructive` con icona `AlertCircle` e testo "{n} caratteri di troppo". Il contatore è nel `aria-describedby`; `aria-live="polite"` solo quando si supera o si rientra nel limite, mai a ogni tasto.
- Segnaposto: riga "Puoi usare" + un pulsante per segnaposto ammesso (`Button` outline `size` 44 px, nome accessibile "Inserisci {nome} in {Campo}") che inserisce alla posizione del cursore (o in fondo se il campo non ha avuto il focus) e rimette il focus nel campo. Il pulsante non è in ordine di tabulazione prima del campo: viene dopo.
- Campo svuotato (o solo spazi): aiuto sotto il campo, appena vuoto: "Vuoto: userò il testo predefinito." Dopo il salvataggio il campo mostra di nuovo il predefinito (AC8).
- Modifiche non salvate: riga di testo accanto a Salva (`role` nessuno); niente dialog all'uscita.
- Salva: durante il salvataggio `aria-disabled`, "Salvo…" con `Loader2` `aria-hidden` (`motion-reduce:animate-none`). Successo: toast Sonner "Testo salvato." Se nulla è cambiato: "Non c'è nulla da salvare." (toast, nessuna richiesta).

### 1.4 Errori di campo (AC5, AC6)
Al salvataggio rifiutato (server `invalid[]` con `{campo, motivo, token?}`, o controllo locale prima dell'invio con lo stesso `checkText`): messaggio sotto ogni campo sbagliato, `role` nessuno, collegato con `aria-describedby`, campo `aria-invalid="true"`, testo scritto intatto, **focus sul primo campo sbagliato**. In cima al modulo un solo `Alert` `role="alert"`: "Controlla {n} campo/campi: non ho salvato niente." (`n` = 1 → "Controlla 1 campo"). Un messaggio per campo (il primo motivo, come il server).

| Motivo | Messaggio (campo: {Campo}) |
|---|---|
| `too_long` | "{n} caratteri di troppo: il massimo è {max}." (n = 1: "1 carattere di troppo: …") |
| `multi_line` | "Qui va una riga sola: togli gli a capo." |
| `control_char` | "C'è un carattere che non si può usare, forse arrivato da un copia e incolla. Cancella e riscrivi quella parte." |
| `web_address` | "Qui non si possono scrivere indirizzi web (niente «://» né «www.»). Toglilo." |
| `unknown_placeholder` | "«{token}» non si può usare in questa email. Puoi usare: {nome}, {partner}." Con un solo ammesso: "Puoi usare solo {nome}." Il token è troncato a 30 caratteri con «…». |
| `not_editable` | "Questo campo non si può cambiare." (non raggiungibile dal modulo: solo rete) |

Errori non di campo (toast `role="alert"` di Sonner, come `PreferenceSwitches`): permesso negato in salvataggio "Non hai il permesso di cambiare questi testi."; errore rete o 5xx "Non sono riuscito a salvare. Riprova tra un attimo." (il testo resta); schema vecchio (1.6).

### 1.5 Anteprima (scheda "Anteprima")
`EmailPreview` si carica quando la scheda si apre e al tocco di **"Aggiorna anteprima"** (nessun tempo reale). Dall'alto: riga fuori dall'iframe "**Oggetto:** {oggetto composto}" · nota "Nomi, date e compiti di esempio (Anna, Luca). Link e pulsanti qui non portano da nessuna parte." · pulsante Aggiorna · iframe.
- `<iframe srcdoc sandbox="allow-same-origin" title="Anteprima: {nome email}" class="w-full border rounded-lg bg-card">`, altezza = altezza del contenuto (misurata con `ResizeObserver` su `contentDocument`; minimo 320 px) così non c'è un secondo scorrimento; nessun `tabIndex`. I `<a>` senza `href` non sono né cliccabili né focalizzabili.
- Un solo `role="status"` sempre montato sopra l'iframe, con: "Preparo l'anteprima…" (caricamento, iframe in `aria-busy`), "Anteprima aggiornata." o l'errore.
- **Campo non valido (AC4):** l'anteprima mostra il predefinito di quel campo e un `Alert` sopra l'iframe: "Nell'anteprima ho usato il testo predefinito per: {Oggetto, Saluto}. Controlla quei campi nella scheda Testo." (con link-pulsante "Vai ai campi" che apre la scheda e mette il focus sul primo). Nello stesso momento il modulo mostra sotto quei campi il messaggio di 1.4.
- **Sessione scaduta** (`{ok:false, reason:"session"}`): `Alert` `role="alert"` "La sessione è scaduta. Apri «Accesso» in un'altra scheda (link) e poi tocca Aggiorna: quello che hai scritto qui non si perde." con link `/accesso` `target="_blank"` + testo nascosto "(si apre in una nuova scheda)". Vale anche per Salva (stessa frase dopo `SESSION_EXPIRED`).
- **Errore** (rete, 5xx): `Alert` "Non sono riuscito a preparare l'anteprima. Riprova." con "Aggiorna anteprima"; l'ultima anteprima buona resta sotto, ben leggibile (nessuna opacità), con la nota "Anteprima precedente".
- **Logo (B11)** non caricato: l'`alt` del logo mostra "roadmap2yes"; nessun messaggio.
- Con email spente: nessuna differenza.

### 1.6 Schema vecchio (`ready: false`)
Elenco: tutte le righe "Predefinito" e sopra `Alert` `role="status"`: "Il salvataggio dei testi non è ancora disponibile: puoi vedere le email e l'anteprima, ma non salvare. Riprova tra un po'." Modulo: campi con i predefiniti, modificabili (servono all'anteprima), **Salva** `aria-disabled="true"` con `aria-describedby` → "Il salvataggio non è ancora disponibile." (testo visibile accanto, non attenuato). Nessun "Torna al testo predefinito", nessun avviso "Modifiche non salvate".

### 1.7 Permesso negato (`allowed: false`)
Come `src/app/(app)/regali/page.tsx` (`data-testid="gifts-invite-only"`): `h1` "Questo spazio è su invito" + "Non hai accesso ai testi delle email. Solo i due partner possono vederli e cambiarli." Senza elenco né link alle email. `data-testid="email-texts-invite-only"`. Nessuna redirect.

### 1.8 Email di sicurezza (sola anteprima)
Stesso involucro, **senza tabs né modulo**. Ordine: link indietro · `h1` · `Alert` informativo con icona `Info` con il motivo · anteprima (1.5, senza `getDraft`).
- Codice temporaneo: "Questa email non si può riscrivere. Arriva a chi riceve un codice temporaneo e lo avvisa che il suo accesso è stato cambiato. Se si potesse svuotare, chi entra con l'account di un partner potrebbe nascondere proprio l'avviso." · Esempio: "Anna" riceve, "Luca" ha impostato il codice.
- Email cambiata: "Questa email non si può riscrivere. Arriva al vecchio indirizzo e lo avvisa che l'email di accesso è stata cambiata. Se si potesse svuotare, chi cambia l'email potrebbe nascondere l'avviso a chi la usava prima."
- Entrambe partono solo con le email accese. Nell'avviso: nessun link "Modifica".

### 1.9 Ripristino e Annulla (AC9)
- Il pulsante **compare solo se i testi salvati hanno almeno un campo diverso dal predefinito** (= `modified` dell'elenco). Con solo bozza diversa e nulla di salvato: non compare (per tornare indietro basta riscrivere).
- Tocco → subito ripristina e salva i 3 campi, il modulo mostra i predefiniti, toast "Testo predefinito ripristinato." con **"Annulla"** `UNDO_TOAST_MS` (10 s, `src/features/timeline/copy.ts`). L'aiuto sotto il pulsante lo dice prima (copia in 1.3). Nessun dialog di conferma (l'Annulla basta, come in `/regali`).
- Annulla rimette i **testi salvati prima** (non la bozza non salvata) e il toast "Testi rimessi com'erano." Se nel frattempo l'altro ha salvato: conflitto (1.10). Dopo il ripristino il pulsante sparisce.

### 1.10 Conflitto (AC10)
`src/components/ConflictDialog.tsx` + `src/features/email-texts/field-labels.ts` (`subject: "Oggetto"`, `greeting: "Saluto"`, `body: "Testo"`). I valori mostrati sono i testi **risolti** (mai "—": se un lato è predefinito si legge il predefinito). Titolo di `ConflictDialog`: "{partner} ha modificato questo elemento {n} fa" (invariato). Vale al primo salvataggio, nel ripristino e in Annulla; "Salva comunque" riprova con la versione attuale. **"Annulla" del dialogo**: il modulo ricarica la versione dell'altro e sotto il modulo compare `<details>` "La tua bozza (puoi copiarla)" con Oggetto, Saluto e Testo in textarea `readOnly` (`aria-label` "Tua bozza: {Campo}") finché non salvi o ricarichi.
**A 320 px:** la tabella a 3 colonne di `ConflictDialog` con 1000 caratteri è illeggibile. Si aggiunge a `ConflictDialog` una prop opzionale `layout?: "table" | "stacked"` (default `table`, gli altri usi non cambiano); con `stacked` ogni campo è una sezione: `h3` etichetta, poi due blocchi con titolo piccolo "Tu" / "{partner}" in `whitespace-pre-line break-words`. T11 la usa e ne possiede la modifica. Il contenuto del dialogo scorre dentro il dialogo (`max-h-[85dvh] overflow-y-auto` da verificare in `src/components/ui/alert-dialog.tsx`), mai la pagina.

## 2. Stati
| Schermata | Caricamento | Vuoto | Errore | Successo | Permesso negato |
|---|---|---|---|---|---|
| Elenco | `loading.tsx` (modello `altro/promemoria/loading.tsx`) | n/a (6 righe fisse) | `error.tsx` con `ErrorState`; schema vecchio 1.6 | righe con stato | 1.7 |
| Modulo | server-render + `loading.tsx` | campo vuoto = aiuto "Vuoto: userò il predefinito" | 1.4 e toast | toast "Testo salvato." | 1.7 |
| Anteprima | 1.5 | n/a | 1.5 | "Anteprima aggiornata." | 1.7; sessione scaduta 1.5 |
| Sicurezza | come anteprima | n/a | come anteprima | — | 1.7 |

## 3. Componenti
| Serve | Riuso | Nuovo (task) |
|---|---|---|
| Riga e gruppi dell'elenco | struttura di `src/app/(app)/altro/page.tsx` | `EmailTextsList.tsx` (T10) |
| Avvisi | `src/components/ui/alert.tsx`, `MailX`/`Info` | no |
| Stato | `src/components/ui/badge.tsx` | no |
| Schede | `src/components/ui/tabs.tsx` | no |
| Campi | `label.tsx`, `input.tsx`, textarea di `features/decisions/form-bits.tsx` | `FieldWithCounter.tsx` (T11): etichetta, controllo, contatore, "Puoi usare", aiuto, errore |
| Blocco fisso | — | dentro `EmailTextForm.tsx` (T11), dati in `copy.ts` (T9) |
| Anteprima | — | `EmailPreview.tsx` (T10): `{ kind, getDraft?: () => Draft, onResult?: (r: PreviewResult) => void }`; con `getDraft` assente usa solo il predefinito/di esempio (email di sicurezza) |
| Sicurezza | — | `SecurityEmailView.tsx` (T10) |
| Conflitto | `src/components/ConflictDialog.tsx` + `layout="stacked"` | modifica (T11) |
| Annulla | Sonner + `UNDO_TOAST_MS` | no |
| Permesso | idea di `regali/page.tsx` | pannello in `[email]/page.tsx` e `page.tsx` |

Confine T10/T11: T11 possiede lo stato del modulo, le tabs e i messaggi 1.3-1.4, 1.9-1.10; T10 possiede `EmailPreview`, `SecurityEmailView`, l'elenco e 1.5-1.8. T11 passa `getDraft` e riceve `onResult` (da `invalid[]` mostra l'errore sotto i campi e abilita "Vai ai campi"). Testi dei messaggi in `src/features/email-texts/copy.ts` (T9): nessuno li riscrive nei componenti.

## 4. Accessibilità
Etichette visibili; aiuto + contatore + errore in `aria-describedby`; `aria-invalid`; blocchi fissi come testo (non campi disattivati); un `role="alert"` di riepilogo e il focus sul primo campo sbagliato; `role="status"` per esiti e anteprima, sempre montato; tabs da tastiera (frecce, `Tabs` di Radix); pulsanti segnaposto "Inserisci {nome} in {Campo}" ≥ 44 px; `aria-disabled` (mai `disabled`) per Salva e per "Aggiorna anteprima" in corso; iframe con `title`, senza `href` né `tabIndex`; il toast Annulla è raggiungibile (Sonner); focus dopo ripristino sul primo campo; contrasto dei temi (axe in tutti i 12 temi, notturna esistente); `motion-reduce` sugli spinner; nomi finti e di esempio dichiarati.

## 5. Responsive
320 e 360 px: tutto a una colonna, pulsanti segnaposto che vanno a capo, contatori sotto il campo; nessuno scorrimento orizzontale (anteprima e dialogo inclusi: `break-words`, `min-w-0`). ≥ 640 px: stesso layout, `max-w-xl`. Iframe a larghezza piena: l'email è già una colonna da 560 max.

## 6. Controlli visivi di accettazione (F3), da 320 e 360 px, chiaro e scuro
| # | Controllo | AC |
|---|---|---|
| V1 | Opzioni: voce "Testi delle email" dopo "Promemoria email", descrizioni diverse | AC1 |
| V2 | Elenco: due gruppi, "quando parte" per le 6, "Predefinito" e "Modificato da te/{partner} il …", sicurezza apribile | AC1 |
| V3 | Email spente: avviso nell'elenco e nei moduli, modifica/anteprima/ripristino funzionano | AC2 |
| V4 | Modulo di ognuna delle 4: campi precompilati, blocchi fissi nel punto giusto e con "Lo aggiunge l'app", Oggetto fisso del promemoria | AC3 |
| V5 | Segnaposto: pulsanti inseriscono nel cursore; elenco dei ammessi diverso per email | AC5 |
| V6 | Contatori e 5 messaggi d'errore (uno per motivo), focus sul primo campo, riepilogo, testo intatto; incolla oltre il limite non tagliato | AC6 |
| V7 | Svuotare un campo: aiuto "Vuoto: …"; dopo Salva torna il predefinito | AC8 |
| V8 | Anteprima: bozza non salvata, "Oggetto:" composto, nota dati di esempio, nessun link/pulsante attivo, 320 px senza doppio scorrimento, logo mancante con alt | AC4, AC15 |
| V9 | Anteprima con campo non valido: predefinito + avviso + "Vai ai campi"; sessione scaduta; errore con ultima anteprima | AC4 |
| V10 | Ripristino: assente sui predefiniti, aiuto prima, toast Annulla 10 s, Annulla rimette i salvati | AC9 |
| V11 | Conflitto a 320 px (stacked, 1000 caratteri, nessuno scorrimento orizzontale), primo salvataggio, ripristino, "La tua bozza" dopo Annulla | AC10 |
| V12 | Invito già usato: avviso sopra il modulo | B4 |
| V13 | Sicurezza: motivo + anteprima, nessun modulo; frasi "quando parte" corrette | AC1 |
| V14 | Schema vecchio (preview): elenco e anteprima ok, Salva `aria-disabled` con motivo visibile | NFR |
| V15 | Permesso negato: pannello "su invito" | AC15 |
| V16 | Tastiera e lettore di schermo sul modulo (ordine, errori letti, esiti annunciati); axe pulito su elenco, modulo, anteprima | AC15 |
