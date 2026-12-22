# Revisione codice 1 — FEAT-2026-021 (commit d2fde38)

**Verdetto: approvato con 1 "should" e 4 note.** Nessun blocco. Letto tutto il diff; eseguiti solo `eslint` sui file toccati (pulito), `tsc --noEmit` (pulito) e vitest sui due file di test nuovi (28 verdi). Non ho toccato build, e2e né db.

Scope: coerente con il log (bugfix S, nessuna regola di business inventata, nessuna dipendenza). Le due copie locali (`LoginForm`, `EmailTextForm`) sono sostituite dall'hook: bene.

## Verifiche andate a buon fine (nessun difetto)

- **Remount per key / navigazione client / campo montato dopo**: `useHydrating` usa `useSyncExternalStore` (snapshot server `true`, client `false`): vale `true` solo nel render di idratazione di quel fiber. Un `PeopleForm` rimontato da `key={saves}` e i campi nei fogli non leggono mai il DOM. Il test "mai un campo montato dopo, nemmeno con lo stesso id" lo copre.
- **Stesso id in due form**: gli id fissi (`login-email`, `new-email`, `new-email-confirm`, `partner-*`, `invite-*`, `pending-new-email`, `temp-code`, `email-current-code`, `guest-search`) sono unici per pagina; gli altri vengono da `useId`. Nessuna collisione trovata.
- **Closure vecchia con più campi nello stesso commit**: tutti gli `adopt` sono setter di `useState` o aggiornamenti funzionali (`change` in `EmailTextForm`, `setFiltersState(current => ...)`, `setValues(current => ...)`). `AccessCodeField` e `TextField` passano `onChange={setX}` diretto. Nessun rischio.
- **Suspense / idratazione tardiva**: l'hook legge il DOM nel commit di idratazione del proprio fiber, non in quello della radice, quindi un confine idratato dopo funziona. Non provato da un test (nota 4).
- **RSVP dopo POST senza JS con errore**: `initial = sentValues`, il DOM coincide con lo stato; l'adozione rilegge gli stessi valori. Un "No" con preferenze nel `sentValues` viene ripulito, ma quei campi sono comunque nascosti da `enhanced` e non inviati: stesso risultato di prima.
- **Bundle**: `answers.ts` importa solo tipi da `public-rpc.ts` (che ha `server-only`, ma `import type` è cancellato) e valori da `state.ts` → `domain/guests/diet`. Nessun codice server nel client.
- **Campi controllati dimenticati**: ho confrontato l'elenco dei file con `<Input|Textarea>` con quelli che usano l'hook. `RecoveryConfirmForm` e `AcceptInviteForm` passano da `AccessCodeField` (coperti). `CostsSection`, `OperatorsSection`, `ItemSheet` & co. vivono dentro fogli/dialoghi (`OptionFormSheet`, `OtherCostSheet`): montati dopo. Coerente con il log.
- **Test che passerebbero senza la correzione**: i casi con testo scritto presto (hook e RSVP) falliscono senza adozione (`state` resterebbe quello del server, "Hai scelto per 0 di 3"). Il caso "campo intatto" è un controllo negativo voluto.

## Findings

### 1. [should] `src/features/email-texts/FieldWithCounter.tsx:78-96` — testo ripristinato dal browser, vecchio, adottato e salvato sopra quello del partner
Scenario: la persona apre il testo dell'invito (versione 1, testo A); il partner salva B (versione 2); la persona ricarica con Firefox/Chrome, che ripristina A nei campi (il modulo non ha `autoComplete="off"`). Server HTML = B, DOM = A. L'hook adotta A, compare "Modifiche non salvate", e `Salva` invia A con `saved.version` = 2 (la versione caricata): nessun conflitto, B è sovrascritto in silenzio. Il comportamento c'era già in FEAT-2026-020 ma ora è una proprietà dichiarata dell'hook ("restored by the browser"), e il commento che spiegava "la versione per salvare resta quella caricata" è stato tolto con il blocco.
Correzione: `autoComplete="off"` su `Input`/`Textarea` di `FieldWithCounter` (come già fanno la nota RSVP e la ricerca ospiti): il browser non ripristina, la digitazione precoce vale ancora. In alternativa decisione esplicita nel log. Sospetto, non provato nel browser: l'effetto di `autocomplete=off` sul ripristino della textarea cambia fra motori (Firefox sì, Chrome in genere sì).

### 2. [note] `src/lib/hooks/use-early-input.ts:39-42` — `atRender` può riportare testo che la persona ha già cancellato
L'idratazione è concorrente e può cedere il thread fra render e commit. Se il server ha `""`, la persona scrive "abc" prima del render, poi lo cancella prima del commit, per un `<input>` `now === value` (`""`) e si ricade su `atRender` = "abc": adottato per sbaglio. Finestra piccola. Per un `<input>` `now` è affidabile (React non lo tocca), serve `atRender` solo per la `<textarea>`: leggere `atRender` soltanto se l'elemento è una textarea. Sospetto sul tempo, ma la logica è verificabile a tavolino.

### 3. [note] `src/lib/hooks/use-early-input.ts:35-37` — il codice d'accesso resta in memoria nello stato dell'hook
`atRender` è un `useState` che tiene il testo digitato presto (anche per `AccessCodeField`, password) per tutta la vita del componente, anche dopo `useClearOnSuccess`/`setCode("")`. Non esce dal browser né finisce in log, ma il commento di `AccessCodeField` promette "mai salvato da questo componente". Correzione: `useRef` inizializzato al primo render e azzerato nell'effetto di layout (insieme alla nota 2).

### 4. [note] Test e copertura
- Nessun test con due campi che adottano nello stesso commit sullo stesso padre, né con un confine Suspense idratato dopo, né il POST senza JS con errore (`sentValues`) per `PeopleForm`. Il codice è corretto per costruzione (aggiornamenti funzionali), quindi non bloccante.
- `e2e/support/hydration.ts:25-29`: `beforeHydration` attende solo il primo campo con `__reactProps`; con confini che si idratano separatamente un secondo campo potrebbe essere ancora del server quando il test asserisce (instabilità possibile, non osservata).
- `PeopleForm` duplica il percorso dell'hook (lettura DOM + `useLayoutEffect`) e `RsvpForm` ha già `enhanced`, che è l'inverso di `useHydrating`. Accettabile (il campo è un form intero, non un id), da tenere in mente se compare un terzo caso.

### 5. [note] Sospetto, non verificato — selezione persa in una textarea
Se la persona sta scrivendo proprio nel commit di idratazione, React riporta la `<textarea>` al testo del server e poi `adopt` lo rimette: il testo è salvo, ma cursore/selezione possono finire in fondo. Solo ergonomia; non l'ho riprodotto.

## Domande allo sviluppatore
- Nota 1: `autoComplete="off"` sui testi delle email va bene, o si vuole tenere il ripristino del browser per ricaricare una bozza?

## Risposte (2026-12-22)
- Should `autoComplete`: corretto in `FieldWithCounter`.
- Note su `atRender` (testo cancellato, codice conservato): corrette, la copia anticipata vale solo per le textarea.
- Note sui test: `beforeHydration` aspetta tutti i campi; gli altri casi restano senza test, come da log.
- Sospetto sul cursore: non riprodotto, lasciato.
