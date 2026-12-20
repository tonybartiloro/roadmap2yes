# FEAT-2026-016 — Design (F2, finale)

Riferimenti: `brief.md` (AC/BR/D1-D11, non ripetuti qui); `plan.md`; R-04 `.adf/features/FEAT-2026-004/design.md`; R-05 `.adf/features/FEAT-2026-009/design.md`; obiezioni `reviews/f1-designer.md` (DES-1..18) e `reviews/f2-designer.md` (DES-20..). Mobile-first 360 px (regge da 320), testo 18 px sulla pagina pubblica (`RsvpShell`), 12 temi chiari/scuri, shadcn/ui, tono informale "tu". Nessun colore nuovo: solo token dei temi.

Legenda: `{A}` `{B}` = nomi degli sposi (se manca uno: "gli sposi" al posto di "{A} e {B}"); `{nome}` = nome della voce; `{dest}` = destinatario (BR6; senza `guests/read`: "un invitato").

## 1. Pagina degli invitati

### Struttura e ordine
Banner di chiusura (solo pagina chiusa; con `refused` resta il primo) → intestazione → link **"Vai alla lista nozze"** (slot `topLink` di `RsvpForm`/`RsvpClosedGate`, solo se la lista ha voci visibili; `<a href="#lista-nozze">`, bersaglio ≥ 44 px, icona `Gift`) → modulo o riepilogo → **sezione Lista nozze** (fuori dal modulo, mai figlia) → footer. Sezione assente se lista spenta, senza voci vive, link non funzionante o schema vecchio: nessun segnaposto.

```
┌ 360 px ───────────────────────────┐
│ (Le risposte si sono chiuse)      │  solo pagina chiusa
│ Matrimonio di Anna e Luca         │
│ 🎁 Vai alla lista nozze           │  link, 44 px
│ [ modulo risposte / riepilogo ]   │
│ ─────────────────────────────     │
│ Lista nozze            (h2)       │  id=lista-nozze
│ Le tue scelte le vedono solo Anna │
│ e Luca, non gli altri invitati.   │
│ Valgono per chiunque abbia questo │
│ link.                             │
│ [noscript] Hai risposte non       │
│ salvate? Salvale prima: scegliere │
│ un regalo ricarica la pagina.     │
│ Hai scelto 2 regali su 5          │
│ ┌ stato (sticky) ───────────────┐ │  role=status / alert
│ │ Fatto: lo regali tu. …        │ │
│ └───────────────────────────────┘ │
│ ┌ Frullatore (h3) ──────────────┐ │
│ │ Regalo · circa € 120          │ │
│ │ ✓ Lo regali tu                │ │
│ │ ↗ Vedi su amazon.it           │ │
│ │ [ Non lo regalo più ]         │ │  44 px, tutta larghezza
│ └───────────────────────────────┘ │
│ ┌ Cena di nozze (h3) ───────────┐ │
│ │ Quota                         │ │
│ │ Dillo a Anna e Luca con il    │ │
│ │ pulsante. L'importo lo        │ │
│ │ concordi con loro.            │ │
│ │ [ Partecipo alla quota ]      │ │
│ └───────────────────────────────┘ │
│ ▸ Già presi (4)        (details)  │
└───────────────────────────────────┘
```

Intro della sezione: "Le tue scelte le vedono solo {A} e {B}, non gli altri invitati. Valgono per chiunque abbia questo link." Pagina chiusa: prima riga "Le risposte si sono chiuse, ma puoi ancora scegliere un regalo." La riga "Hai scelto N regali su 5" compare se N > 0 ("Hai scelto 1 regalo su 5"; oltre 5, "Hai scelto N regali (massimo 5)", decisione P9 del Gate B; le Quote non contano).

Riga no-JS: dentro `<noscript>` (visibile solo senza JavaScript, nessun rumore con JS) e solo quando il modulo risposte è presente e modificabile: "Hai risposte non salvate? Salvale prima: scegliere un regalo ricarica la pagina."

### Voci
`<ul>`; ogni `<li id="voce-{id}" tabIndex=-1 class="scroll-mt-28">`: `<h3>` nome (`break-words`, `min-w-0`) · riga tipo `Regalo · circa € 120` (`tabular-nums`; prezzo solo se > 0, altrimenti solo "Regalo"; Quota solo "Quota", mai prezzo) · stato (icona + testo, mai solo colore) · link negozio (solo se la voce non è "Già preso") · un `<form method="post">` con un solo `<button type="submit">` (`min-h-11`, larghezza piena, `Button` di `src/components/ui/button.tsx`). Campi nascosti: `item`, `op`, `js`.

Ordine fissato al primo render e **non** riordinato dopo un'azione, senza titoli di gruppo: le tue scelte (Regali "mio", Quote "Partecipi"), poi disponibili e Quote aperte, poi `<details>` nativo **"Già presi (N)"** chiuso (N fisso). Una voce che passa a "Già preso" per un conflitto resta dov'è con lo stato aggiornato. Se non c'è nulla di disponibile né tuo: "Tutto già preso. Grazie!" sopra i "Già presi".

Link negozio: testo "Vedi su {host}" (dominio senza `www`, `break-all`, tagliato a ~30 car.) + `sr-only` " (si apre in una nuova scheda)", icona `ExternalLink` `aria-hidden`; `target="_blank" rel="noopener noreferrer"`, solo `isHttpUrl`; nessun prefetch.

### Stati (voce per l'invitato)
| Voce | Stato | Icona + testo di stato | Comando (etichetta accessibile = visibile + `: {nome}`) |
|---|---|---|---|
| Regalo | disponibile | `Gift` Disponibile | **Lo regalo io** (primario) |
| Regalo | mio (anche se ricevuto, BR3) | `CheckCircle2` Lo regali tu | **Non lo regalo più** (secondario/outline, sempre visibile) |
| Regalo | preso (altri, promesso, ricevuto: indistinguibili) | `Lock` Già preso | nessuno; vive in "Già presi" |
| Regalo | limite 5 raggiunto | `Gift` Disponibile | "Lo regalo io" `aria-disabled="true"` + `aria-describedby` → riga "Puoi prenotare al massimo 5 regali" visibile sotto il bottone (`text-foreground`, non attenuata) |
| Quota | aperta | `Users` Quota (nella riga tipo) | **Partecipo alla quota**; aiuto sopra: "Dillo a {A} e {B} con il pulsante. L'importo lo concordi con loro." |
| Quota | partecipo | `CheckCircle2` Partecipi | **Non partecipo più**; testo: "Segnalo agli sposi che partecipi. Per l'importo mettiti d'accordo con {A} e {B}." |
| tutte | richiesta in corso | invariato | `aria-disabled="true"` (mai `disabled`), icona `Loader2` `aria-hidden` (`motion-reduce:animate-none`), `onClick` ignora un secondo tocco |

Con `aria-disabled` al limite: da idratato il click è annullato (`preventDefault`); non idratato il POST parte e il server risponde `limit` con lo stesso testo (nessuna perdita).

### Esiti e copy esatta
Codici `?esito=` (lista chiusa; ogni altro valore è ignorato) e testi. Tutti dicono cosa è successo e mai "inverti".

| Codice (RPC → `esito`) | Tipo | Testo nella riga di stato | Ancora |
|---|---|---|---|
| `reserved` → `preso` | status | "Fatto: lo regali tu." + conteggio | voce |
| `cancelled` → `libero` | status | "Fatto: è di nuovo disponibile." + conteggio | voce |
| `already_mine` → `gia-tuo` | status | "Lo regali già tu." + conteggio | voce |
| `already_free` → `libero` | status | come `cancelled` (idempotente) | voce |
| `joined` → `partecipi` | status | "Fatto: partecipi. Lo segnalo agli sposi." | voce |
| `already_joined` → `gia-partecipi` | status | "Partecipi già." | voce |
| `left` / `already_left` → `non-partecipi` | status | "Fatto: non partecipi più." | voce |
| `taken` → `preso-da-altri` | alert | "Qualcun altro l'ha appena scelto: guarda gli altri regali." | voce (con `details` aperto se ci sta) |
| `limit` → `limite` | alert | "Puoi prenotare al massimo 5 regali. Togline uno per sceglierne un altro." | voce |
| `gone` → `sparita` | alert | "Questa voce non c'è più." | `#lista-nozze` |
| `list_off` → `spenta` | alert | "La lista non è più visibile." | `#lista-nozze` |
| `blocked` → `troppi` | alert | "Troppi tentativi: riprova tra 15 minuti." (le risposte restano inviabili) | `#lista-nozze` |
| `retry` / `invalid` → `riprova` | alert | "Non sono riuscito a salvare: riprova tra un momento." | voce |

Conteggio dopo un esito di scelta Regalo, se N > 0: " Hai scelto N regali su 5." (N = 1: "1 regalo"). Link non funzionante (anche a metà azione) → contenuto neutro di R-04 per tutta la pagina, stato 200; senza JS il POST rende direttamente la pagina neutra.

### Riga di stato e focus
- Una sola regione per sezione, **sempre montata** anche vuota: `role="status"` `aria-live="polite"` per i successi; per gli errori un secondo contenitore sempre montato `role="alert"` (vuoto all'inizio). Mai due messaggi insieme: la nuova azione svuota l'altro.
- `position: sticky; top: 0; z-10`, sfondo `bg-background`, bordo e padding, solo se non vuota: l'esito si vede sempre, anche a metà di 200 voci (DES-20). Le voci hanno `scroll-mt-28` perché il bersaglio non finisca sotto la barra.
- Con JS (server action, nessuna ricarica): dopo l'azione `focus()` sul `<li tabIndex=-1>` della voce; per `gone`/`list_off`/`blocked`/`retry` sull'`<h2 tabIndex=-1>` della sezione. La voce non cambia posizione.
- Senza JS: 303 verso `/rsvp/{token}?esito=…#voce-{id}` (o `#lista-nozze`); il server rende l'esito nella riga di stato; `li:target` ha anello `ring-2 ring-ring ring-offset-2` visibile in tutti i temi. L'esito resta fino al prossimo caricamento senza `esito`.
- Lista spenta o voci finite durante la visita (con JS): la sezione **resta montata** con titolo e il solo messaggio ("La lista non è più visibile." / "Questa voce non c'è più."), senza voci né comandi, fino al ricaricamento. Il link "Vai alla lista nozze" in alto resta valido (punta al titolo).
- `<details>` "Già presi": `<summary>` ≥ 44 px, icona `Lock`, testo in `text-foreground` (niente `opacity`); chiuso al caricamento, `open` renderizzato dal server se `esito=preso-da-altri` e la voce ci sta.

### Altri stati pagina
| Stato | Comportamento |
|---|---|
| Caricamento | pagina resa dal server; nessuno scheletro. Durante un'azione solo il bottone della voce è in corso |
| Vuota / spenta | sezione e link "Vai alla lista nozze" assenti |
| Dopo scadenza risposte / risposta No | sezione visibile (D4); intro della pagina chiusa sopra |
| Schema vecchio | `gifts = null`: come spenta |
| Errore di rete con JS | "Non sono riuscito a salvare: riprova tra un momento." (alert), voce invariata |
| Pagina vecchia (altra scheda) | l'azione dà l'esito corretto (idempotente o conflitto) e la sezione si riallinea sullo stato nuovo senza riordinare |

## 2. Lato coppia (`/regali`)

Componenti da riusare: `ItemRow.tsx`, `ItemsPanel.tsx` (toast Annulla `UNDO_TOAST_MS` ≥ 8 s), `PromiseDialog.tsx`/`DeleteItemDialog.tsx` (struttura dei dialog), `src/components/ui/{switch,alert-dialog,button}.tsx`, `ReceivedSheet.tsx`. Nuovi: `VisibilitySwitch.tsx` (interruttore, sopra l'elenco sotto il riepilogo), `RemoveReservationDialog.tsx`. Icone: Prenotato `BookmarkCheck`, Ricevuto `CheckCircle2`, Promesso `Hourglass` (come oggi).

### Interruttore "Mostra la lista agli invitati"
- Riga: `Switch` + etichetta; testo di stato sotto: "Acceso: gli invitati vedono la lista dal loro link." / "Spento: la pagina degli invitati non mostra la lista." e sempre "Le prenotazioni restano salvate anche da spento."
- **Accendere** → `AlertDialog`: titolo "Mostrare la lista agli invitati?"; corpo "{N} voci diventano visibili agli invitati. Note, ricevuti e quote raccolte restano privati." (N = voci non eliminate; N = 1 "1 voce diventa visibile"; N = 0: "Non hai ancora voci: la sezione comparirà quando ne aggiungerai."); azioni "Accendi" / "Annulla"; focus su "Annulla". L'interruttore cambia solo dopo "Accendi".
- **Spegnere**: immediato; toast "Lista nascosta agli invitati." con "Annulla" ≥ 8 s (riaccende senza dialog, valore esplicito). Errore: toast "Non sono riuscito a cambiare l'interruttore: riprova." e lo stato torna com'era. In corso: `aria-busy`, interruttore `aria-disabled`.
- Sola lettura (`gifts/read`): nessun interruttore, solo il testo di stato. Schema vecchio: riga assente.

### Stato nella riga voce (`ItemRow`)
Ordine di priorità: Ricevuto → **Prenotato** → Promesso → Da regalare. Regalo prenotato: `BookmarkCheck` "Prenotato da {dest}" (`break-words`, mai troncato); se il destinatario non è più un link attivo: "Prenotato da {dest} · non più tra i link attivi" (riga secondaria, testo). Regalo ricevuto e prenotato: resta "Ricevuto" e sotto "Prenotato da {dest}" (BR3). Quota: "Partecipano: N" (N > 0) con disclosure "Partecipanti (N)" come "Contributi (N)": elenco nomi, ognuno con **"Togli partecipazione: {dest} · {nome}"** (immediato, toast Annulla ≥ 8 s). Il riepilogo di R-05 non cambia. Le nuove scelte compaiono al ricaricamento (nessun tempo reale).
- Menu "Altre azioni" di un Regalo prenotato: **"Togli prenotazione"**; "Segna promesso" assente.
- Dialog "Togli prenotazione": titolo "Togliere la prenotazione?"; corpo "Togliere la prenotazione di {dest}? Non riceverà nessun avviso: diglielo tu." (con "non più tra i link attivi" aggiunge: "Non ha più un link attivo: la voce resta presa finché non la togli."); "Togli prenotazione" (distruttivo) / "Annulla" (focus). Poi toast "Prenotazione tolta." con "Annulla" ≥ 8 s; se nel frattempo un altro l'ha presa: toast "Non posso ripristinarla: l'ha già presa qualcun altro." e nulla viene sovrascritto; voce eliminata nel frattempo: "Non posso ripristinarla: la voce non c'è più."; destinatario eliminato: "Non posso ripristinarla: l'invitato non c'è più."
- Già tolta da un'altra scheda: trattata come fatto, toast "Prenotazione tolta."
- Perdita in gara (AC6, "Segna promesso"/tipo/ricevuto): toast "L'ha appena prenotato {dest}." (tipo: vedi sotto); la voce si rilegge e il focus torna sulla riga.
- Modifica nome/link/prezzo/note: nessun effetto sulle scelte. Cambio tipo con scelte: campo "Tipo" disabilitato con motivo scritto "Il tipo non si cambia: ci sono già delle scelte degli invitati. Toglile prima." (stesso schema di R-05 BR5).
- Elimina voce con scelte: `DeleteItemDialog` con riga in più. Regalo: "{dest} l'ha prenotato: sparirà dalla sua pagina." Quota: "{N} invitati partecipano: sparirà dalle loro pagine." Annulla ripristina voce e scelte.
- "Segna ricevuto" su Regalo prenotato: campo "Da chi" precompilato con {dest}, modificabile, nota "Puoi cambiarlo"; la prenotazione resta. Senza `guests/read`: vuoto.

### Permessi
Sola lettura: vede "Prenotato da", "Partecipano", testo di stato; nessun comando. Senza `guests/read`: "un invitato".

## 3. Accessibilità
- Etichette dei comandi con il nome della voce; stato in icona + testo; `h2` > `h3`; `ul/li`; `details` nativo; link in alto con ancora, funziona senza JS.
- Focus sempre visibile (`focus-visible:ring`), mai perso: con JS sulla voce o sul titolo; senza JS ancora + `:target`.
- Nessun toast, dialog o popover sulla pagina pubblica; sulla coppia Sonner e `AlertDialog` come già in `/regali` (focus intrappolato, ritorno al comando).
- Contrasto ≥ 4.5:1 nei 12 temi (axe); nessuna opacità per il "preso"; `prefers-reduced-motion`: nessuna animazione.
- Bersagli ≥ 44 px; nomi di 100 caratteri o con emoji non causano scorrimento orizzontale a 320 px (`min-w-0`, `break-words`, `break-all` sul dominio).
- Italiano con plurali corretti ("1 regalo", "N regali"; "1 voce", "N voci").

## 4. Controlli visivi di accettazione (F3)
Da 320 e 360 px, tema chiaro e scuro, e axe in tutti i 12 temi:
1. Lista spenta: pagina R-04 identica, nessun link né sezione. `/regali`: interruttore spento, testo di stato, nessuna sezione "Prenotato".
2. Accensione: dialog con N, focus su Annulla; spegnimento: toast Annulla ≥ 8 s; sola lettura: solo testo.
3. Sezione dopo il modulo/riepilogo/pagina chiusa; link "Vai alla lista nozze" in alto; intro e nomi mancanti ("gli sposi").
4. Ogni stato della tabella §1 con icona e testo; nomi lunghissimi, prezzo assente, 200 voci; nessuno scorrimento orizzontale.
5. Prenota, annulla, doppio tocco, quota: riga di stato sticky letta (status/alert), focus sulla voce, ordine invariato, conteggio "Hai scelto N regali su 5".
6. Limite 5: motivo visibile e letto; "Troppi tentativi" visibile anche a metà elenco.
7. Altro link: "Già preso" senza comandi; conflitto da pagina vecchia; voce eliminata; lista spenta durante la visita (sezione col solo messaggio).
8. Senza JS (JS disattivato): 303 alla voce con anello `:target`, esito visibile, riga `noscript`; `taken` con "Già presi" aperto.
9. Link revocato a metà azione: pagina neutra.
10. Coppia: "Prenotato da" (anche "non più tra i link attivi" e "un invitato"), "Partecipano: N" con elenco, Togli + dialog + Annulla (e i tre errori di ripristino), eliminazione con nome, "Da chi" precompilato, tipo bloccato col motivo.
11. Safari iOS e browser interno di WhatsApp (manuale dello sviluppatore, F4).
