# Architettura

Questo documento descrive come è costruita l'app. Le decisioni che la fissano sono in [ADR-0001](../adr/0001-stack-auth-ambienti.md).

## Stack

| Area           | Scelta                                                                                     | Note                                                                      |
| -------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Framework      | Next.js 16 (App Router), React 19, TypeScript in modalità strict                           | Server components e server actions. Il proxy è in `src/proxy.ts`          |
| UI             | Tailwind CSS v4, shadcn/ui (Radix), react-hook-form, zod 4                                 | Mobile first. Temi come variabili CSS su `[data-theme]`                   |
| Dati e accesso | Supabase: Postgres, Auth (password), RLS                                                   | `@supabase/ssr` per le sessioni nei cookie, `supabase-js` per le chiamate |
| Email          | `EmailSender` con quattro trasporti: `none`, `smtp` (solo locale e CI), `gmail`, `resend`  | In produzione uno solo: `gmail` senza dominio, `resend` con il dominio    |
| Hosting        | Vercel Hobby, regione `dub1` (Dublino); un solo progetto con ambienti Preview e Production | Il cron giornaliero è in `vercel.json`                                    |
| Database       | Supabase free, regione `eu-west-1` (Irlanda); un progetto di produzione e uno di staging   | Il progetto di staging contiene solo dati finti                           |
| Test           | Vitest, pgTAP, Playwright, axe                                                             | Vedi [Sviluppo locale e test](sviluppo-locale-e-test.md)                  |

Nessuno storage di file: R1 non carica file. Lo storage, quando servirà (R6), sarà Supabase Storage.

## Dove vive il codice

| Cartella              | Contenuto                                                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app`             | Route: pagine pubbliche `(public)`, onboarding, area `(app)`, route API del cron                                                                                    |
| `src/features`        | Logica per funzione: `auth`, `accounts`, `invitations`, `onboarding`, `timeline`, `decisions`, `location-costs`, `budget`, `home`, `notifications`, `jobs`, `guide` |
| `src/domain`          | Funzioni pure del dominio (Percorso, budget, costi delle location, promemoria), con `today` e `now` come parametri                                                  |
| `src/lib`             | Infrastruttura: client Supabase (`lib/supabase`), email (`lib/email`), configurazione (`app-config.ts`), orologio (`clock.ts`)                                      |
| `src/content`         | Contenuti: catalogo delle tappe, categorie di budget, frasi di stile, codici deboli                                                                                 |
| `supabase/migrations` | Migrazioni SQL, additive                                                                                                                                            |
| `supabase/tests`      | Test pgTAP                                                                                                                                                          |
| `scripts`             | Bootstrap, generazione dei temi, controllo dei font, keep-alive, controllo degli indirizzi di test                                                                  |

## Come arriva una richiesta

1. **`src/proxy.ts`** verifica la sessione con `getClaims()`, applica le intestazioni di sicurezza, rimanda al login o alla pagina "Questo spazio è su invito", e con errori di rete o con il servizio in pausa riscrive su `/servizio` senza leggere il database. Su `/rsvp/{token}` controlla anche la forma del token, chiama il gate delle conferme di presenza e risponde da sé con la pagina neutra 404 o con il 429 (vedi [Conferme di presenza](#conferme-di-presenza-rsvp)).
2. **Le pagine autenticate sono dinamiche.** Nessun dato utente viene messo in cache: una regola di lint vieta `use cache` nelle aree autenticate.
3. **Le scritture passano da server actions** con validazione zod. La server action chiama l'RPC o la tabella con il **JWT dell'utente**. Lo stato delle transizioni (per esempio scegliere una data) lo cambia una funzione SQL atomica.
4. **La decisione è del database.** Il codice non ricontrolla i permessi: se la RLS o la funzione dicono no, la richiesta fallisce.

## Autorizzazione

- **La Row Level Security e i privilegi di colonna sono l'unico confine di autorizzazione.** Il codice applicativo non decide chi può vedere o scrivere cosa.
- Ogni dato di dominio ha `wedding_id`. Le policy usano `public.has_permission(p_wedding_id, p_area, p_action)`, che incrocia `memberships` con `private.role_permissions`. Oggi il ruolo è solo `partner`; i ruoli futuri (famiglia, wedding planner) si aggiungono con nuove righe di mappatura, senza riscrivere le policy.
- L'API espone solo lo schema `public`. Lo schema `private` non è esposto.
- La **matrice delle scritture** dice cosa il client può scrivere direttamente (vedi [Modello dati](modello-dati.md#matrice-delle-scritture)). Il resto passa da RPC o trigger.
- Le funzioni eseguibili dal ruolo `authenticated` sono una allowlist verificata da un test. Il ruolo `anon` non ha funzioni.

## La chiave segreta

`SUPABASE_SECRET_KEY` bypassa la RLS. Per questo:

- è letta solo in `src/lib/supabase/admin.ts`, marcato `server-only`;
- una regola ESLint permette di importare `admin.ts` solo da sette ambiti: login e bootstrap (`features/auth/{login,bootstrap}.ts`), operazioni sugli account (`features/accounts/admin-ops.ts`), job (`features/jobs/**`), disattivazione email (`app/(public)/email/**`), pagina pubblica RSVP (`features/rsvp/public-rpc.ts`, solo le RPC pubbliche della pagina, incluso `rsvp_gift_choose` da FEAT-2026-016); recupero del codice (`features/auth/recovery.ts`, FEAT-2026-020, ADR-0009: solo `recovery_take`, `generateLink` di tipo recovery, la riga del membro e tema e testi del suo matrimonio); servizio email (`lib/email/service-store.ts`, FEAT-2026-026, ADR-0010: solo `email_service_read` e `email_service_report`);
- avvisi sul telefono (FEAT-2026-039, ADR-0022): il decimo ambito è `features/alerts/push-store.ts`, solo le funzioni `push_*` del server.
- in produzione legge **solo** le tabelle con un `grant select` esplicito e non ne scrive nessuna: vedi [Modello dati](modello-dati.md#letture-della-chiave-segreta-feat-2026-022);
- la stessa chiave è anche la chiave HMAC del limitatore di login (vedi [Sicurezza](sicurezza.md#r27--residui-del-limitatore-e-del-bootstrap)).

## Configurazione

`src/lib/app-config.ts` legge le variabili **a runtime**, con accesso `process.env[...]`, mai con un letterale `NEXT_PUBLIC_*` che il bundler inlinerebbe. Così la stessa build può girare con configurazioni diverse (per esempio i server e2e `degraded` ed `email-off`). Gli errori dicono quale variabile manca, mai il valore.

Le variabili e i loro valori per ambiente sono nel [runbook](ambienti-e-rilascio.md#variabili-dambiente).

## Orologio iniettabile

- Le funzioni di dominio ricevono sempre `today` e `now` come parametro. Non chiamano `new Date()` da sole.
- Solo ai bordi (server component, server action, job) si chiama `getNow()` di `src/lib/clock.ts`.
- `getNow()` legge il cookie `r2y-test-now` **solo se** `E2E_CLOCK=1` **e** la variabile `VERCEL` non è definita. Il doppio controllo impedisce che il tempo di test si sposti in produzione.
- "Oggi" per scadenze e conto alla rovescia è calcolato nel fuso di Europe/Rome.
- L'aritmetica delle date è solo di calendario (mesi con adeguamento a fine mese, poi settimane e giorni). TypeScript e SQL usano gli stessi casi di test (`tests/fixtures/date-offset-vectors.json`).

## Email

Tutto passa da `EmailSender`. `loadEmailService()` (`src/lib/email/service.ts`) è l'unico interruttore e risponde `on`, `off` o `unknown`: con `EMAIL_TRANSPORT=smtp` (locale e CI) o `none` vince la variabile, altrimenti vale il servizio scelto nell'app (Gmail o Resend, password o chiave cifrata nel database, ADR-0010). Con le email spente si usa `NullSender`. `smtp` è rifiutato in `VERCEL_ENV=production`. Dettagli in [Email e job](email-e-job.md).

Il recupero del codice fa eccezione dal FEAT-2026-020 (R-16): Supabase Auth crea solo il link (`auth.admin.generateLink`), e l'email la compone e la manda l'app dopo la risposta (`after()`), con i limiti di `recovery_take`. Nessun template e nessun SMTP in Supabase (ADR-0009).

## Stati di servizio

Se Supabase è in pausa o non risponde, il proxy e il layout riscrivono su `/servizio`, una pagina che non legge il database. `global-error.tsx` è autosufficiente e non importa dati.

## Modulo invitati (`guests`)

Costruito come budget e Percorso, senza dipendenze nuove. Le regole sui dati personali sono in [ADR-0002](../adr/0002-dati-personali-invitati.md).

| Parte        | Dove                                                                    | Cosa fa                                                                                                                                                                                                                                                                                                                                                 |
| ------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dominio puro | `src/domain/guests`                                                     | Conteggi per categoria e lato, filtri, duplicati, validazioni, `bandOf`, occupazione dei tavoli. Nessuna chiamata di rete                                                                                                                                                                                                                               |
| Letture      | `src/features/guests/data.ts`, `tables-data.ts`                         | Gruppi, tavoli e invitati (anche eliminati) con `all-pages.ts`, ordinati per `id`, senza tetto. Una tabella non ancora migrata dà `not_migrated`                                                                                                                                                                                                        |
| Scritture    | `actions.ts`, `tables-actions.ts`                                       | Server action con zod e `ActionResult`. Modifiche da modulo con `versionedUpdate` e `ConflictDialog`; assegnazioni rapide con `update` diretto; massa e Annulla con `guests_bulk` e `guests_bulk_undo`; eliminazione logica con `deleted_at`; `DELETE` fisico solo per "Elimina definitivamente" e "Svuota"                                             |
| Navigazione  | `src/components/AppNav.tsx`, `HelpLink.tsx`, `src/app/(app)/layout.tsx` | Sotto 1024 px cinque voci (Home, Percorso, Invitati, Soldi, Altro); da 1024 sette, con Regali, Data e location e Opzioni (vedi [Lista nozze](#lista-nozze-gifts) e [Nuova grafica](#nuova-grafica-feat-2026-029-uscita-1)). Invitati è nascosta senza permesso `guests/read`; `/invitati` senza permesso mostra il pannello "Questo spazio è su invito" |

Limiti per non rompere il rendering e il body delle server action:

- liste a 100 righe per volta, con "Mostra altre 100"; i gruppi grandi sono chiusi;
- `guests_bulk`: 1000 id per chiamata, e il client lavora a lotti; la selezione totale ha un tetto di 5000 id.

Gli errori mostrano codici e messaggi fissi. Né il database né il server restituiscono `message` o `details` di Postgres, perché possono contenere la riga.

## Lista nozze (`gifts`)

Costruito come il modulo invitati: dominio puro, letture e scritture con server action e il database che decide con RLS. Il modello è in [Modello dati](modello-dati.md#lista-nozze-feat-2026-009), le regole di sicurezza in [Sicurezza](sicurezza.md#lista-nozze-feat-2026-009).

| Parte        | Dove                                                                        | Cosa fa                                                                                                                                                                                                                                                                                          |
| ------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dominio puro | `src/domain/gifts`                                                          | `state.ts` (stato di un regalo), `fund.ts` (progresso di una quota, percentuale per difetto), `summary.ts` (riepilogo, eliminati esclusi), `received.ts` (fuori lista, ordine, da ringraziare, voci idonee), `validation.ts` (limiti e regole usati da zod e dai test). Nessuna chiamata di rete |
| Letture      | `src/features/gifts/data.ts`                                                | `loadGifts` legge voci e ricevuti, eliminati compresi, con `allPages` e dedup per id, senza tetto. `loadGiverSuggestions` legge i nomi di invitati vivi e gruppi solo con `guests/read`; qualsiasi errore dà `[]`. Tabella assente: `not_migrated`                                               |
| Scritture    | `actions.ts`, `schemas.ts`, `field-labels.ts`                               | Server action con zod. Modifiche con `versioned()` e `ConflictDialog` (valori leggibili da `field-labels.ts`); `mapGiftsError` traduce i codici stabili in messaggi fissi. "Oggi" da `getNow()` e `todayInRome`; `revalidatePath('/regali')`                                                     |
| Interfaccia  | `src/app/(app)/regali/` (`page`, `loading`, `error`), `src/features/gifts/` | `GiftsScreen` con riepilogo, schede "Lista" e "Ricevuti" (due colonne da 1024 px), pannelli, fogli e dialoghi                                                                                                                                                                                    |
| Navigazione  | `src/components/AppNav.tsx`, `nav-routes.ts`, `nav-visibility.ts`           | Voce "Regali" (`GIFTS_HREF` = `/regali`), da 1024 px nel menu e sotto dentro "Altro"; nascosta con `hiddenHrefs` (vedi sotto)                                                                                                                                                                    |

Regole del modulo:

- **Importi.** Interi in centesimi da 0 a 1e11. Il riepilogo somma in `number`: il massimo è 1.000 × 1e11 = 1e14, sotto 2^53 (P5). Le somme si mostrano solo, non si salvano.
- **Limiti.** 200 voci vive e 1.000 ricevuti vivi, controllati dall'app con un conteggio prima dell'inserimento (BR8). Il database non li conta: due partner insieme possono superarli di uno, senza danni.
- **Date.** "Non nel futuro" lo controlla l'app con `getNow()`. Il database controlla solo `thanked_on >= received_on` (P4).
- **Link.** Il link è testo. Si apre con `<a target="_blank" rel="noopener noreferrer">` e mai con `next/link`, così non c'è prefetch.
- **Dati di terzi.** Nessun legame con `guests`: "Da chi" è testo libero (BR6). Soldi non viene toccato (BR7).

**Menu.** `NAV_ITEMS` contiene "Regali" con l'icona `Gift`, "Data e location" (`/scelte`) e "Opzioni" (`/altro`) solo da 1024 px, e "Altro" (`/altro`) solo sotto. Sono due collegamenti distinti verso `/altro`, perché `aria-current` cambia con la larghezza: vale la larghezza, non l'orientamento. Un solo `<nav data-app-nav>`. `AppNav({hiddenHrefs})` nasconde le voci senza permesso. `navVisibility(db)` fa due `has_permission` in parallelo (`guests`, `gifts`), ciascuna per sé, con un tempo massimo di 1,5 s. È fail-open: solo un "no" esplicito nasconde una voce (P6). La regola di larghezza della barra (DES-9) è: `li` con `flex-auto min-w-11`, etichetta `whitespace-nowrap`, testo a 11 px sotto 360 px e 12 px da 360 px. A 320 px, nel caso peggiore (Work Sans), le voci occupano circa 315 px; misura da riverificare in F3.

**Compatibilità.** Codice nuovo su schema vecchio: `has_permission('gifts')` è falso, quindi la voce non compare; l'URL diretto mostra `not_migrated`. Codice vecchio su schema nuovo: le tabelle e le righe dei permessi vengono ignorate.

**Guida.** Il pulsante Aiuto della pagina deve puntare a `/guida/lista-nozze`. La voce `/regali` in `HELP_PAGES` (`src/components/HelpLink.tsx`) è da aggiungere: To be confirmed in F3.

### Lista sulla pagina pubblica (FEAT-2026-016)

La parte della lista per gli invitati sta nella stessa pagina `/rsvp/{token}`, senza pagina né token nuovi.

- **Invitato.** `src/features/rsvp/public/GiftSection.tsx` è la sezione (`id="lista-nozze"`), montata fuori dal modulo risposte. `gifts.ts` contiene `pickGifts`, che tiene solo le chiavi del contratto e scarta le altre. `src/features/rsvp/gift-actions.ts` è la server action di scelta: senza JavaScript risponde 303 (PRG), con JavaScript restituisce lo stato; non scrive log con token o id. `public-rpc.ts` espone `rsvp_page` (blocco `gifts`) e `rsvp_gift_choose`.
- **Coppia.** `src/features/gifts/`: `VisibilitySwitch.tsx` (interruttore), `RemoveReservationDialog.tsx` (Togli prenotazione), `reservations.ts` (lettura delle scelte e RPC di rimozione e ripristino). Le scelte compaiono in `ItemRow` e in `ItemsPanel`.
- **Regola di sicurezza.** La lista esce dalla pagina solo con l'interruttore acceso, e senza riga in `gift_settings` è acceso. Dettagli in [Sicurezza](sicurezza.md#lista-nozze-sulla-pagina-pubblica-feat-2026-016).

## Conferme di presenza (RSVP)

Il link personale è l'unica area pubblica con dati di terzi. Le regole di accesso sono nell'[ADR-0003](../adr/0003-link-rsvp-token-derivato-accesso-pubblico.md), la sicurezza in [Sicurezza](sicurezza.md#pagina-pubblica-rsvp-adr-0003).

| Parte           | Dove                                                                  | Cosa fa                                                                                                                                                                                                                                                                                          |
| --------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Token           | `src/features/rsvp/token.ts`                                          | Token derivato da `RSVP_LINK_SECRET` e dall'id del link; forma, hash e URL. Il segreto si legge con `readRsvpLinkSecret()` in `app-config.ts`                                                                                                                                                    |
| Bordo pubblico  | `src/proxy.ts`, `public-rpc.ts`, `limiter.ts`                         | Il proxy chiama `rsvp_gate` con timeout di 3 secondi, fail-open. Un blocco dà 429 con `Retry-After`; un link che non funziona dà la 404 neutra scritta a mano (`neutral-html.ts`). Il proxy imposta `x-r2y-theme` con il tema del matrimonio e toglie quella del client                          |
| Pagina pubblica | `src/app/(public)/rsvp/[token]/`, `src/features/rsvp/public/`         | Pagina senza JavaScript obbligatorio, con `RsvpShell` e il modulo con `submitRsvp`. `not-found` non esiste: la neutra è del proxy, e la pagina mostra `LinkUnavailable` in 200 se il gate scade, se un invio arriva su un link morto o revocato durante la compilazione (ADR-0003, Arbitrato S3) |
| Lato coppia     | `src/features/rsvp/actions.ts`, `data.ts`, `view.ts`, `LinkSheet.tsx` | Azioni sui link (crea, copia, rigenera, revoca, "Condiviso il"), stati calcolati in `view.ts`, lettura di `rsvp_status`                                                                                                                                                                          |

Scritture della coppia (PR2, ADR-0004): risposta a mano, Segna presenza, Annulla, scadenza e avviso data passano dalle RPC `rsvp_set_response`, `rsvp_mark_presence`, `rsvp_restore_responses`, `rsvp_set_deadline`, `rsvp_dismiss_date_notice`. Le azioni sono in `src/features/rsvp/actions.ts` e `data.ts`. La UI sta in `src/features/guests/GuestSheet.tsx` (sezione Presenza), `SelectionBar.tsx` e in `src/features/rsvp/` (`ResponseFields.tsx`, `ResponseConflict.tsx`, `MarkPresenceDialog.tsx`, `use-presence-actions.ts`, `DeadlineSheet.tsx`, `DateNotice.tsx`). `loadRsvp` legge la chiave `responses_until`: senza di lei (schema vecchio) le scritture sono nascoste (`writesReady` falso). La pagina pubblica mostra la sola lettura quando la scadenza è passata (`rsvp_page` con `deadline`), e `rsvp_submit` rifiuta l'invio tardivo prima di scrivere.

Regole di invariante: `p_now` arriva dal server (`resolveNow()`) e mai da un parametro del client; il cookie di test `r2y-test-now` vale solo con `E2E_CLOCK` e senza `VERCEL`. Le RPC pubbliche sono solo per `service_role`. La pagina pubblica non ha un `loading.tsx`, perché uno streaming darebbe 200 a un link morto.

## Costi delle location (`location-costs`)

Costruito come il modulo invitati: dominio puro, letture e scritture con server action, e il database decide con RLS e RPC. Il modello è in [Modello dati](modello-dati.md#costi-delle-location-feat-2026-006), la sicurezza in [Sicurezza](sicurezza.md#costi-delle-location-feat-2026-006).

| Parte        | Dove                                                                                                                                                                                                               | Cosa fa                                                                                                                                                                                                                                                                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dominio puro | `src/domain/location-costs`                                                                                                                                                                                        | `estimate.ts` (totale in `bigint`, stati, righe), `people.ts` (fonte e predefinita del numero, fascia), `items.ts` (validazione di `cost_items` come il database), `budget-link.ts` (stati del collegamento, `plannedFor`, `followedCents`, `agreedChange`), `text.ts` (testi delle righe e del conflitto). Nessuna chiamata di rete                                          |
| Letture      | `src/features/location-costs/reads.ts`, `data.ts`                                                                                                                                                                  | `loadEstimateContext` (sonda su `location_estimates` e RPC `location_estimate_counts`), `loadBudgetLinks`, `loadLinkedLocations` (solo se ci sono voci collegate)                                                                                                                                                                                                           |
| Scritture    | `actions.ts`, `data.ts`, `schemas.ts`                                                                                                                                                                              | Server action con zod. `setEstimate` aggiorna la riga, o la inserisce se il matrimonio non ce l'ha ancora, mandando solo le colonne cambiate, senza controllo di versione (vince l'ultimo); la voce della location in Soldi la scrive il foglio del fornitore (`src/features/suppliers/`), con `plannedCents` di `loadOffer`; il previsto di una voce collegata non si scrive, si calcola alla lettura |
| Scelte       | `src/features/location-costs/` (`CostsSection`, `EstimateSummary`, `CostBreakdown`, `GuestCountDialog`, `CostCompare`, `BudgetLinkControl`, `BudgetLinkDialog`, `EstimateChangedHint`) e `src/features/decisions/` | Il foglio ospita `CostsSection`, le card e il dettaglio mostrano le viste del totale, `CompareOptions` aggiunge le righe di costo. Etichette del conflitto e dello storico in `field-labels.ts`                                                                                                                                                                             |
| Budget       | `src/features/budget/` (`CategoryDetail`, `ItemSheet`, `data.ts`)                                                                                                                                                  | `EstimateChangedHint` (stato del collegamento e avviso sul prezzo concordato) nella voce collegata, passato come slot a `ItemSheet`. `loadBudget` con `withLinkedLocations` mette nelle voci **Previsto** la stima di adesso. La lettura del Budget carica le location collegate                                                                                            |

Regole del modulo:

- **Importi.** Centesimi interi 0..1e11 nel database e nel dominio. Il totale si calcola in `bigint`, senza float, e solo dove si mostra: non si salva, non si esporta e non passa come prop. Un `bigint` non si serializza nel passaggio server → client, quindi le viste ricevono prezzi e costi come numeri JSON. `formatEuroBig` in `src/lib/money.ts` formatta un `bigint` in modo esatto oltre 2^53.
- **Tetto del Budget.** Nel dominio (`BUDGET_CAP`) e nel database il Budget accetta fino a 1e11 centesimi (€ 1 miliardo). Oltre, "Porta in Soldi" di un costo è disattivato con il motivo, il fornitore della location salva solo i contatti se non c'è un prezzo, e l'avviso di stima cambiata non compare.
- **Lettura tollerante, scrittura rigida.** `costItemsFromJson` scarta in lettura gli elementi non validi, così una riga anomala non fa crollare la pagina. La sola via di scrittura è `validateCostItems`, che accetta esattamente ciò che accetta il database.
- **Stime non salvate.** Il numero per le stime è la fonte e i numeri scritti a mano. La fonte predefinita si calcola ogni volta. Le letture dei conteggi passano dalla RPC, mai da righe di invitati.

Compatibilità nei due sensi (ARC-1):

- **Codice nuovo su schema vecchio.** La sonda su `location_estimates` dà `writesReady = false` solo per "tabella assente" (`PGRST205` o `42P01`): ogni altro errore resta un errore di caricamento. Le scritture sono nascoste, `cost_cents` diventa un costo virtuale "Costo indicativo" di sola lettura, e senza la RPC il numero è "Numero non disponibile".- **Interruttore "Conta anche chi viene solo al party" (FEAT-2026-017).** `loadEstimateContext` fa in più la sonda RPC `location_cost_items_level` nello stesso `Promise.all`: il risultato è `partyCostsReady`. Solo `PGRST202` o `42883` (funzione assente) danno `false` e nascondono l'interruttore; ogni altro errore è un errore di caricamento. Il dominio resta puro: `estimate.ts` e `text.ts` contano le persone solo al party e scrivono le righe, senza salvare nulla. Il client manda `cost_items_writer = 3` quando il foglio (o la riga del conflitto) mostra un costo acceso; 2 se mostra solo un `per_unit` (`src/features/decisions/data.ts`); lo schema lo accetta con la guardia di livello 3 (vedi [Modello dati](modello-dati.md#chi-viene-solo-al-party-feat-2026-017)). Con lo schema vecchio l'interruttore è nascosto, il totale è quello di prima e nessun costo acceso può essere creato.
- **Codice vecchio su schema nuovo.** `cost_cents` resta leggibile e scrivibile, le colonne nuove hanno un default, `budget_items` è letto con `select *` e inserito senza collegamento. Un rollback dell'app mostra i costi che c'erano prima. Lo schema non torna indietro.
- **Rilascio.** Migrazione e deploy partono insieme al merge. Nei minuti di differenza valgono le regole sopra.

## Operatori nel totale (FEAT-2026-015)

Gli operatori dei fornitori (`other-costs`) entrano nella stima di ogni location (`location-costs`) con il prezzo operatori. Dove vive cosa:

- **Dominio puro**: `src/domain/other-costs/operators.ts` ha `countedOperators`, lo specchio della regola di conteggio. Il conteggio di `src/domain/location-costs/estimate.ts` aggiunge la riga "Operatori" (numero × prezzo, in centesimi) senza salvare nulla.
- **Lettura**: il numero contato arriva da `location_operator_count()` (area `decisions`, solo con `decisions/read`), quindi un partner che legge le stime vede lo stesso totale anche senza `budget/read`. L'elenco per fornitore si legge sotto la RLS del Budget e compare solo con `budget/read`.
- **Scrittura**: la sezione "Operatori" del foglio di un costo (`OperatorsSection`) salva subito gli operatori di un costo esistente; su un costo nuovo li salva insieme al costo con l'RPC `create_other_cost_with_operators`, in una sola transazione. Il prezzo operatori segue il percorso di scrittura delle location (area `decisions`).
- **Nessuna scrittura fra aree**: il conteggio non si salva e non ci sono trigger che aggiornano una area dall'altra. Ogni nuovo numero derivato dall'area `budget` che attraversa le aree richiede un ADR (vedi [ADR-0007](../adr/0007-operatori-conteggio-fra-aree.md)).
- **Feature probe**: `operatorsReady` nasconde sezione, riga, riepilogo e prezzo se lo schema non è ancora pronto, e lascia i totali come oggi.

Dettagli di tabelle, guardie e codici di errore in [Modello dati](modello-dati.md#operatori-dei-costi-feat-2026-015).

## Sala, posti e sposi (FEAT-2026-010)

Decisione: [ADR-0005](../adr/0005-righe-di-sistema-posti-e-versione-per-colonna.md). Niente librerie nuove: il trascinamento usa i pointer events, la stampa è solo CSS.

- **Dove sta il codice.**
  - Dominio puro in `src/domain/guests/`: `room.ts` (griglia 48 × 30, ingombri, primo spazio libero, `touchingPairs`, `canDrop`), `seats.ts` (capienza, posti, "Senza posto"), `seating.ts` (neonati con posto), `spouses.ts` (`isEmptyList`, BR13). Test unitari accanto a ogni file.
  - Interfaccia in `src/features/guests/`: `RoomView` (vista e URL `?vista=sala`), `RoomMap`, `MapTable`, `MoveBar`, `UnplacedList`, `TouchBanner`, `RoomPrint`, `TableSheet`, `SeatList`, `ChangeSeatDialog`, `WitnessesSwitch`, `GuestSheet`.
- **Sovrapposizioni controllate dall'app.** Ogni azione di posizione (sposta, posiziona, posiziona tutti, crea, Annulla, ripristino) rilegge sul server i tavoli vivi del matrimonio e applica `canDrop`. Un punto occupato è rifiutato con `spot_taken`. Il database non controlla le sovrapposizioni. Restano due casi, la corsa tra due partner e un tavolo che cresce: non si impediscono, e l'avviso di "tavoli che si toccano" (`touchingPairs`) li segnala. Nessuno spostamento automatico.
- **Ritento sul deadlock.** Il database può rispondere `40P01` in rari ordini incrociati di lock (persona → tavolo contro tavolo → persone). `retryDeadlock` in `src/features/guests/data.ts` riprova la scrittura una sola volta: la transazione precedente è stata annullata per intero, quindi il nuovo tentativo è sicuro. Un secondo `40P01` diventa l'errore `busy`.
- **Lettura a tre livelli dello schema.** `loadGuests` prova le colonne di M2 (`m2`), poi quelle di M1 (`m1`), poi quelle di R-03 (`r03`), e restituisce `schemaLevel`. Solo l'errore `42703` (colonna mancante) fa passare al livello successivo; un altro errore di sonda è un errore di caricamento. Il client scrive una colonna nuova solo se il livello la prevede e solo se il valore cambia.
  - Sotto `m2` la Sala mostra "Sala non ancora pronta".
  - Il codice vecchio sullo schema nuovo non conosce gli sposi: le regole stanno nel database, e il contratto `old-client` le prova via HTTP (To be confirmed: ancora in lavorazione con i test di QA, vedi la sezione di test).
- **"Posiziona tutti".** `spreadAll` (`src/domain/guests/room.ts`) calcola spazio e gruppo da **tutti** i tavoli vivi, non solo da quelli da mettere: due partner che toccano insieme ottengono gli stessi posti. Per lo stesso motivo ogni tavolo prende lo spazio più largo che lascia posto a tutti quelli dopo, senza ricominciare da capo quando la sala è piena. "Posiziona" di un tavolo solo usa ancora il primo spazio libero.
- **Stati di sola lettura.** `canWrite` arriva dal server. Senza permesso di scrittura la sala non ha trascinamento, tastiera, "Sposta", "Posiziona", "Cambia posto" né interruttori.
- **Vista nell'URL.** `?vista=sala` apre Invitati sulla scheda Tavoli con la Sala. Con `history.pushState`, ricaricando e con Indietro si resta sulla vista. Un valore non valido mostra l'Elenco.
- **Stampa.** `window.print()` con CSS `@media print` (A4 orizzontale, bianco e nero). Barra, pulsanti e vista sono `print:hidden`.
- **Stato in locale.** "Mostra nomi" sta in `localStorage`, e non entra nel database.

## Inviti animati (FEAT-2026-026, uscita 2, ADR-0012)

L'invito si disegna **nel browser**, con three.js, da un solo dato di partenza: `InviteContent`. Non si crea nessun file sul server e non se ne conserva nessuno.

- **Cartelle.** `src/domain/invites` è puro (stili e 29 insiemi di colori in `styles.ts`, quattro per Fioritura e cinque per gli altri, con "Papavero e cachi" in tutti; testi e regole in `texts.ts`, nomi e ordine in `names.ts`, `layoutNames` in `layout.ts`, contrasto in `contrast.ts`, `buildInviteContent` in `content.ts`). `src/features/invites` ha `scene` (motore e sei scene), `public` (strato dell'invitato), `couple` (scheda Inviti e anteprima), più `data.ts`, `actions.ts` e `fonts.ts`.
- **Scene.** Ogni scena è una funzione pura del tempo: `update(t, time, camera)`. Contratto del motore: `createStage(canvas, opts) → { load(content), draw(t, time), resize(), stats(), dispose() }`; un solo stage vivo per pagina, `dispose` libera tutto, contesto WebGL compreso. Il rilievo morbido è disegnato con le ombre del canvas (`blurred`), perché Safari non ha `filter` sul canvas.
- **Carta ferma.** Ogni invito ha una versione HTML/CSS (e SVG inline) negli stessi stili e colori, usata come ripiego: "riduci movimento", niente WebGL, WebGL perso, risparmio dati, animazione non partita entro 5 secondi dal tocco (`START_LIMIT_MS`) o 10 dall'arrivo (`LOAD_LIMIT_MS`), JavaScript assente. Il test di contrasto sulle 29 combinazioni gira su `styles.ts`.
- **Pagina dell'invitato.** Il server decide: lo strato c'è solo se nessuno ha risposto, le risposte sono aperte e manca `?esito`. Rende il caricamento a tema (con la busta chiusa e i nomi nascosti sotto) e sotto le risposte; `Salta` è un'ancora, quindi funziona anche prima dell'idratazione. `inert` solo dopo l'idratazione. Con `invitation: null` la pagina è quella di prima e non importa nulla di nuovo. Se lo strato cade, un confine d'errore lascia le risposte.
- **Caricamento pigro.** `player.ts` fa `import("../scene/stage")` dentro un effetto: motore e **la sola scena scelta**, non le altre. Parte dopo l'idratazione; mai con "riduci movimento", con il risparmio dati o senza un invito mandato. La scheda Inviti dell'app è un suo chunk (`next/dynamic`): l'elenco e la sala non lo scaricano.
- **Caricamento a tema (FEAT-2026-039).** Un disegno SVG/CSS per stile (`public/Loading.tsx`, `loading.module.css`), disegnato dal server: `InviteStage.tsx` lo passa allo strato client (`InviteLayer.tsx`), quindi all'invitato non costa script. Lo stato (`state.ts`, `waitOf`) lo tiene almeno 700 ms (`MIN_LOADING_MS`), lo sfuma in 200 ms (`LOADING_FADE_MS`) e solo dopo mostra la scena con "Apri": mai due immagini insieme. Sotto il caricamento la scena fa un solo disegno fermo e comincia a muoversi quando è sullo schermo (`player.idle()`): disegnare ogni fotogramma da nascosta teneva occupato il dispositivo, e su uno lento il caricamento non finiva. La busta piatta è il ripiego: risparmio dati, motore che non si scarica o non parte, 10 secondi dal primo disegno (l'animazione è allora abbandonata). Lo script che gira prima di React (`early.ts`) mette lui il ripiego (`data-flat`) se la pagina non si idrata in tempo. Con "riduci movimento" o senza JavaScript il caricamento non si vede. L'anteprima della coppia lo mostra solo alla prima preparazione e dopo 10 secondi torna alla carta ferma, lasciando arrivare l'animazione più tardi.
- **Qualità.** Una media su 1 secondo: sotto 28,5 fps scende di un gradino (densità 2, 1,5, 1, poi senza bagliore); sotto 20 all'ultimo gradino, o con il contesto perso, passa alla carta ferma (`scene/quality.ts`).
- **Caratteri.** `next/font` con `preload: false`; si caricano con i testi veri per i glifi estesi ("Zoë", "Łukasz"). La famiglia italiana non ha "Ł": quel testo passa intero a Cormorant.
- **Anteprima e invio.** L'anteprima della scheda e del foglio è la stessa animazione viva con gli stessi dati (`InvitePreview`), non un video. Il foglio "Link di {nome}" la carica solo quando serve (`lazy`). Al tocco di Copia link, Condividi o WhatsApp il segno parte **prima** dell'uscita (BR16); `askMark` aspetta la risposta 15 secondi e poi la considera persa.
- **Musica.** `src/features/invites/music/sound.ts` è l'unico punto che suona: un brano alla volta nella pagina, `arm()` dentro il tocco (Safari lo chiede), `play()` quando parte l'apertura, silenzio con la pagina nascosta. `MusicPicker` serve la scheda **Musica** e il foglio del save the date. Nel video `files/music.ts` legge i pacchetti AAC del file già pronto e il muxer li mette accanto alle immagini, senza ricodificare; 0,8 secondi di silenzio coprono l'invito chiuso. Lo carica `runner.ts`, prima di `makeVideo`.
- **Provenienza dei brani.** Mendelssohn, Wagner e Pachelbel sono di pubblico dominio; La promessa, Primo ballo e Viva gli sposi sono originali. Tutti sono stati suonati per questa app con i campioni di VSCO 2 Community Edition (Versilian Studios, licenza CC0): nessuna registrazione altrui, nessun diritto da pagare.
- **Budget e controlli** (script in `scripts/`, comandi in [Sviluppo locale e test](sviluppo-locale-e-test.md#inviti-animati-feat-2026-026)):
  - `npm run check:invite`, dopo la build: motore e scene che scarica un invitato ≤ 180 KB gzip (misurati 163 KB con tutte e sei; fino a FEAT-2026-039 il conto comprendeva per errore anche video, GIF e fogli della coppia, con un limite di 230); nulla del motore nel primo caricamento di `/rsvp/[token]`, `/invito/[token]` e `/invitati`; nessuna pagina precarica un carattere dell'invito.
  - `npm run check:fonts`: i caratteri dell'invito ≤ 130 KB latin (misurati 87); per i temi conta solo i pesi dichiarati dal tema.
  - `npm run check:flashes`: al massimo 2,5 lampeggi al secondo in ogni colore, sui fotogrammi veri; serve una GPU, gira sul computer dello sviluppatore.
  - `npm run invite:sheet`: i 29 ultimi fotogrammi su un'immagine, per il giudizio del designer; anch'esso in locale.
- **Prestazioni.** Una lettura in più per caricamento (`rsvp_page` già estesa), in parallelo con quelle del layout.

### Video in chat e inviti mandati (uscita 3, ADR-0013)

Il video si crea **nel browser** dalla stessa scena e dallo stesso `InviteContent`; al server vanno solo i dati della copia. Regole in [Sicurezza](sicurezza.md#inviti-mandati-e-video-feat-2026-026-uscita-3), tabelle e funzioni in [Modello dati](modello-dati.md#inviti-mandati-m3-uscita-3-adr-0013), motivi nell'[ADR-0013](../adr/0013-inviti-mandati-ed-email-agli-invitati.md).

- **`src/features/invites/files`.** `encoder.ts` prova davvero il codec H.264, perché Safari può dire sì e non dare fotogrammi; `video.ts` disegna, codifica e chiude l'MP4 con `mp4-muxer`; `runner.ts` prepara un video alla volta e tiene al massimo due file (quello sullo schermo e il prossimo), si ferma a pagina nascosta e carica `video.ts` solo quando serve; `share.ts` copia il testo, fa partire il segno e apre la condivisione nello stesso tocco.
- **Invio.** `couple/send-invite.ts` (puro) ricava carta, messaggio e copia dalla risposta di `invite_prepare`; `use-invite-send.ts` gestisce segno, risposta persa e annullamento. Li usano il foglio `SendInviteSheet`, il foglio del link (`src/features/rsvp/LinkSend.tsx`: Copia link, Condividi, WhatsApp) e la coda (`QueueInvites.tsx`, `QueueSlot.tsx`): ogni invio di un invito lascia una copia.
- **Archivio e "Da rimandare".** `src/domain/invites/sent.ts` (puro) ridisegna una copia e ne confronta i dati con quelli di oggi; `couple/marks.ts` dà un solo segno per destinatario; `SentInvites` mostra "Com'era". Le letture sono in `sent-data.ts`.
- **Un disegno vivo per pagina.** Mentre si prepara un video l'anteprima diventa la carta ferma.

### Email agli invitati (uscita 4, ADR-0013)

Il browser disegna la GIF, il server compone e manda. Esiti e trasporti in [Email e job](email-e-job.md#email-agli-invitati-feat-2026-026-uscita-4), tabelle in [Modello dati](modello-dati.md#email-agli-invitati-m4-uscita-4-adr-0013), controlli in [Sicurezza](sicurezza.md#email-agli-invitati-feat-2026-026-uscita-4).

- **Route e non server action:** `POST /api/inviti/email` (`src/app/api/inviti/email/route.ts`, `maxDuration = 60`), perché le action si fermano a 1 MB. La logica è in `src/features/invites/email/send.ts`: controlla, prenota, manda, scrive l'esito. Con `after()` il lavoro finisce anche se il browser se ne va.
- **Un solo compositore.** `email/compose.ts` serve all'invio e all'anteprima (`preview-action.ts`): ciò che si vede è ciò che parte. Nell'anteprima `cid:invito` diventa un `data:`.
- **Ciò che era sullo schermo.** L'impronta della carta copre i dati disegnati; `email/seen.ts` copre oggetto, testo, scadenza e indirizzo. Se qualcosa è diverso la route risponde `changed` prima di prenotare. Trova un cambio del partner, non è una protezione.
- **GIF.** `files/gif.ts` (`gifenc`, caricato solo quando serve): 600×750 (mostrata a 360), 70 momenti, 8,5 s, una volta sola, 2,7-3,9 MB, al massimo 4 MB. `files/gif-writer.ts` scrive il file: tavolozze di 255 colori ogni 7 immagini e una compressione che accetta colori quasi uguali, così i petali e le ombre non diventano a fasce; l'ultima immagine, quella che resta, è dipinta in 10 strisce con 256 colori ciascuna. Se pesa troppo si rifà più leggera, fino a 4 tentativi.
- **"Manda a tutti" è un ciclo del browser.** `couple/email-plan.ts` (puro) decide chi la riceve e chi resta fuori, `couple/email-run.ts` manda un indirizzo alla volta e prepara l'animazione del prossimo. Nessuna coda sul server: "Riprendi" riparte da ciò che dice il database, da qualunque dispositivo. Dopo una risposta persa si rilegge il registro, non si rimanda.
- **Schema vecchio.** Senza la migrazione i comandi delle email non compaiono.

## Nuova grafica (FEAT-2026-029, uscita 1)

Decisioni: [ADR-0014](../adr/0014-temi-tradotti-in-lettura.md) per i temi tolti. Il resto è nel piano della feature.

- **Temi.** `src/themes/types.ts` e `catalog.ts` hanno quattro temi (Giardino, Velluto, Mediterraneo, Provenza) con i colori in esadecimale; `accent` (l'oro) è uguale in tutti. `npm run gen:themes` rigenera `src/app/themes.css`; non si modifica a mano.
- **Nomi tolti.** `src/themes/approved.ts`: la tabella `RETIRED_THEMES` mappa gli otto nomi tolti sul tema più vicino. `currentThemeId(value)` traduce il nome salvato, `retiredThemeName(value)` dà l'etichetta per l'avviso in Aspetto. `resolveThemeId` e `getTheme` chiamano la traduzione prima di `isApprovedThemeId`: senza, i nomi tolti cadrebbero tutti su Giardino. Il valore salvato non viene mai scritto da una lettura: il cookie si scrive solo in `confirmSaved`, il database solo in `saveTheme`.
- **Caratteri.** Cormorant Garamond è servita da file locali (`next/font/local`, `src/themes/files/`): 600 e 500 corsivo, in due file separati. Figtree resta com'era. `check:fonts` misura il totale. Le classi `text-page` e `text-section` sono dichiarate anche in `src/lib/utils.ts`, altrimenti `cn()` le scambia per colori.
- **Regole centrali.** `src/app/globals.css`: angoli da `--radius-*`, h3 e titoli sotto 20 px in Figtree, `--bar-space` (66 px più 12 px più 12 px più area sicura), attiva solo con `html:has([data-app-nav])` sotto 768 px. Le sei misure "Spazio sotto" usano questa variabile.
- **Testata.** `src/components/PageHeader.tsx` (`title`, `trail`, `help`, `action`) sostituisce `AppHeader` su tutte le pagine. Le pagine annidate hanno sopra il titolo la riga di `Breadcrumbs.tsx`: che cosa sta sopra ogni pagina è scritto solo in `trails.ts`, e `trails.test.ts` fallisce se una pagina nuova non c'è. Il logo sta nel menu da 1024 px e sopra il titolo sotto.
- **Home.** `src/features/home/`: `HomeScreen`, `TodoCard` ("Fatto", "Annulla", "Apri"), `Tiles` e `Rings` per i riquadri, `sections.tsx` con un `Suspense` e un `SectionError` per ogni blocco. "Fatto" chiama `setTaskStatusAction` con `expectedVersion`; "Apri" porta a `/percorso?compito=<id>` (`src/app/(app)/percorso/page.tsx`), che apre il foglio del compito, o niente se l'id non esiste.
- **Rose.** Otto WebP in `src/features/home/roses/`, usati da un CSS Module: il browser scarica solo quello del tema e della modalità. Lo script `npm run gen:roses` (`scripts/roses.ts`) le crea una volta sola sul computer dello sviluppatore, insieme alle quattro testate delle email (`public/brand/email/header-*.jpg`). Nessun WebGL nelle pagine dell'app. Lo sfondo dei quadri è esattamente il `paper` del tema e l'ombra è leggera, così il quadro si fonde con la pagina (FEAT-2026-039).
- **Icone e email.** `gen:icons` rigenera icone e i quattro loghi dei temi attuali. I dodici file `public/brand/email/logo-*.png` restano tutti: le email già mandate li caricano ancora. Rose, logo e colori delle email seguono il tema tradotto (FEAT-2026-039).

## Vetro (FEAT-2026-039, seguito 6)

- **Luci dietro.** `body::before` in `globals.css`: quattro sfumature fisse con `--glow-a/b/c` del tema (`glow` in `catalog.ts`). Larga quanto la pagina e non di più: se sporge, sul telefono la pagina scorre di lato. Il colore pieno del tema sta su `html`, non su `body`.
- **Due nomi per lo stesso colore.** `bg-card` è vetro (`--glass`), per ciò che sta sulla pagina; `bg-surface` è pieno, per campi, avatar, celle fisse, mappa della sala. Un riquadro nuovo usa la coppia `bg-card shadow-card`: il filo di luce è dentro `shadow-card`.
- **Sfocatura vera solo su ciò che galleggia**, perché sul telefono costa: `glass-float` (menu, barre), `glass-sheet` (fogli, finestre, menu a tendina), `glass-foot` (piede di un foglio). `glass-bead` (pulsanti tondi delle testate) e i riquadri non ne hanno bisogno: dietro è già morbido. `gel` è il pulsante pieno, `tint` la vaschetta delle linguette e la voce scelta del menu, `bg-pill` la linguetta scelta.
- **Leggibilità.** Le densità stanno in `src/themes/glass.ts`. `glass.test.ts` calcola il colore dipinto davvero (vetro sopra ogni luce) e controlla testi e bordi nei quattro temi, chiaro e scuro. Le parole colorate di "Presenza" in scuro non passano sulla linguetta chiara: lì il testo è `foreground`.
- **Senza trasparenza.** `prefers-reduced-transparency`, `prefers-contrast: more`, i colori forzati del sistema e la stampa riportano tutto a `--card`. La regola è fuori dai livelli e ripete il selettore: deve vincere sui blocchi di `themes.css`, che non hanno livello.
- **Cartolina degli inviti.** `invite.module.css`: luci dello stile (`--lights`) sotto, foglio smerigliato (`--sheet`, `--frost`) sopra. Le densità sono in `sheetOf` e `PANEL` di `tones.ts`; `state.test.ts` controlla i contrasti sui colori sovrapposti in ogni stile e variante. `fit` su `InviteCard` rimpicciolisce la cartolina quando il riquadro è 4:5, perché ci stiano anche data e luogo.
- **Scene 3D.** `pane()` in `scene/kit.ts` è la lastra dietro le parole (vetro che rifrange, colore, ombra); nei due stili con la busta è di vetro la cartolina (`foil` con `glass`). Quello che si vede attraverso è disegnato a un terzo dei pixel (`transmissionResolutionScale`); quando la scena abbassa la densità dei pixel perché il telefono è lento, la rifrazione si spegne e resta il colore (su uno schermo a densità 1 resta accesa). Il vetro sfoca solo ciò che three.js disegna come opaco: luci e sagome che stanno dietro passano da `seenThroughGlass`. `mix.ts` sta da solo: importato da `tones.ts` portava 18 KB nell'animazione, che ha un tetto di 230 (`check:invite`).
- **Email.** `templates/glass.ts`: nessun programma di posta sfoca ciò che sta dietro, quindi luci e foglio sono disegnati con sfumature. Prima di ogni valore trasparente c'è il colore pieno: dove le sfumature non ci sono (Outlook per Windows) l'email è piatta ma intera.
- **Pagine fuori dall'app.** `themes/glass-page.ts` per la disattivazione delle email e per "Troppi tentativi", scritte a mano senza la struttura dell'app.

## Guida d'uso (`/guida`)

La **Guida** sta in cima alla pagina Opzioni (non più nella barra) e mostra le pagine di `docs/functional`. Il contenuto arriva dagli stessi file Markdown, senza copie nel codice: un file modificato appare alla build successiva.

- **Route**: `src/app/(app)/guida/`. `page.tsx` è l'indice (la tabella di `docs/functional/README.md`, nel suo ordine); `[...pagina]/page.tsx` è una pagina. Stessa area autenticata delle altre pagine, senza guard nuovi.
- **Lettura**: `src/features/guide/source.ts` (`server-only`) legge la cartella da `process.cwd()`. In produzione il risultato è tenuto in memoria per istanza; in sviluppo si rilegge a ogni richiesta. Una cartella mancante è un errore visibile, mai una Guida vuota.
- **Tracciamento per Vercel**: nessun import porta i file nella funzione. `outputFileTracingIncludes` in `next.config.ts` include `./docs/functional/**/*.md` per `/guida` e `/guida/*`.
- **Pagine ammesse**: solo i nomi reali dei file (`^[a-z0-9-]+\.md$`, `README.md` escluso). Il segmento dell'URL non costruisce mai un percorso; un nome fuori elenco o più segmenti è `notFound()`.
- **Renderer**: `GuideMarkdown.tsx`, Server Component con `react-markdown@10.1.0` e `remark-gfm@4.0.1`, `skipHtml`, senza `rehype-raw`. Nel browser non arriva JavaScript del Markdown.
- **Link**: una sola regola, `resolveGuideHref` in `markdown.ts`. Un `.md` noto diventa un link interno; `README.md` va all'indice; `http(s)` e `mailto` aprono una nuova scheda; ancore, percorsi fuori dalla cartella e `.md` sconosciuti sono testo semplice.
- **Focus**: il layout della Guida (`src/app/(app)/guida/layout.tsx`) con `FocusHeading.tsx` (client) porta il focus sull'H1 solo dopo una navigazione interna, non al primo caricamento.
- **Sezione nascosta**: "Storico delle modifiche" non viene mostrato (`stripChangelog`).
- **Test che bloccano la CI**: vedi [Sviluppo locale e test](sviluppo-locale-e-test.md#documenti-della-guida).

## Pagina Inviti e Manda una prova (FEAT-2026-030, ADR-0015)

- **Stato sopra la linguetta.** `useInvitesDraft` (`src/features/invites/couple/use-invites-draft.ts`) vive in `GuestsScreen`, non in `InvitesTab`: evento, canale, "Per chi", colori ricordati, bozze e salvataggi. Le bozze sono solo le differenze con il testo salvato o predefinito. Cambiare linguetta (Persone, Tavoli) smonta `InvitesTab` ma non perde le bozze. `useInvitesSave` riprende i dati riletti dal server solo se nulla è in salvataggio e nessuna versione è più vecchia. `useUnsavedWarning` (`src/lib/hooks/use-unsaved-warning.ts`) mette l'avviso `beforeunload` finché ci sono bozze.
- **Pagina a pezzi.** `InvitesTab` è diviso in `SummaryCard`, `LookCard`, `WordsCard`, `MessagesCard`, `PreviewColumn`, `InvitesSkeleton`, con `SendMenu` (Manda gli inviti), `EventTitles`, `FinishedMessage`. `StylePicker`, `PhraseField` e `InvitePreview` servono anche al save the date: le modifiche sono prop facoltative, senza le quali l'aspetto resta quello di prima.
- **Foglio della prova.** `TestInviteSheet.tsx` e `use-test-invite.ts` lavorano nel browser. Il server compone da ciò che è sullo schermo: `prepareTestAction` (`src/features/invites/test/actions.ts`) → `prepare.ts`, che legge con il client dell'utente e controlla `guests/write`, senza scrivere né contare nulla. Il browser disegna video e GIF dalla risposta; il codice del foglio e del video si carica solo quando il foglio si apre.
- **Animazione.** Una sola viva: `VideoBusy` ferma l'anteprima mentre il foglio della prova o l'invio delle email è aperto.
- **Pagina di prova.** `src/app/(public)/rsvp/prova/[ticket]/page.tsx` disegna la vista dell'invitato (`GuestPageView`, `src/features/rsvp/public/`), la stessa della pagina vera. I dati dell'invito vengono dal biglietto (`test/page-data.ts`), la pagina del matrimonio da `test/live.ts` (`test_page`, sola lettura, ADR-0020); senza le funzioni resta la pagina del solo biglietto. La risposta finta (`test/answer-action.ts`) non importa Supabase né `public-rpc`.
- **Email di prova.** `POST /api/inviti/prova` e il contatore condiviso: vedi [Email e job](email-e-job.md). Il biglietto e il link: vedi [Sicurezza](sicurezza.md).
- **Prova del save the date (FEAT-2026-033).** `save-the-date/SaveTheDateTestSheet.tsx` usa gli stessi pezzi (`couple/test-sheet-parts.tsx`), ma non chiama il server: contenuto, testo e video arrivano da `SaveTheDateSheet`, che tiene un solo `useVideo`. Condivide con `NO_MARK`, quindi non scrive in `sent_save_the_dates`.

## Colonna di destra, conto unico e Soldi (FEAT-2026-031, ADR-0016)

Decisione: [ADR-0016](../adr/0016-scheda-a-destra-sul-computer-foglio-sul-telefono.md). Il piano della feature (`.adf/features/FEAT-2026-031/plan.md`) ha i contratti dei componenti.

- **Colonna di destra.** `src/components/SideColumn.tsx`: `WIDE = "(min-width: 1024px)"`, `useWide()` per il disegno (falso sul server e in idratazione), `isWideNow()` per i clic (legge `matchMedia` al momento del tocco). `SideColumn` è una sezione `hidden lg:block` che riserva lo spazio con CSS, e mostra uno `Skeleton` finché `useWide()` è falso: sul telefono il contenuto non entra nel documento e l'HTML del server è uguale per tutti. Il tocco decide: `onOpen` apre il foglio o la pagina di oggi sotto 1024 px, sceglie la riga sopra. Se la finestra si stringe la colonna si smonta e la scelta resta.
- **Persone.** `PeoplePane.tsx` (riepilogo, pastiglie, lista, colonna) con `PersonPanel.tsx` (sola lettura più Presenza); `GuestSheet.tsx` resta il modulo. Il salvataggio della presenza è in `use-set-response.tsx` (`useSetResponse`), usato dalla colonna e dal foglio. La scelta della persona è in `PeoplePane` (`personId`, `onPerson`).
- **Tavoli.** `TablesPane.tsx` sceglie il tavolo per la colonna; `TablePanel.tsx` e `TableSeats.tsx` mostrano i posti nel pannello e nel foglio. Il modulo del tavolo resta solo nel foglio (`formOnly`).
- **GuestsScreen diviso (T1, senza cambi di aspetto).** `GuestsScreen.tsx` resta il guscio: stato, testata, linguette, scheda Inviti e `useInvitesDraft`, che sta sopra la linguetta. Calcoli in `use-guests-model.ts`, fogli e conferme in `GuestsSheets.tsx`, tipi in `screen-types.ts`. `data-wide` sul guscio porta la cornice a 1456 px (`app/(app)/layout.tsx`), così la testata non si sposta cambiando linguetta.
- **Soldi, route group `budget/(soldi)/`.** `layout.tsx` fa la lettura unica (`loadBudget`, `loadCostsSummary`, `canWriteBudget`, con `seedMissing` legato al permesso). `page.tsx` rende `CategorySlot id={null}`; `[id]/page.tsx` controlla uuid ed esistenza e rende `CategorySlot id`; `[id]/not-found.tsx` sta con lei. `loading.tsx` ed `error.tsx` restano in `budget/`, `costi/` non cambia.
  - `MoneyShell.tsx` (client, nel layout) mostra totale, pagamenti e categorie e mette `children` nella colonna. La parte dell'indirizzo è sempre nell'HTML; l'altra si monta solo sul computer.
  - Un layout non si rilegge navigando: `MoneyShell` chiama `router.refresh()` a ogni cambio d'indirizzo interno. Le righe usano `<Link scroll={!wide}>`, quindi sul computer lo scorrimento non cambia; sul telefono la posizione si riporta una volta, un frame dopo il ritorno alla lista (`use-steady-wide.ts` tiene `useWide` mentre una finestra è aperta).
- **Un solo conto dei soldi.** `src/domain/budget/outlook.ts`, funzione pura: `moneyEstimate` (stima completa solo con la location), `moneyOutlook(budget, totals, estimate)` con `spesa = max(stima, pagato + da pagare)`, stati `no_budget | unknown | ok | near | over`, soglia "vicino" al 95%, centesimi interi, mai un numero negativo. Lo usano Soldi (`TotalCard`, `BudgetOverview`) e la Home (`home/Rings.tsx`, `home/Tiles.tsx`). La Home riceve l'impegnato da `PaymentsData.committed` (`home/data.ts`): nessuna lettura in più, e se quella lettura fallisce il riquadro mostra l'errore.
- **Etichette sulla mappa.** `src/features/guests/map-labels.ts`: `placeLabels` piazza tutti i nomi in un solo passaggio, in ordine di sala. Ogni nome piazzato è un ostacolo per i successivi (sedie, cifre, altri nomi, bordo della sala). Le quattro posizioni sono dentro, sotto, sopra e di lato; se nessuna è libera il tavolo mostra la sigla e la lista "I tavoli" compare sotto la mappa. Il calcolo parte da 1024 px: sotto è vuoto, così server e idratazione sono uguali. `RoomView` lo chiama, `RoomMap` lo disegna.
- **Test.** `src/domain/budget/outlook.test.ts` (ai confini 94,99 / 95 / 100 / 100,01 %), `src/features/budget/{layout,server,soldi,components}.test.tsx`, `src/features/guests/{person-column,shell-tables,map-labels,tables}.test.tsx`, `src/components/SideColumn.test.tsx`.

## Pezzi comuni e Percorso, Data e location, Opzioni (FEAT-2026-032, uscita 3)

Pezzi in `src/components/`, usati dalle pagine nuove. Il piano (`.adf/features/FEAT-2026-032/plan.md`) ha i contratti.

- **`use-column-item.ts` (`useColumnItem`).** Dice quale elemento mostra la colonna di destra. Cambia solo quando la persona sceglie una riga, quando il suo filtro nasconde l'elemento (non dopo una sua scrittura), o quando l'elemento non esiste più: passa il successivo. I dati nuovi da soli non la cambiano. Vive nella schermata, quindi resta anche cambiando linguetta.
- **`use-steady-wide.ts` (`useSteadyWide`).** Tiene `useWide` fermo mentre un foglio o una finestra di dialogo è aperta, così un tablet ruotato attraverso 1024 px non smonta quello che si sta scrivendo. Si riaggancia alla finestra appena la finestra di dialogo si chiude (`MutationObserver`).
- **`use-hydrated.ts` (`useHydrated`).** `false` sul server e in idratazione, `true` dopo (`useSyncExternalStore`). Serve a montare il contenuto del computer solo dopo l'idratazione.
- **`lost-write.ts` (`readAgain`).** Dopo una scrittura persa (rete assente, errore sulla strada, conflitto), la pagina si rilegge solo quando l'app risponde di nuovo: una sonda su `/brand/mark.svg` (timeout 5 s, attese da 2 s a 60 s, poi al ritorno della rete). Un `router.refresh()` senza risposta farebbe ricaricare la pagina e perderebbe il testo.
- **`SideIndex.tsx`.** Indice a lato con gruppi di righe e una voce corrente: link con `aria-current="page"`, pulsante con `aria-current="true"`. Usato da Opzioni (`app/(app)/altro/OptionsFrame.tsx`), dalla Guida (`GuideSideIndex.tsx`) e da `PercorsoIndex.tsx`.
- **`OptionRow.tsx`.** Riga di Opzioni e Guida: icona in cerchio, testo, freccia. L'intera riga è il link, quindi dentro non ci sono controlli.
- **`Segmented.tsx`.** Scelta fra due o tre valori con l'aspetto delle linguette, ma con pulsanti premuti e non `tab`: le frecce non scrivono nulla. Usato per Come il dispositivo · Chiaro · Scuro.

Percorso (`src/features/timeline/`, `app/percorso/`): `PercorsoScreen` è sempre montato, così cambiare attività non perde l'esito di una scrittura. `app/percorso/error.tsx` copre la pagina. La colonna di destra è da 1024 px; sotto, la scelta apre il foglio. I mesi del Percorso sono gruppi chiusi o aperti secondo la larghezza, come `TaskGroup` (`defaultOpen: "wide"`).

Data e location (`app/(app)/scelte/(decisioni)/`): variante della regola 5 di ADR-0016. `layout.tsx` legge l'elenco delle due scelte e rende `DecisionsShell`; `page.tsx` e `[key]/` stanno nel gruppo, mentre `scelte/{loading,error}.tsx` restano fuori e coprono anche il layout. Un layout non si rilegge navigando, quindi la pagina chiama `router.refresh()` a ogni cambio d'indirizzo, come `budget/(soldi)/`. Sul computer `LocationColumn` (la card della location) arriva in un `Suspense` montato solo con `useSteadyWide`; il telefono non la aspetta. `CostCompare` sul computer è una riga chiusa (`quiet`), sul telefono una sezione sopra le card.

Opzioni (`app/(app)/altro/layout.tsx`): nessuna lettura, quindi non può fallire. Su `/altro` rende solo la pagina; sulle sottopagine aggiunge `SideIndex` nella colonna. Con `?obbligatorio=1` niente indice. `loading.tsx` sta sotto il layout, così l'indice resta fermo durante il caricamento.

Regali (`src/features/gifts/`): nessuna colonna di dettaglio, perché nessuna riga ne apre uno. Lista e Ricevuti restano i due pannelli montati, con il CSS; le linguette ci sono solo sotto 1024 px.

## Foto degli ospiti (FEAT-2026-035)

Moduli:

- `src/features/photos/` — la logica: `couple/` (pagina Invitati > Foto), `settings/` (Opzioni > Foto degli ospiti, guide, prova, codici), `public/` (la pagina degli ospiti), `home/` (la card), `jobs/daily.ts` (il job), `public-rpc.ts` e `service-store.ts` (i due ambiti della chiave segreta, ADR-0017), `traffic.ts` (i tetti).
- `src/domain/photos/` — regole pure: `limits.ts` (MB, 300 file, testi dei rifiuti), `page.ts` (stati della pagina ospiti).
- `src/lib/storage/` — i connettori: Google Drive (sessione `resumable`), Backblaze B2 (SigV4, parti da 5 MiB) e Cloudflare R2 (SigV4 sull'indirizzo europeo, senza versioni). Ognuno espone `directRead`, la lettura diretta dal browser. Il cifrario e le chiavi restano in `src/lib/email/secret-box.ts`.
- `src/features/photos/download/` — "Scarica tutto": motore a cartella o a parti zip, azioni con il permesso del partner. Le regole pure sono in `src/domain/photos/download.ts`; lo zip senza compressione in `src/lib/zip/`.
- `src/features/photos/card/` e `src/lib/pdf/` — il cartoncino da stampare: disegno unico per anteprima e PDF, PDF A4 scritto dal nostro codice.
- `src/lib/qr/` — il QR del link.
- `src/app/(app)/altro/foto-ospiti/` (opzioni), `src/app/(app)/invitati/foto/` (pagina della coppia).
- `src/app/api/cron/foto/route.ts` — il job giornaliero (vedete [Email e job](email-e-job.md)).

Percorsi pubblici:

- `/foto/dati/*` sono le API della pagina ospiti. Sono fuori dal `proxy` della coppia, con i propri limiti, con risposta uniforme per ogni errore di identità.
- Il token del QR non contiene il nome di nessuno. Il telefono ha un suo identificativo, salvato come hash.

Il flusso del caricamento: il browser chiede un indirizzo di sessione alla RPC; manda il file allo spazio (direttamente o tramite il relay); chiude il caricamento con una RPC. Un file che non arriva resta in `uploading` e poi viene ripulito dal job.

Il flusso di "Scarica tutto" (uscita 3): la pagina della coppia (`/invitati/foto/scarica`, con la propria policy) chiede a `downloadBatch` gli indirizzi di al massimo 20 file; il browser legge ogni originale dal servizio, con un indirizzo firmato (Cloudflare, Backblaze) o con il token breve di Google (Drive). Il server non vede i byte.

## Storico delle modifiche

| Data       | Feature       | Modifica                                                                                                                                                                                                                               |
| ---------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-25 | FEAT-2026-033 | Prova del save the date e pezzi in comune dei due fogli di prova; `spreadAll` per "Posiziona tutti"                                                                                                                                    |
| 2026-11-24 | FEAT-2026-001 | Prima stesura (F4, T18)                                                                                                                                                                                                                |
| 2026-11-25 | FEAT-2026-002 | Guida d'uso in app: route, lettura dei file, tracciamento Vercel, renderer e regole dei link                                                                                                                                           |
| 2026-11-25 | FEAT-2026-003 | Modulo invitati: dominio, letture, scritture, importazione ed esportazione; Guida in Opzioni; link Aiuto                                                                                                                               |
| 2026-11-28 | FEAT-2026-005 | PR2: scritture della coppia, scadenza, pagina pubblica chiusa; `writesReady` per lo schema vecchio                                                                                                                                     |
| 2026-11-28 | FEAT-2026-004 | Conferme di presenza: bordo pubblico nel proxy, quinto ambito della chiave segreta, lato coppia ed esportazione                                                                                                                        |
| 2026-11-29 | FEAT-2026-006 | Modulo `location-costs`: dominio puro in `bigint`, letture e scritture, sonda `writesReady`, ripiego dell'esportazione, compatibilità nei due sensi                                                                                    |
| 2026-12-08 | FEAT-2026-009 | Modulo `gifts` (Lista nozze): dominio, letture, scritture, esportazione; settima voce della barra con `navVisibility` fail-open                                                                                                        |
| 2026-12-19 | FEAT-2026-016 | Lista sulla pagina pubblica `/rsvp/{token}` (R-15): sezione `GiftSection`, server action con PRG senza JS, `rsvp_gift_choose` in `public-rpc.ts` (quarta RPC pubblica); interruttore, scelte e "Togli prenotazione" nel modulo `gifts` |
| 2026-12-09 | FEAT-2026-010 | Sala, posti e sposi: dominio puro, controllo delle sovrapposizioni sul server, ritento su `40P01`, lettura a tre livelli (`m2`, `m1`, `r03`), vista `?vista=sala`, stampa solo CSS                                                     |
| 2026-12-12 | FEAT-2026-015 | Operatori nel totale: `countedOperators` nel dominio, `location_operator_count()` con `decisions/read`, RPC di creazione atomica, sezione Operatori nel foglio del costo, `operatorsReady`; ADR-0007                                   |
| 2026-12-20 | FEAT-2026-017 | Costi "a persona" con "Conta anche chi viene solo al party": sonda `partyCostsReady` (`location_cost_items_level`), `cost_items_writer = 3`, righe e intestazioni con le persone solo al party in `estimate.ts` e `text.ts`            |
| 2026-12-20 | FEAT-2026-018 | Importazione ed esportazione tolte (R-18): `src/features/export`, `csv-import.ts`, `csv-export.ts`, `import-actions.ts` e `ExportPanel` non ci sono più; il ripiego di `gatherLocationCosts` è tolto con l'esportazione                |
| 2026-12-22 | FEAT-2026-026 | Settimo ambito della chiave segreta (servizio email, ADR-0010); `loadEmailService()` al posto di `emailEnabled()`                                                                                                                      |
| 2026-12-23 | FEAT-2026-026 | Uscita 4: route `POST /api/inviti/email`, compositore unico, GIF nel browser (`gifenc`), ciclo di "Manda a tutti" (ADR-0013)                                                                                                           |
| 2026-12-23 | FEAT-2026-026 | Uscita 3: video creato nel browser (`invites/files`, `mp4-muxer` caricato solo quando serve), invio, archivio e "Da rimandare" (ADR-0013)                                                                                              |
| 2026-12-23 | FEAT-2026-026 | Uscita 2: moduli `src/domain/invites` e `src/features/invites`; invito disegnato nel browser con three.js, caricato in modo pigro, con carta ferma di ripiego e budget in CI (ADR-0012); gruppi divisi in inviti (ADR-0011)            |
| 2026-12-21 | FEAT-2026-020 | Sesto ambito della chiave segreta (`features/auth/recovery.ts`); recupero del codice composto e inviato dall'app dopo la risposta; `/accesso` con `maxDuration = 60`; testi delle email in `features/email-texts`                      |
| 2026-12-22 | FEAT-2026-022 | Letture della chiave segreta con permessi espliciti, tabella per tabella                                                                                                                                                               |
| 2026-12-22 | FEAT-2026-023 | `/regali/anteprima`: `guestView` ripete in TypeScript la regola SQL di `rsvp_gifts_json`, un e2e confronta le due pagine; `sendTestEmail` manda solo all'indirizzo della sessione, fuori dal conteggio della quota                     |
| 2026-12-22 | FEAT-2026-025 | Trasporto `gmail` (nodemailer, TLS 465): senza chiave di idempotenza, un invio dall'esito incerto non si ripete                                                                                                                        |
| 2026-12-24 | FEAT-2026-029 | Nuova sezione "Nuova grafica" (uscita 1): quattro temi e traduzione dei nomi tolti (ADR-0014), caratteri locali, `PageHeader`, `--bar-space`, rose della Home; menu sotto e sopra 1024 px                                              |
| 2026-12-24 | FEAT-2026-030 | Sezione "Pagina Inviti e Manda una prova": stato sopra la linguetta, `InvitesTab` diviso in pezzi, foglio della prova, pagina di prova senza database, email di prova                                                                  |
| 2026-12-24 | FEAT-2026-031 | Sezione "Colonna di destra, conto unico e Soldi": `SideColumn` e `useWide`, route group `budget/(soldi)/` con una lettura, `outlook.ts` per Soldi e Home, `GuestsScreen` diviso, etichette della mappa in un passaggio (ADR-0016)      |
| 2026-12-25 | FEAT-2026-032 | Sezione "Pezzi comuni e Percorso, Data e location, Opzioni": `useColumnItem`, `useSteadyWide`, `useHydrated`, `readAgain`, `SideIndex`, `OptionRow`, `Segmented`; route group `scelte/(decisioni)/`; nota in ADR-0016                  |
| 2026-12-26 | FEAT-2026-035 | Uscita 3: connettore Cloudflare R2, `directRead` su tutti i servizi, "Scarica tutto" (motore, zip, pagina) e cartoncino in PDF                                                                                                         |
| 2026-12-26 | FEAT-2026-039 | Sezione "Vetro", anche per inviti, scene 3D ed email: luci del tema dietro la pagina, `bg-card` in vetro e `bg-surface` pieno, `glass.ts` con la prova di leggibilità sui colori sovrapposti                                           |
