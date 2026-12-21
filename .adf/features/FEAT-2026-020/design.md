# FEAT-2026-020 — Design (F1, BOZZA: si chiude in F2)

Riferimenti: `brief.md` (AC/B/Q, non ripetuti); obiezioni `reviews/f1-designer.md` (DES-1..); casa: `.adf/features/FEAT-2026-016/design.md`. Mobile-first 360 px (regge da 320), 12 temi, shadcn/ui, tono informale "tu", solo token dei temi. Dati di esempio sempre finti ("Anna", "Luca", `@example.test`).

## 1. Struttura delle schermate
Due pagine, nessun editor a schede complesso.
- **`/altro/testi-email`** (elenco). Voce in Opzioni dopo "Promemoria email": icona `Mail`, "Testi delle email", "Riscrivi le email che manda l'app." (`src/app/(app)/altro/page.tsx`, array `LINKS`).
- **`/altro/testi-email/[email]`** (una pagina per email; slug `invito`, `promemoria`, `riepilogo`, `recupero-codice`, `codice-temporaneo`, `email-cambiata`). Le due di sicurezza usano lo stesso involucro ma solo anteprima.

### Elenco
Avviso email spente in cima (se spente), poi due gruppi: "Le puoi riscrivere" (4 righe) e "Restano come sono" (2 righe). Riga = stesso schema di `/altro` (`min-h-14`, titolo, descrizione, `ChevronRight`), con in più il badge di stato. Ogni riga è un link unico.

```
┌ 360 px ───────────────────────────┐
│ Testi delle email                 │
│ (i) Le email sono spente: puoi    │  Alert, solo se spente
│ preparare i testi, serviranno     │
│ quando si accenderanno.           │
│ Le puoi riscrivere                │
│ ┌───────────────────────────────┐ │
│ │ Invito al partner          >  │ │
│ │ Parte quando inviti il partner│ │
│ │ [Predefinito]                 │ │
│ ├───────────────────────────────┤ │
│ │ Promemoria                 >  │ │
│ │ 7 giorni prima e il giorno    │ │
│ │ stesso · Modificato da Luca   │ │
│ │ il 3 dic                      │ │
│ │ …Riepilogo del lunedì, Recupero│ │
│ └───────────────────────────────┘ │
│ Restano come sono (sicurezza)     │
│ │ Codice temporaneo          >  │ │
│ │ Email di accesso cambiata  >  │ │
└───────────────────────────────────┘
```
Quando parte (descrizione): Invito "Quando inviti il partner o lo reinvii"; Promemoria "7 giorni prima e il giorno della scadenza"; Riepilogo "Ogni lunedì, se c'è qualcosa da dire"; Recupero "Quando qualcuno chiede il codice dimenticato"; Codice temporaneo "Quando entri con un codice temporaneo"; Email cambiata "Quando cambia l'email con cui entri".
Stato: `Badge` "Predefinito", oppure testo "Modificato da te il 3 dic" / "Modificato da {partner} il 3 dic" (mai solo colore, mai solo badge).

### Pagina di una email modificabile
Ordine: titolo → avviso (invito già usato, email spente) → **tabs "Testo" | "Anteprima"** (`src/components/ui/tabs.tsx`) su tutta la larghezza → barra azioni.

Scheda "Testo": per ogni campo `Label`, aiuto, controllo, riga sotto con contatore e segnaposto; tra i campi, **blocchi fissi** nel punto dove l'app li mette:
```
Oggetto                       (input)
 Segnaposto: [{nome}] [{partner}]   <- pulsanti "Inserisci"
 Vuoto = testo predefinito.   12/100
Saluto  (input)               ...   0/80
Testo   (textarea, 6 righe)   ...   0/1000
┌ Lo aggiunge l'app, non si cambia ─┐  🔒 bg-muted, solo testo
│ Pulsante "Entra nello spazio" e   │
│ link. "Il link vale 7 giorni (fino│
│ al …) ed è solo per questo        │
│ indirizzo…"                       │
└───────────────────────────────────┘
Chiusura (textarea, 3 righe)  Vuota = nessuna chiusura.   0/200
┌ 🔒 Piè di pagina: "Questa email non…" ┐
[Salva]   [Torna al testo predefinito]
```
- Ogni campo mostra il predefinito come `placeholder` **e** in una riga "Predefinito: …" sotto il campo quando è vuoto (il placeholder da solo ha poco contrasto). Nessun campo preriempito.
- Oggetto: `<input>` (una riga, gli a capo incollati si tolgono). Saluto: `<input>`. Testo e Chiusura: `<textarea>` stile di `src/features/decisions/form-bits.tsx` o `onboarding/form-bits.tsx` (non esiste un `ui/textarea`: riusare uno dei due, non crearne un terzo).
- Nessun `maxLength` HTML: si può incollare di più e il testo non si perde. Contatore `n/limite` sempre visibile in `text-muted-foreground`; sopra il limite diventa `text-destructive` con icona e testo "Togli {n} caratteri". `aria-live` solo al passaggio del limite, non a ogni tasto.
- Segnaposto: riga "Puoi usare {nome} e {partner}" **e** un pulsante per ciascuno che lo inserisce nel campo (bersaglio 44 px): sul telefono le graffe sono scomode da digitare.
- Promemoria: l'Oggetto non è un campo; blocco fisso "Oggetto: lo scrive l'app, dice quali compiti scadono".
- Errore al salvataggio: testo sotto il campo (`aria-invalid`, `aria-describedby`), focus sul primo campo sbagliato, un solo `role="alert"` in cima ("Controlla {n} campi"). Il testo scritto resta.
- Modifiche non salvate: riga "Modifiche non salvate" vicino a Salva; nessun dialog all'uscita.

### Anteprima
- Anteprima = HTML vero dell'app (stesso compositore dell'invio) con testi **della bozza**, dati di esempio e link resi inerti (`href="#"` già nel server, non solo `pointer-events`), in un `<iframe srcdoc sandbox="allow-same-origin" title="Anteprima: {email}">` (nessuno script; same-origin solo per misurare l'altezza ed evitare lo scorrimento doppio). Sopra l'iframe, fuori da esso: riga "Oggetto: …" e "Nomi, date e compiti di esempio. Link e pulsanti qui non fanno nulla."
- Telefono: la scheda "Anteprima" si carica quando la apri e ha il pulsante "Aggiorna anteprima" (richiesta al server con la bozza); iframe a tutta larghezza (320 px reali: l'email è già una colonna da 560 max). Desktop (≥ 1024 px): due colonne, modulo a sinistra, anteprima fissa a destra, stesso pulsante; nessun interruttore "mobile/desktop".
- Stati: caricamento (`Loader2` + "Preparo l'anteprima…", `aria-busy`), errore ("Non sono riuscito a preparare l'anteprima: riprova", alert, la bozza resta), bozza non valida (anteprima con il predefinito per quel campo e la riga "Il campo X ha un problema: nell'email vera uso il predefinito"; mai bloccare l'anteprima).
- Non si mostra la versione di solo testo.

### Torna al testo predefinito
Pulsante secondario nella barra azioni, **presente solo se c'è un testo salvato** (AC9). Subito: ripristina e salva tutti i campi, toast Sonner "Testo predefinito ripristinato." con "Annulla" `UNDO_TOAST_MS` (`src/features/timeline/copy.ts`, 10 s ≥ 8). Le modifiche non salvate nel modulo si perdono: lo dice l'aiuto sotto il pulsante ("Anche quello che hai scritto e non salvato"). Annulla rimette i valori salvati prima; se nel frattempo l'altro partner ha salvato, `ConflictDialog`.

### Conflitto
`src/components/ConflictDialog.tsx` così com'è, con `src/features/email-texts/field-labels.ts` (come `src/features/settings/field-labels.ts`): Oggetto, Saluto, Testo, Chiusura. Valori lunghi vanno a capo (`break-words` già presente). "Annulla" ricarica i suoi testi e la bozza resta copiabile.

### Email di sicurezza (solo anteprima)
Stessa pagina senza modulo: `Alert` "Questa email non si può riscrivere" + una frase ("Avvisa che qualcuno è entrato col tuo account: se si potesse svuotare, l'avviso non servirebbe"), poi l'anteprima come sopra (senza tabs: l'anteprima sola).

### Invito già usato
Alert sopra le tabs: "{partner} è già entrato: questa email non partirà più. Puoi cambiare il testo lo stesso." Modulo normale.

## 2. Stati
| Schermata | Caricamento | Vuoto | Errore | Successo | Permesso negato |
|---|---|---|---|---|---|
| Elenco | `loading.tsx` come le altre pagine di `/altro` | n/a (6 righe fisse) | `error.tsx` (`ErrorState`) | n/a | `family`/`planner`: pagina non raggiungibile come oggi per le pagine dei soli partner (da definire in F2) |
| Modulo | server-render | campi vuoti = predefiniti | errori di campo + alert + conflitto | toast "Testo salvato." | sola lettura non prevista dal brief |
| Anteprima | Loader | n/a | alert + riprova | — | — |

## 3. Componenti
| Serve | Riuso | Nuovo |
|---|---|---|
| Riga elenco | struttura di `src/app/(app)/altro/page.tsx` | `EmailTextsList.tsx` |
| Avviso email spente | `src/components/ui/alert.tsx` + `MailX` come `src/app/(app)/altro/promemoria/page.tsx` | no |
| Badge stato | `src/components/ui/badge.tsx` | no |
| Campi | `label.tsx`, `input.tsx`, textarea di `features/decisions/form-bits.tsx` | `FieldWithCounter` (contatore + segnaposto + predefinito) |
| Schede | `src/components/ui/tabs.tsx` | no |
| Conflitto | `src/components/ConflictDialog.tsx` | etichette campi |
| Annulla | Sonner + `UNDO_TOAST_MS` | no |
| Anteprima | — | `EmailPreview.tsx` (iframe + azione server) |

## 4. Copy
Titoli e voci come sopra. Errori: "Il segnaposto {link} non è valido qui. Puoi usare: {nome}, {partner}." · "Hai scritto un indirizzo web: qui non si possono mettere link." · "Sei oltre di {n} caratteri: togline {n}." · "Non sono riuscito a salvare: riprova tra un attimo." · conflitto: testi di `ConflictDialog`.

## 5. Accessibilità
Etichette visibili su ogni campo; aiuto, contatore ed errore in `aria-describedby`; blocchi fissi come testo normale (non campi disattivati, che i lettori saltano) con intestazione "Lo aggiunge l'app, non si cambia"; pulsanti segnaposto con nome "Inserisci {nome} in {Campo}"; tabs da tastiera (frecce); iframe con `title`; esiti in `role="status"`, errori in `role="alert"`; contatore non letto a ogni tasto; contrasto dei temi (no placeholder come unica fonte del predefinito); bersagli ≥ 44 px; axe pulito.

## 6. Controlli visivi (F3)
320 e 360 px, chiaro/scuro, axe: elenco (due gruppi, stati, email spente); modulo di ogni email con blocchi fissi; contatori e errori per campo; segnaposto sbagliato; anteprima su 320 px senza scorrimento orizzontale né doppio scorrimento; anteprima con bozza non salvata e campo non valido; link inerti; ripristino + Annulla; conflitto; invito già usato; sicurezza solo anteprima; tastiera e lettore di schermo sul modulo.
