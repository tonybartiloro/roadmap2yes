# FEAT-2026-020 — Controllo visivo S3 (design-1)

Branch `feature/FEAT-2026-020-email-modelli`. App in dev su `127.0.0.1:3302` (poi `localhost:3302`), stack Supabase locale, coppia finta `@example.test` (l'altro partner scritto con il client del secondo account). Browser integrato a 320, 360 e 1280 px. Server fermato; testi riportati ai predefiniti; tema dell'account rimesso su "Come il dispositivo". Nessun codice toccato.

Schermate in `/private/tmp/claude-501/s/181727429856/scratchpad/`: `list-360-dark.jpg`, `form-360-dark.jpg`, `form-errors-360-dark.jpg`, `preview-360-dark.jpg`, `conflict-320-dark.jpg`.

## Esito V1-V16

| # | Esito | Nota |
|---|---|---|
| V1 | pass | Voce dopo "Promemoria email", descrizione diversa. |
| V2 | pass | Due gruppi, 6 "quando parte", "Predefinito" e "Modificato dal tuo partner il 21 dic" visti; "Modificato da te" non visto in elenco. Sicurezza apribile. |
| V3 | pass | Avviso in elenco e nei moduli (server riavviato con `EMAIL_TRANSPORT` vuoto); salva, anteprima, ripristino funzionano. |
| V4 | pass | Invito, promemoria, riepilogo, recupero: precompilati, blocco "Lo aggiunge l'app", Oggetto fisso del promemoria. Vedi DV-5. |
| V5 | pass | Il pulsante inserisce al cursore e rimette il focus; elenchi diversi (promemoria/recupero solo `{nome}`). |
| V6 | pass (parziale) | Contatore rosso, `too_long`, `unknown_placeholder`, `web_address`, `control_char`, riepilogo "Controlla n campi", focus sul primo campo, testo intatto, incolla oltre il limite non tagliato. `multi_line` non raggiungibile: il campo riga unica toglie gli a capo. |
| V7 | pass (parziale) | Aiuto "Vuoto: userò il testo predefinito." visto; il salvataggio di un campo vuoto non l'ho provato. |
| V8 | pass | Bozza non salvata, "Oggetto:" composto, nota esempio, link senza href, iframe senza secondo scorrimento a 320 e 360, logo con alt. |
| V9 | pass (parziale) | Campo non valido: avviso, predefinito, "Vai ai campi" porta al campo con il messaggio. Errore di rete (fetch rifiutato): avviso e "Anteprima precedente". Sessione scaduta: non verificata. |
| V10 | pass | Pulsante assente sui predefiniti, aiuto, toast Annulla, Annulla rimette i salvati. I 10 s non cronometrati. |
| V11 | pass | A 320 px layout a sezioni, 990 caratteri, nessuno scorrimento orizzontale, scorre dentro il dialogo. Visto su primo salvataggio e su ripristino; "La tua bozza" dopo Annulla con tre campi. |
| V12 | pass | Avviso sopra il modulo. |
| V13 | pass | Motivo + anteprima, nessun modulo; slug sconosciuto dà 404. |
| V14 | non verificato | Servirebbe il proxy dello schema vecchio. |
| V15 | non verificato | Partner finti `planner` e `family` finiscono su `/su-invito` prima della pagina: il pannello non si vede. Vedi DV-9. |
| V16 | pass (parziale) | Tastiera: ordine campo poi pulsanti poi Salva, focus visibile su link, schede e campi. Contrasto: script sui testi in 12 temi x chiaro/scuro (elenco e modulo con errori), nessun testo sotto 4,5:1 (3:1 grande). Nessun overflow orizzontale a 320, 360, 1280. axe e lettore di schermo non eseguiti. |

## Osservazioni

- DV-1 (media) La pagina non dice in una frase a cosa serve. Sotto il titolo dell'elenco c'è subito "Le puoi riscrivere". Due persone da telefono non sanno che i testi valgono per entrambe e che c'è un'anteprima. Proposta: una riga sotto l'`h1`: "Qui cambi le parole delle email che l'app manda. I testi valgono per tutti e due, e dall'Anteprima vedi come arrivano."
- DV-2 (bassa) Il toast "Testo predefinito ripristinato. Annulla" sta a metà schermo a 360 px e copre il campo Saluto per 10 s, proprio mentre si guardano i testi ripristinati. "Testo salvato." copre il pulsante di ripristino. Proposta: toast sopra la barra in basso con più margine, o spazio sotto il modulo.
- DV-3 (bassa) Dopo "Annulla" nel dialogo di conflitto il focus finisce su `body`, e "La tua bozza" è chiusa in fondo alla pagina. Proposta: focus sul primo campo o sul riepilogo "La tua bozza", e un toast "Ho caricato la versione di {partner}. La tua bozza è in fondo."
- DV-4 (bassa) Titolo del conflitto "ha modificato questo elemento": generico per un testo di email. Si vede "Il tuo partner" non il nome. Proposta: "questo testo" per questa funzione (prop o copy del chiamante).
- DV-5 (bassa) Il blocco "Lo aggiunge l'app" dell'invito elenca prima il pulsante e poi le frasi del link; nell'email le frasi vengono prima e il pulsante dopo. Proposta: stesso ordine dell'email.
- DV-6 (bassa) Il messaggio d'errore sta sotto la riga "Puoi usare", lontano dal campo, e la lunghezza è scritta due volte ("17 caratteri di troppo" nel contatore e nel messaggio). Proposta: errore subito sotto il campo, oppure contatore che dice solo "117/100" quando c'è l'errore.
- DV-7 (bassa) A 320 px, con "email spente" e "partner già entrato" insieme, i due avvisi occupano mezzo schermo prima di schede e campi. Proposta: unirli in un solo avviso o compattarli.
- DV-8 (bassa) Il pannello della scheda "Testo" prende il focus (parte da Radix) con l'anello attaccato al contenuto, senza margine: il bordo tocca etichette e campi. Proposta: `p-1` o `focus-visible:ring-offset`.
- DV-9 (info) Il pannello `email-texts-invite-only` non si raggiunge: chi non è partner viene mandato a `/su-invito` dal layout. AC15 è comunque rispettato. Proposta: tenerlo come difesa, ma dirlo nei test o toglierlo.
- DV-10 (info) In locale il logo dell'anteprima punta a `http://127.0.0.1:3000/...` (URL del sito in `.env.local`, porta di un'altra app): immagine rotta e `alt` visibile. Non è un difetto del codice (B11 ok).
- DV-11 (info) Lo slug sconosciuto dà il 404 di Next in inglese, uguale a tutte le pagine dell'app: non è della feature.

## Non verificato

Sessione scaduta (V9), schema vecchio (V14), pannello di permesso negato (V15), `multi_line` dal browser, axe e lettore di schermo, durata esatta dei 10 s dell'Annulla, salvataggio di un campo vuoto, "Modificato da te" in elenco.

## Answers (T11)
- **DV-1** Fixed: intro line under the h1 (`LIST_COPY.intro`), test in `list.test.tsx`.
- **DV-2** Not fixed: the toast position is app-wide (`Toaster`) and the toast can be dismissed; a feature-only offset would make this page differ from the others.
- **DV-3** Fixed: after Annulla the draft `<details>` is open, its summary has the focus (set after Radix returns focus to the button) and a toast says "Ho caricato la versione di {partner}. La tua bozza è qui sotto." Seen in the browser at 320 px.
- **DV-4** Fixed: optional `subject` prop on `ConflictDialog` (default "questo elemento"); the form passes "questo testo". Test in `interactive.test.tsx`.
- **DV-5** Fixed: invite block order is the two sentences, the button, the footer, as in the email (a test pins it).
- **DV-6** Fixed: the error sits right under the field; the counter shows only "n/limite" while an error is shown (the excess is in the message). Seen at 320 px.
- **DV-7** Not fixed: both notices are temporary (they go when emails are on / once the partner has joined).
- **DV-8** Fixed: `p-1` on the tab panels, so the focus ring does not touch the fields.
- **DV-9** Not changed: the panel stays as defence in depth if the layout redirect is ever removed.
- **DV-10, DV-11** Not of this feature (local `.env` site URL; Next's default 404).
