# Nuova grafica, uscita 1: piano di implementazione

<!-- Bozza: diventa la cartella della feature. Parte da main DOPO il merge di FEAT-2026-028. -->

| Brief | Design | Size | Status |
|---|---|---|---|
| decisioni A-D del 2026-12-24 (sotto) e AC qui sotto | `design.md`, `mock.html`, `mock-computer.html` (solo "Opzioni") | L | draft |

## Critical points
**In breve.** Cambiano aspetto tutte le pagine, su telefono e computer: colori, caratteri, pulsanti, menu e testata. Home e Altro sono rifatte; le altre pagine tengono struttura e funzioni. Nessun dato salvato viene modificato dal rilascio.

| Area | Cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi e infrastruttura | nessuno | 0 € | — |
| Dipendenze nuove | nessuna | — | — |
| Database | **nessuna migrazione**, nessuna riga modificata | `theme_id` ha solo un controllo di forma (`20261201100000_core.sql:116`): i vecchi nomi restano validi | sì |
| Temi | da 12 a 4. Chi aveva un tema tolto vede il più vicino; il nome salvato resta finché la coppia non sceglie | l'aspetto cambia per entrambi al rilascio | sì |
| "Fatto" in Home | nuovo modo di segnare un compito, con la stessa azione del Percorso | tocco per sbaglio su dati veri: "Annulla" nel toast | sì |
| Pagina di risposta degli invitati | stessi link, testi e ordine; colori, caratteri e pulsanti nuovi, **anche per i link già mandati** | la vedono gli invitati | sì |
| Icona dell'app, scheda del browser, logo delle email | seguono il nuovo verde di Giardino | sul telefono l'icona già installata può restare quella vecchia | sì |
| Sicurezza e dati personali | nessun accesso nuovo; le letture nuove della Home passano dalle regole di oggi (RLS) | — | — |
| Rilascio | il merge va in produzione, senza interruttore | si torna alla versione precedente senza toccare i dati | sì |
| Operazioni irreversibili | nessuna | — | — |

## Acceptance criteria
| # | Criterio |
|---|---|
| AC1 | Ognuno dei 12 nomi salvati mostra il tema della tabella 1; nessuna lettura, pagina o email riscrive `theme_id` o il cookie |
| AC2 | Aspetto offre 4 temi. Con un tema tolto dice "Toscana non c'è più. Ora vedete Velluto, il più vicino: potete cambiarlo quando volete." e ha **Tieni Velluto** |
| AC3 | Menu come `design.md` §4: 5 voci sotto 1024 px, 7 da 1024; voce giusta accesa; Regali e Data e location a 2 tocchi sotto 1024 |
| AC4 | "Soldi" e "Data e location" ovunque si nomina la sezione; tutti gli indirizzi di oggi funzionano |
| AC5 | Home come `design.md` §6, in ogni stato della tabella; "Apri" al posto di "Ricordamelo" |
| AC6 | "Fatto" e "Annulla" funzionano; doppio tocco, conflitto ed errore non perdono nulla; assenti in sola lettura |
| AC7 | Pagina Altro e Opzioni come `design.md` §4 e `mock-computer.html` |
| AC8 | Le pagine non rifatte: testata nuova, niente testo tagliato, scorrimento laterale, elementi coperti dalla barra; chiaro e scuro |
| AC9 | Contrasto AA nei 4 temi, chiaro e scuro; tastiera, movimento ridotto, bersagli ≥ 44 px |
| AC10 | Pagina di risposta e lista nozze per gli ospiti: testi, ordine e link identici |
| AC11 | Home su telefono: caratteri più rose ≤ 120 KB; una sola immagine scaricata |

## Current state
- **Temi.** 12 in `src/themes/catalog.ts`; `themes.css` è generato. Un nome sconosciuto cade su Giardino in `approved.ts:35`, `server.ts:52,72`, `proxy.ts:239`, `ThemeProvider.tsx:124`, `lib/email/templates/layout.ts:40`; il salvataggio lo rifiuta (`appearance/data.ts:31`).
- **Email.** I colori sono sempre quelli di Giardino, solo il logo segue il tema (`layout.ts:34`; lo prova `templates.test.ts`).
- **Menu.** `AppNav.tsx`: un `<nav>`, 7 voci, barra sotto 768 px, colonna sopra. `AppHeader` porta il logo in ogni pagina.
- **Titoli.** 47 `<h1>` in 42 file con tre stili: `text-[28px]` (30 usi), `text-2xl leading-8` (14), `text-[22px]` (19). `globals.css` dà il carattere dei titoli a ogni h1-h3, anche ai circa 50 titoli da 14 a 18 px.
- **Spazio sotto.** Calcolato a mano in `SelectionBar`, `MoveBar`, `ThemeGallery`, `ui/sonner.tsx`, `(app)/layout.tsx` (`pb-28`) e `scroll-padding-bottom`.
- **Home.** `loadHomeData` legge tutto e poi disegna; ogni blocco ha il suo errore. `NextStep` non porta la versione del compito. `/percorso` non sa aprire un compito dall'indirizzo.
- **Prove.** Nessun confronto di schermate nel repo. `check:fonts` ammette un solo peso per i titoli.

## Solution

### 1. Temi vecchi
| Salvato | Mostrato | Perché (colore principale di oggi) |
|---|---|---|
| giardino, essenziale, art-deco | Giardino | nero e oro o bianco e nero: nessuna tinta vicina, si va al predefinito, il più neutro |
| velluto, rosa-antico, toscana, boho, sera, vivace | Velluto | tutti rossi: malva, terracotta, ruggine, fucsia |
| mediterraneo, amalfi | Mediterraneo | azzurri |
| provenza | Provenza | — |

- Un solo punto, `approved.ts`: `currentThemeId(value: unknown): string | null` (12 nomi → 4, altro → `null`) e `retiredThemeName(value: unknown): string | null`. Lo usano `resolveThemeId`, `getTheme` e i cinque punti sopra, **prima** di ogni controllo. Chi passa `theme_id` alle email (job, recupero, anteprime) non cambia.
- **Mai riscritto:** il cookie si scrive solo in `confirmSaved`, il database solo in `saveTheme`. Aspetto legge il nome salvato per l'avviso. Senza **Tieni Velluto** l'avviso non si potrebbe chiudere: "Usa questo tema" compare solo se il tema mostrato cambia.
- **Versione vecchia ancora aperta.** Può mandare "toscana": `saveTheme` accetta tutti i 12 nomi, così la scelta non dà errore e al caricamento dopo si vede Velluto con l'avviso. Se Next non riconosce più l'azione, la pagina vecchia mostra già "Riprova". I 4 nomi nuovi esistono anche nella versione vecchia: nessuno dei due versi resta senza colori, rollback compreso.

### 2. Indirizzi: cambiano solo i nomi
`/budget`, `/scelte`, `/altro`, `/guida/budget`, `/guida/scelte` e i nomi dei file della guida restano. Motivo: sono nelle email già mandate, nei preferiti e nelle pagine aperte, e un rollback li romperebbe; rinominarli non dà nulla a chi usa l'app.
**Regola delle parole:** la sezione è "Soldi" ("Porta in Soldi", "È già in Soldi") e "Data e location" ("Vai a Data e location"); la cifra che la coppia fissa resta "budget" ("Budget totale", "Cambia il budget"). Anche l'anello della Home si chiama "Soldi".
**Altro e Opzioni:** sotto 1024 px il titolo è "Altro" e l'elenco ha il titolo "Opzioni"; da 1024 px il titolo è "Opzioni". Così testi ed email che dicono "Opzioni > Promemoria" restano veri ovunque.

### 3. Token e caratteri
- Nomi di oggi più `soft`, `paper`, `wineSoft`, `gold`, `goldText`, `goldSoft`; valori di `design.md` §2. I testi su `success`, `warning`, `destructive` restano quelli di oggi. Ricalcolati: tutte le coppie dichiarate passano; **non** passano `muted-foreground` su `paper` (4,28 Giardino e 4,46 Mediterraneo, chiaro) e `input` su `soft` (2,96): nella testata della Home solo `foreground`, nessun campo su `soft`. `text-gold` vietato dal lint come `text-accent`.
- **Due chiamate separate** per Cormorant Garamond: 600, e 500 corsivo. In una sola, Google serve i file variabili (37 e 38 KB misurati negli inviti) al posto dei 23 KB del solo 600. `preload: false` resta (`check:invite`).
- `text-page` e `text-section` nuove: vanno dichiarate anche a `tailwind-merge` in `lib/utils.ts`, altrimenti `cn()` le scambia per colori e le toglie.
- `viewport-fit=cover` non si aggiunge: toccherebbe tutte le pagine; `env(safe-area-*)` resta pronto.

### 4. Pagine non ancora rifatte
Regole centrali, senza riscrivere le pagine:
1. angoli da `--radius-*` (8, 14, 20, 24), pulsanti tondi, `--border` tenue;
2. ombra ai riquadri scritti a mano con una regola in `globals.css` (`.bg-card.border.rounded-lg`), da togliere nell'uscita 3: tra scheda e fondo c'è solo 1,1:1;
3. h3 e ogni titolo sotto 20 px in Figtree, con una regola in `globals.css`;
4. `PageHeader` su tutte le pagine e sostituzione meccanica delle tre classi dei titoli;
5. `--bar-space` in `globals.css`, attiva solo con `html:has([data-app-nav])` sotto 768 px (zero in onboarding e pagine pubbliche), nei sei punti di "Spazio sotto";
6. dove `border-border` disegna un **comando** (scelte da toccare, campi) diventa `border-input`.

La larghezza massima resta 1120 px; solo la Home arriva a 1456.

### 5. Menu, testata, Altro
- Un solo `<nav data-app-nav>`. Regali, Data e location e Opzioni solo da 1024 px, Altro solo sotto: due collegamenti distinti, perché `aria-current` cambia con la larghezza. Nomi della coppia letti nel layout insieme ai permessi; se mancano, la riga dei nomi non c'è. Vale la larghezza, non l'orientamento.
- **Logo e nome sempre visibili**, in cima (`design.md`, "Logo e nome"): `Logo` nel menu da 1024 px, `Mark` nella colonna, riga sopra il titolo in `PageHeader` e pastiglia sulla testata della Home sul telefono. `src/components/brand/**` si riusa com'è.
- `PageHeader({ title, back?: { href, label }, help?: HelpRoute, action?: ReactNode })`. `AppHeader` si toglie.
- Altro: due schede con "3 da ringraziare" e la scelta presa, lette a parte (se falliscono resta solo il titolo). Da 1024 px i tre gruppi Voi, Matrimonio, Email di `mock-computer.html`.

### 6. Home
- `loadHomeData` resta per testata e "Da fare adesso"; i riquadri sono componenti server in `Suspense`, ognuno con errore e scheletro propri. Si riusano `presenceCounts`, `loadCostsSummary`, `budgetTotals`, `giftsSummary`, `loadInvites`. Il permesso si legge con `navVisibility`: "nessun invitato" e "non puoi vederli" sono casi diversi. Totale stimato incompleto: "stima parziale", mai una percentuale.
- `NextStep` dei compiti porta `version`. "Fatto" chiama `setTaskStatusAction({ id, expectedVersion, done })`; in conflitto ricarica e lo dice.
- **Apri** porta a `/percorso?compito=<id>`, che apre il foglio di quel compito; id sconosciuto: Percorso normale.
- **Rose:** 8 WebP in `src/features/home/roses/`, usati da un CSS Module: indirizzo con impronta e cache lunga (in `public/` Vercel li ricontrolla a ogni visita), costruzione che fallisce se un file manca, il browser scarica solo quello del tema. Si creano una volta con uno script sul computer.
- "I vostri inviti" riusa `InviteCard`, solo da 1200 px: i suoi caratteri (fino a 85 KB) si contano a parte.

### 7. Email e icone
Struttura invariata; colori del nuovo Giardino per tutti, logo dal tema tradotto. `gen:icons` rifà icone e i 4 loghi con lo stesso nome (cambia di poco solo il verde e il bordeaux); gli altri 8 file restano, e una prova pretende tutti e 12.

## Alternatives considered
| Opzione | Pro | Contro | Perché no |
|---|---|---|---|
| Migrazione che riscrive `theme_id` | codice più semplice | modifica dati veri, rollback con perdita | regola del progetto |
| Rinominare gli indirizzi con redirect | indirizzo uguale al nome | guida, email, prove e rollback più fragili | nessun vantaggio per la coppia |
| Vecchia e nuova grafica con un interruttore | spegnimento immediato | doppio menu, doppi token, doppie prove | il rollback di Vercel basta |
| Rilasciare prima i token, poi Home e menu | pezzi più piccoli | giorni con metà grafica in produzione | si lavora a passi, si rilascia insieme |

## Impacts
- **Dati, contratti:** nessuna migrazione; `rsvp_gate` e `rsvp_page` invariate. Azioni server con le stesse firme.
- **Prestazioni:** Home, 5 letture in più in parallelo, che non fermano la testata. Peso previsto 91,5 KB.
- **Conflitti con FEAT-2026-028** (si parte dal suo merge, T4 non prima): `timeline/{TaskSheet.tsx,links.ts}`, `invites/public/InviteCard.tsx`, `invites/couple/**`, `invites/data.ts`, `guests/GuestsScreen.tsx`, `(app)/invitati/page.tsx`, `docs/functional/{inviti,percorso}.md`, `e2e/inviti.old-schema-3.spec.ts`. Aggiunge altri "Vai a Scelte" da rinominare e un foglio da guardare. La sua migrazione non tocca questo lavoro.

## Risks
| Rischio | Prob. | Impatto | Rimedio |
|---|---|---|---|
| Un nome vecchio cade su Giardino o viene riscritto | bassa | alto | prova sui 12 nomi e sul valore nel database dopo un giro di pagine ed email |
| Titoli più grandi tagliati, comandi senza bordo | media | medio | misura automatica su tutte le pagine più controllo del designer |
| La barra copre l'ultimo elemento, un toast o il focus | media | medio | `--bar-space` unica; prova dedicata |
| Prove riscritte che non provano più nulla | media | alto | regole in Test plan; la revisione confronta caso per caso |
| "Altro" del menu e "Altro" di Invitati confusi | media | basso | la guida dice "il menu Altro della pagina Invitati"; il pulsante cambia nome nell'uscita 2 |

## Steps
| Step | Tasks | Cosa si può provare |
|---|---|---|
| S1 | T1, T2 (insieme) | colori, 4 temi, menu e testata |
| S2 | T3, T4, T5 (insieme) | l'app intera in locale con dati finti |
| S3 | T6 | prove verdi, schermate per il designer, guida |

## Tasks
| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Temi, traduzione, caratteri, regole in `globals.css`, Aspetto, email, icone, lint | developer | `src/themes/**`, `src/app/{globals.css,themes.css,layout.tsx,manifest*,global-error.tsx,icon.svg,favicon.ico,apple-icon.png}`, `src/proxy*.ts`, `src/components/Theme*`, `src/features/appearance/**`, `(app)/altro/aspetto/page.tsx`, `src/lib/{utils.ts,contrast.test.ts}`, `src/lib/email/templates/{layout.ts,templates.test.ts}`, `(public)/email/disattiva/**`, `scripts/{icons*,gen-icons,check-font-budget}.ts`, `public/**`, `eslint.config.mjs`, `tests/{lint-fixtures,unit/email-golden}/**`, `tests/unit/email-preview-parity.test.ts` | — | AC1, AC2, AC9 |
| T2 | Componenti di base, `PageHeader`, `Ring`, `StackedBar`, `NoticeRow`, `Skeleton`, menu. `Chip` nell'uscita 2, quando serve | developer | `src/components/**` tranne `Theme*`, `(app)/layout.tsx` | nomi dei token (§3) | AC3, AC9 |
| T3 | Home, letture, "Fatto", rose e loro script | developer | `src/features/home/**`, `src/domain/home/**`, `(app)/{page,loading}.tsx`, `scripts/roses.ts`, `package.json`, `tests/integration/home.data.test.ts` | T1, T2 | AC5, AC6, AC11 |
| T4 | Altro e Opzioni; testata, titoli, parole e barre fisse in Percorso, Invitati, Regali, Guida, pagine pubbliche; `?compito=` | developer | `(app)/{altro,percorso,invitati,regali,guida}/**`, `(public)/**`, `src/features/{timeline,guests,gifts,guide,rsvp,invites,auth,accounts,invitations,notifications,email-*}/**` | T1, T2, FEAT-2026-028 | AC3, AC4, AC7, AC8, AC10 |
| T5 | Testata, titoli e parole in Soldi, Data e location, costi, onboarding, impostazioni | developer | `(app)/{budget,scelte}/**`, `src/app/onboarding/**`, `src/features/{budget,decisions,location-costs,other-costs,settings,onboarding}/**`, `src/domain/{location-costs,other-costs}/**`, `src/content/milestones/it.ts` | T1, T2 | AC4, AC8 |
| T6 | E2E, misure, schermate; documentazione | qa-engineer; technical-writer per `docs/` | `e2e/**`, `tests/{acceptance,integration}/**` (tranne `home.data`), `.github/workflows/ci.yml` (commenti), `docs/**`, `README.md` | T3-T5 | tutti |

Le prove accanto al codice sono di chi possiede la cartella. T1 e T2 possono iniziare prima del merge di FEAT-2026-028.

## Test plan
**Che cosa si rompe, e come resta utile**
| Prove | Perché | Come si aggiornano |
|---|---|---|
| `themes/{css,server,contrast}.test.ts`, `lib/contrast.test.ts` | 12 temi, un peso per titolo | 4 temi; coppie nuove con `soft`, `wineSoft`, `goldSoft`; stesse soglie |
| `ThemeGallery`, `proxy`, `appearance` (unit e integration) | nomi tolti | i nomi tolti diventano casi della traduzione, non si cancellano |
| 36 file `email-golden`, `icons.test.ts` | colore di Giardino | rigenerati; la differenza deve essere **solo** nei colori |
| `interactive`, `presentational`, `AppHeader.test.tsx`; e2e `{invitati.nav,guida.nav,degraded,layout,brand,altro,a11y}` | menu, nomi, logo in alto | stessi controlli sulle nuove voci, a 360 e 1280 px; il caso "nessuna voce Altro" si capovolge |
| `HomeScreen`, `model`, `home.data`; e2e `{home,home.time,partner,onboarding,cache}` | Home nuova | un caso per ogni stato di `design.md` §6; restano mezzanotte di Roma e cambio dell'ora |
| componenti ed e2e di costi, budget, inviti | "Budget", "Scelte" | solo la parola |
| `themes.spec.ts` (axe) | 12 temi | 4 temi × chiaro e scuro, stesse schermate più Altro: un terzo del tempo |

| Level | What | Cases | AC | Owner |
|---|---|---|---|---|
| Unit | traduzione | 12 nomi, maiuscole, vuoto, `<script>`; traduzione prima del controllo | AC1 | T1 |
| Unit | Home, menu, testata | ogni stato, nomi lunghi, 1.254 giorni, un solo sposo, sola lettura, un blocco che fallisce; voce accesa per ogni indirizzo | AC3, AC5, AC6 | T2, T3 |
| Unit | pesi | ogni WebP ≤ 30 KB, 8 file; `check:fonts` | AC11 | T1, T3 |
| Integration | dati | con `theme_id` = toscana: pagine, email e job, poi valore identico; la vecchia versione salva "toscana"; conflitto su "Fatto" | AC1, AC6 | T3, T6 |
| E2E | `nuova-grafica.spec.ts` | **tutte** le pagine a 320, 390, 768, 844×390, 1024, 1280, 1920: nessuno scorrimento laterale, un h1, ultimo elemento e focus sopra la barra, Cormorant mai sotto 20 px | AC3, AC8 | T6 |
| E2E | Home | "Fatto", Annulla, Apri, immagine bloccata, movimento ridotto; byte di caratteri e rose | AC5, AC6, AC11 | T6 |
| E2E | ospiti | `rsvp.*` e `inviti.*` verdi senza toccare testi attesi | AC10 | T6 |
| A vista | schermate | Home: ogni stato a 390 e 1280, stato normale alle 7 misure, chiaro e scuro. Altre pagine: 320, 390, 844×390, 1280 in Giardino chiaro e scuro. Altri 3 temi: Home, Altro, Soldi, pagina di risposta a 390 e 1280 | AC5, AC7-AC9 | designer |

Niente confronto automatico di immagini: i caratteri cambiano tra Mac e CI e darebbe falsi errori. WebKit: solo `cross-browser.spec.ts` di oggi.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional | `temi-e-aspetto.md` | 4 temi, tabella dei nomi tolti, logo nel menu |
| Functional | `home-e-novita.md`, `opzioni.md`, `panoramica.md` | riscritte: Home, Altro e Opzioni, menu su telefono e computer |
| Functional | `budget.md`, `scelte.md`, `README.md` | titoli "Soldi" e "Data e location"; nomi dei file invariati |
| Functional | `percorso`, `inviti`, `invitati`, `lista-nozze`, `onboarding` | nomi delle sezioni e "dove si trova" |
| Technical | `architettura.md`, `sviluppo-locale-e-test.md`, `ambienti-e-rilascio.md` | token, `--bar-space`, rose, 4 temi nelle prove, lista di controllo |
| ADR | `0014-temi-tradotti-in-lettura.md` | sì: un nome salvato non si toglie e non si riscrive |

`.adf/project.md` ("12 temi", "Scelte") lo aggiorna il coordinatore.

## Release plan
- Path: PR con etichetta `e2e-full` → anteprima Vercel con dati finti → merge → produzione. Il merge pubblica: **sì**.
- Migrazioni: nessuna. Interruttore: nessuno.
- **Rollback:** Instant Rollback di Vercel, poi revert della PR. Nessun dato da ripristinare: ognuno ritrova il tema salvato, e una scelta fatta nel frattempo esiste anche nella versione vecchia. Le email mandate restano leggibili: i loghi non cambiano nome.
- Dopo il deploy, in sola lettura: Home, Altro, Aspetto e una pagina di risposta su telefono e computer, chiaro e scuro; nessun tocco su "Fatto" o "Usa questo tema"; registro errori di Vercel pulito.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| A | Quattro temi; nomi salvati tradotti in lettura, mai riscritti | sviluppatore | 2026-12-24 |
| B | Niente "Ricordamelo": "Apri" | sviluppatore | 2026-12-24 |
| C | Pagina di risposta: solo colori, caratteri, pulsanti | sviluppatore | 2026-12-24 |
| D | "Soldi", "Data e location"; sotto "Altro" sul telefono, nel menu sul computer | sviluppatore | 2026-12-24 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|
| 2026-12-24 | Logo e nome in cima al menu e alle pagine, non in fondo | osservazione dello sviluppatore sui disegni | sviluppatore |
| 2026-12-24 | Cormorant Garamond servito da file locali (`next/font/local`, `src/themes/files/`) invece di due chiamate a `next/font/google` (§3) | gli inviti dichiarano la stessa famiglia con i file variabili e la Home ne carica il CSS: i nostri file venivano sostituiti (97 KB di caratteri sul telefono, ora 89-90 KB con la rosa) | Tech Lead |
| 2026-12-24 | Sulla Home "Risposte" conta solo gli ospiti, senza gli sposi (anello, riquadro, totale); senza risposte, stato vuoto. Invitati continua a contare gli sposi tra chi viene | REV-5: senza risposte la Home diceva 2 | Tech Lead |
| 2026-12-24 | §6 e Prestazioni: le letture nuove della Home non sono 5 richieste. Misurate: invitati e risposte 5, inviti 6, soldi 16, permessi 6. Gli inviti si leggono anche sul telefono, dove il riquadro è nascosto; con data assente, il giorno e dopo i riquadri non si leggono | REV-9 | Tech Lead |

## Outcome

- Online dal 2026-12-24 con la PR #45 (squash e3c7103), sì esplicito. Nessuna migrazione; deploy riuscito, CI di `main` verde, nessun errore a runtime nella prima ora.
- Guardata in produzione in sola lettura: Home (telefono e computer), Altro, Aspetto, Invitati.
- Subito dopo la coppia ha segnalato disallineamenti a computer, sfuggiti al controllo visivo: riquadri Sì / No / In attesa, "Lista" e "Ricevuti" nei Regali, pulsanti dei gruppi in Invitati. Corretti sul ramo `fix/riquadri-presenze` dopo una rassegna di 20 pagine, vuote e piene, a 1280 e 390 px; ora li misurano due prove nel browser.
- Aperto: telefono vero, a cura della coppia. Seconda uscita (Invitati, Soldi) e terza (Percorso, Data e location, Regali, Guida, Opzioni) da fare.
