# FEAT-2026-029 — code review 2 (parte 2 di 2), round 2

Verdict: approved (round 2: ee5ae00 e 7b1c8cd; REV-50..53 chiusi, nessun rilievo nuovo; unit di Altro, Percorso e Invitati 408 verdi)
Scope reviewed: ba5a9a8, e00679e, 4374a14, 5726e94, 1e143ce, 5c4459a, c0a8463, 5604e64, b265533. Escluso il merge del save the date. Unit delle aree toccate: 3301 verdi.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-50 | should-fix | `src/app/(app)/altro/page.test.tsx:19,51` | La prova "a read that fails … leaves the title alone" passa anche senza i `try/catch` di `HubCards`: `prerender` ha `onError: () => {}` e, se la lettura lancia, resta il fallback di `Suspense`, che è la stessa scheda col solo titolo (verificato con un prerender a parte). | Il caso "lettura fallita" non è provato: togliendo la gestione dell'errore la prova resta verde. | Raccogliere gli errori in `onError` e pretendere l'elenco vuoto alla fine di `render()`. | Fatto: `onError` raccoglie e `render()` pretende l'elenco vuoto. Senza i `try/catch` la prova ora fallisce (verificato). | ✅ |
| REV-51 | nit | `src/features/guests/GuestsScreen.tsx:958` | `pb-44` è rimasto, ma la barra di selezione ora sta a `--bar-space` (90 px, prima 72) e il `pb` di `main` è sceso da 112 a 102: sotto 768 px lo spazio per la barra passa da 216 a 188 px (senza safe area). Calcolato, non misurato: a 390 px con 0 selezionati la barra, con la riga "Scegli almeno una persona…", è circa 190-210 px. | L'ultima riga della lista può restare in parte sotto la barra mentre si seleziona (AC8). | Portare il padding di selezione a circa `pb-52` e misurare a 320 e 390 px con 0 selezionati. | Fatto: `pb-56`. Misurato con 0 selezionati: barra 212 px a 320 e 192 a 390, spazio libero sotto l'ultima riga 41 e 61 px (con `pb-44` a 320 mancavano 7). Nessuna prova: jsdom non misura. | ✅ |
| REV-52 | nit | `src/features/timeline/PercorsoScreen.tsx:108` | `?compito=` di un compito eliminato (Home non aggiornata) lascia `sheet = {task, id}` senza foglio; se poi lo si ripristina da "Eliminati di recente", il foglio si apre da solo. | Apertura non richiesta; l'indirizzo tiene anche `?compito=`. | Aprire all'inizio solo se `data.tasks` ha quell'id non eliminato; aggiungere il caso alle prove. | Fatto: si apre solo un id presente e non eliminato; prova con il ripristino. | ✅ |
| REV-53 | nit | `src/app/(app)/altro/page.tsx:130` | La pagina aspetta `navVisibility` (tre letture, limite 1,5 s) prima di disegnare tutto, e al caricamento intero le ripete dopo il layout. Prima non leggeva nulla. | Con il database lento l'elenco delle opzioni compare in ritardo per decidere una sola scheda; letture doppie. | Spostare la lettura del permesso dentro un `Suspense` di `HubCards`, oppure condividerla col layout con `cache()` di React. | Fatto: il permesso si legge dentro un `Suspense` di `HubCards`; la pagina non aspetta più nulla. Segnaposto neutro al posto delle due schede. | ✅ |

## AC coverage
AC3 (schede di Altro, Indietro nelle pagine interne) ✅ · AC4 ✅ nel codice (guida in-app e testi salvati: vedi sotto) · AC7 ✅ (`altro/page.test.tsx`, REV-50 chiuso) · AC8 struttura ✅, misure e schermate non verificate da me (REV-51 chiuso, misure dell'autore) · AC10 ✅ (nessun file della pagina ospiti toccato da questi commit).

Verificato senza rilievi: collegamenti, ritorni, aiuto e azioni di prima tutti raggiungibili; chiavi e versioni delle tappe invariate; prove riscritte solo nelle parole; stampa della sala invariata; `?compito=` sconosciuto o di un altro matrimonio non mostra nulla; nessun dato reale.

## Questions for the developer
- Risolta da 7b1c8cd: i due consigli del modello già salvati e non modificati si mostrano con i nomi nuovi, senza scrivere nulla.

## Not checked
Resa visiva, misure alle varie larghezze, e2e e build (li ha il QA); `docs/functional`, che è anche la guida in-app e dice ancora "Budget", "Scelte" e "← Budget" (T6, technical-writer); temi, componenti, menu e Home (parte 1).
