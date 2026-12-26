# ADR-0014 — Temi tolti: tradotti quando si leggono, mai riscritti

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-24 | sviluppatore (Gate B, 2026-12-24) | FEAT-2026-029 (`.adf/features/FEAT-2026-029/plan.md`, decisione A) | — |

## Context
- Fino a oggi l'app aveva dodici temi. La nuova grafica ne tiene quattro: Giardino, Velluto, Mediterraneo, Provenza.
- Il nome del tema è salvato in più posti: la colonna `weddings.theme_id` nel database, il cookie `r2y-theme`, l'intestazione `x-r2y-theme`, e i job e le email che lo leggono (promemoria, riepilogo, recupero del codice, anteprime). Una coppia può avere uno degli otto nomi tolti, e il codice vecchio può ancora scriverli per qualche minuto dopo il rilascio.
- Il controllo dei nomi approvati (`isApprovedThemeId`) rifiuta un nome sconosciuto, e il codice lo sostituisce con Giardino. Senza una traduzione prima del controllo, tutti gli otto nomi tolti finirebbero su Giardino.
- Un rilascio va in produzione senza migrazioni e senza interruttore: il rollback è il ritorno alla versione precedente di Vercel, che deve trovare i dati com'erano (vedi il runbook di FEAT-2026-029).
- Vincoli: repository pubblico, nessun servizio nuovo, nessun costo, nessun dato personale nelle decisioni.

## Decision
1. **Quattro temi.** Ogni nome tolto si mostra come il tema più vicino per colore principale (tabella in `src/themes/approved.ts`, `RETIRED_THEMES`): Essenziale e Art déco su Giardino; Rosa antico, Toscana, Boho, Sera e Vivace su Velluto; Amalfi su Mediterraneo.
2. **Traduzione in lettura, prima del controllo.** `currentThemeId(value)` traduce il nome salvato, e `resolveThemeId`, `getTheme` e i punti che leggono il tema (pagine, cookie in lettura, `proxy`, `ThemeProvider`, template email) la chiamano prima di `isApprovedThemeId`. Un nome sconosciuto continua a cadere su Giardino.
3. **Il valore salvato non si riscrive mai.** Nessuna lettura (pagina, email, job, anteprima, recupero) scrive `theme_id` o il cookie. Il cookie si scrive solo in `confirmSaved` e il database solo in `saveTheme`, quando la coppia sceglie un tema in Aspetto. Così una versione precedente ritrova il nome che aveva.
4. **Avviso, senza forzare.** Aspetto dice che il tema salvato non c'è più e mostra quello che vedete, con il pulsante **Tieni** seguito dal nome di quel tema. La scelta non cambia finché non scegliete un tema nuovo.
5. **Versione vecchia ancora aperta.** `saveTheme` accetta anche i nomi tolti, per non dare errore a chi ha la pagina vecchia: al caricamento successivo vedrà il tema tradotto con l'avviso.
6. **Email e icone.** Le email usano i colori di Giardino per tutti i temi; il logo segue il tema tradotto. *(Cambiato il 2026-12-26 da FEAT-2026-039, su richiesta dello sviluppatore: rose, logo e colori delle email seguono il tema tradotto; Giardino resta quando il tema manca o non è noto.)* I dodici file `public/brand/email/logo-*.png` restano nel repository, perché le email già mandate li caricano ancora.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Migrazione che riscrive `theme_id` sui dodici nomi | codice più semplice, un solo nome nel database | modifica dati veri della coppia; un rollback non ripristina i nomi di prima senza un'altra migrazione; regola del progetto: niente scritture sui dati salvati in un rilascio di grafica |
| Lasciare i nomi tolti senza traduzione, su Giardino | nessun codice in più | tutti i temi tolti diventano Giardino: la scelta della coppia sparisce senza dirlo |
| Tenere i dodici temi, nascondendone otto | nessun cambio di dati né di codice | la nuova grafica non ha un tema per ogni famiglia di colori: la direzione approvata è quattro temi |
| Interruttore per tornare ai dodici temi | rollback immediato | doppi token e doppie prove, contro la regola del progetto che usa il rollback di Vercel |

## Consequences
- **Positive.** Nessun dato salvato cambia. Il rollback è quello di Vercel, senza ripristini. Gli avvisi in Aspetto dicono cosa si vede e perché.
- **Negative.** Ogni punto che legge il tema deve chiamare la traduzione: un punto dimenticato riporta quel caso su Giardino. La tabella dei nomi tolti va mantenuta finché esistono email o cookie vecchi.
- **Più difficile.** Togliere un nome dalla tabella torna a far cadere i suoi utenti su Giardino: la tabella non si accorcia senza un nuovo ADR.
- **Follow-up.** Uscita 2 e 3 della nuova grafica non toccano i temi. Quando non ci saranno più email con i vecchi loghi, si potrà ridurre `public/brand/email/` con un ADR a parte.

## Compliance
Le prove previste sono nel piano di test di FEAT-2026-029; quelle di unit esistono già in `src/themes/approved.test.ts`, da estendere ai dodici nomi.
- Prova unit su tutti i dodici nomi, sulle maiuscole, sul vuoto, su `<script>` e sulla traduzione prima del controllo.
- Prova d'integrazione: con `theme_id` = un nome tolto, pagine, email e job mostrano il tema tradotto, e il valore nel database è identico dopo il giro.
- Prova d'integrazione: la versione vecchia salva un nome tolto, e il caricamento successivo mostra il tema tradotto con l'avviso.
- Revisione: nessun punto nuovo che legge il tema senza la traduzione (ricerca di `isApprovedThemeId` e `theme_id` nel codice).
