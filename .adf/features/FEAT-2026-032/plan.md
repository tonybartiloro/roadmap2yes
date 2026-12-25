# FEAT-2026-032 — Percorso, Data e location, Regali, Opzioni e Guida nella nuova grafica: piano

| Requisiti | Design | Taglia | Stato |
|---|---|---|---|
| design approvato di FEAT-2026-029 (`.adf/state/nuova-grafica/design.md`, "G §n") e `log.md` | `design.md` di questa cartella ("D §n") | L | bozza, 2026-12-25 |

Percorsi: `tim/` = `src/features/timeline/`, `dec/` = `src/features/decisions/`, `gif/` = `src/features/gifts/`, `app/` = `src/app/(app)/`. "Computer" = da 1024 px, "telefono" = sotto.

## Punti critici
| Area | Che cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi, infrastruttura, dipendenze | nessuno | nessun costo | – |
| Dati e migrazioni | nessuna migrazione, nessuna scrittura al rilascio | – | – |
| **"Da recuperare" diventa "In ritardo"** | in cima, in rosso vino, con **tutte** le scadute una volta sola (oggi fino a tre stanno in "Adesso"); sparisce "Di solito si fa prima, ma hai ancora tempo." (D1) | rovescia la scelta del tono neutro: chi fissa una data vicina può vedere molte attività in rosso | sì |
| **"Fatto" anche nella scheda a destra** | un clic segna l'attività; la scheda **resta su quella** e il pulsante diventa "Riapri" (D §3 passerebbe alla successiva: vedi Scostamenti) | un clic per sbaglio: "Annulla" nel messaggio | sì |
| **Mesi chiusi sul telefono** | aperti solo In ritardo e Adesso, gli altri con "Apri" (D3) | un tocco in più | sì |
| **Prezzo delle location** | il disegno scrive "€ 145 a persona, affitto compreso": l'app non sa se l'affitto è compreso | resta la stima di oggi (D §4) | sì |
| **Opzioni** | "Invito al partner" passa da Matrimonio a Voi; sul computer le sottopagine hanno l'indice a lato (D8, domanda 3 di D) | si cerca in un posto nuovo | sì |
| **Primi passi e pagine degli invitati** | rinfrescati solo se dite sì (D, domanda 2): è T11, separabile | gli invitati vedono pagine un po' diverse da quelle già ricevute | sì |
| Sicurezza e dati personali | nessun dato nuovo, stesse azioni e permessi | – | – |
| Operazioni irreversibili | nessuna. **Il merge pubblica in produzione**: serve un sì a parte | – | – |

## Criteri di accettazione
1. **Funzioni.** Ogni funzione di oggi (tabelle di G §15 e D §11) si raggiunge a 390 e a 1280 px, anche da tastiera. Stessi indirizzi: `/percorso`, `?compito=`, `?anteprima=`, `/scelte`, `/scelte/[key]`, `/regali`, `/altro/*`, `/guida/*`, `/budget/costi`.
2. **Colonna di Percorso.** Sul computer una riga mostra l'attività a destra; riga con `aria-current="true"`, focus sulla riga, colonna = regione con nome. Mai bianca: senza attività da mostrare lo stato vuoto prende tutta la larghezza. Cambia soggetto **solo** per scelta o filtro dell'utente, o se l'attività non esiste più. Sotto 1024 px si apre il foglio di oggi.
3. **Un solo contenuto.** Sotto 1024 px colonne e indici laterali non sono nel documento. A ogni larghezza: un solo `h1`, nessun `id` doppio, nessun errore di idratazione o in console, CLS ≤ 0,02 all'apertura.
4. **Percorso.** In ritardo, Adesso, un gruppo per mese, Più avanti, Fatti: ogni attività compare una volta. Soglie 30/31/90/91 giorni come oggi. "In ritardo (N)" e "fatte su totale" sono le cifre di Home quando non ci sono filtri.
5. **`?compito=`.** Telefono: foglio, come oggi. Computer: attività scelta nella colonna, gruppo aperto, riga visibile, nessun foglio che lampeggia. L'indirizzo torna `/percorso` senza aggiungere voci alla cronologia.
6. **Data e location.** Sul computer le due scelte restano visibili accanto alle opzioni; opzioni allineate riga per riga; 0, 1, 2, 4 opzioni come D §4. Sul telefono prima l'elenco, poi la scelta.
7. **Nessuna scrittura persa in silenzio** (Percorso, Data e location, Regali). Errore, rete assente o conflitto danno un messaggio che nomina l'elemento, anche se intanto se ne guarda un altro; nessun pulsante resta bloccato; la nota non inviata resta nel campo.
8. **Regali.** Come D §5: Lista e Ricevuti insieme da 1024 px, linguette sotto; numeri a sinistra da 1280. Un'azione per riga, le altre in "Altre azioni".
9. **Costi, Opzioni, Guida.** Come D §6-8. L'indice e il titolo non si muovono passando da una pagina all'altra; con il cambio di codice obbligatorio niente indice né Indietro. Testo della Guida al massimo 35rem.
10. **Niente di vecchio.** Nessuno degli stili dell'inventario (sotto) resta nelle pagine dell'app, chiaro e scuro, compresi scheletri, errori e stati vuoti; la regola provvisoria di `globals.css:187-194` è tolta.
11. **Allineamento.** A1-A10 di D §14 a 1024, 1280, 1440, 1680 e 1920 px con dati pieni **e quasi vuoti** (scarto ≤ 1 px).
12. **Misure.** 320, 390, 768, 844×390, 1024, 1280, 1440, 1680, 1920: nessuno scorrimento laterale, nulla sotto la barra, bersagli ≥ 44 px, zoom 200 %; axe senza errori, chiaro e scuro.

## Stato attuale
**Percorso.** `tim/PercorsoScreen.tsx` (618 righe) tiene foglio (106-152), versioni note (175-186), scritture (189-326), gruppi (503-562).
- `write` (189-209) non ha `catch`: senza rete l'errore esce da `startTransition` e, senza `percorso/error.tsx`, sostituisce la pagina con `src/app/error.tsx`. `conflict` (124, 203) è uno solo: il secondo cancella il primo.
- `tim/TaskSheet.tsx`: dettaglio 120-236, modulo 101-119. "Fatto" sta solo sulla riga.
- `domain/timeline/group-tasks.ts:78-120`: scadute "in evidenza" (al massimo tre) in Adesso, le altre in `daRecuperare`; `tim/view.ts:241` le passa allo schermo.

**Data e location.** `/scelte` e `/scelte/[key]` sono due pagine che si sostituiscono. `dec/DecisionDetail.tsx` (593 righe) fa tutto; le sue scritture non hanno `catch` (`busy` resta acceso). `dec/HistoryList.tsx`: se la nota non si salva e il dettaglio è cambiato, l'errore non si vede.
- `loadDecisionList` (`dec/data.ts:72-107`) legge `decisions.*`, id e titolo delle opzioni, eventi senza autore. Lo usa anche `app/altro/HubCards.tsx:31`.

**Regali.** `gif/GiftsScreen.tsx` tiene montati i due pannelli e li mostra col CSS. `ItemsPanel` accende `busy` senza `finally`; `VisibilitySwitch` tiene una copia di `visible` che non segue i dati nuovi. Nessuna riga apre un dettaglio.

**Opzioni e Guida.** `app/altro/page.tsx` e dieci sottopagine `max-w-xl`, senza `layout.tsx`; `app/guida/**` ha già un layout ma testate scritte a mano.

**Inventario del vecchio stile**

| Che cosa | Dove | Chi |
|---|---|---|
| Pulsanti pieni usati come linguette | `tim/FiltersPanel.tsx:24-61`; `src/components/ThemeGallery.tsx:183-203`; `src/features/rsvp/SendPanel.tsx:41-52` | T2; T6; T10 |
| Linguette di altra altezza | `gif/GiftsScreen.tsx:143`; `src/features/email-texts/EmailTextForm.tsx:336` | T5; T6 |
| Pulsante usato come filtro | `gif/ReceivedPanel.tsx:267-280` | T5 |
| Schede col bordo scritto a mano | `tim/{TaskRow,Notices}`, `dec/{DecisionList,OptionCard,CompareOptions}`, `DateScenarioList`, `gif/{ItemRow,ReceivedRow,GiftsSummary}`, `other-costs/{GrandTotal,OtherCostRow}`, `location-costs/CostCompare`, `guide/GuideIndex`, `altro/info`, `email-texts/EmailTextsList`, `email-service/EmailServiceView`, `notifications/PreferenceSwitches` | T2-T7 |
| Riquadri dentro Invitati, Inviti, conferme, finestre di dialogo (D §9) | `src/features/{invites/couple,invites/save-the-date,rsvp}`, `ConflictDialog`, `ServiceDownPage`, `ui/{dialog,alert-dialog,drawer}` | T10 |
| Scheletri | `loading.tsx` di `percorso`, `scelte`, `regali`, `altro/*`, `budget/costi`, `guida` | T2-T7 |
| Titoli `text-xl` / `text-lg` | `settings/{SettingsForm,ProfilesView}`, `other-costs/OtherCostRow:181`, sottopagine | T4, T6 |

## Soluzione
### 1. Pezzi comuni (T1)
Regola di ADR-0016 senza eccezioni: posto riservato dal CSS, contenuto solo sul computer, decide il tocco. Si riusa ciò che l'uscita 2 ha provato, spostandolo in `src/components/`:
- `useColumnItem`: la logica di `guests/use-column-person.ts`, generica. `useColumnPerson` diventa un involucro e i suoi test **non cambiano**: sono la prova dello spostamento.
- `useSteadyWide` e `useHydrated` escono da `budget/`; `readAgain` esce da `guests/use-set-response.tsx`.
- `Segmented`: l'unico stile per i controlli a due o tre voci. Pulsanti `aria-pressed` in un gruppo con nome, non radio: le frecce non devono scrivere.
- `SideIndex` e `OptionRow` (D §2): un solo indice per Opzioni, Guida e mesi del Percorso.

### 2. Percorso
- **Colonna.** `TaskDetail` esce da `TaskSheet`: lo usano il foglio (telefono) e `TaskPanel` (colonna), quindi una sola versione di consigli, note, save the date e "Va bene così". "Modifica" e "Aggiungi" aprono il foglio col modulo (`formOnly` sul computer).
- **Chi si vede:** la prima attività nell'ordine disegnato. "Fatto", "Modifica" ed "Elimina" fissano l'attività, anche se esce dal filtro. Eliminata: la successiva, sorda ai clic per 800 ms. Creata o ripristinata con "Annulla": diventa quella scelta (`createTaskAction` restituisce già l'id).
- **Gruppi.** `view.ts` unisce le scadute (`daRecuperare` + scadute di `adesso`) e divide `prossimi3Mesi` per mese di calendario. `domain/timeline/group-tasks.ts` **non cambia**. "In ritardo" è sempre aperto, con cinque righe e "Mostra tutte (N)": da chiuso la colonna mostrerebbe un'attività senza riga.
- **Mesi chiusi sul telefono senza salto:** il gruppo mai toccato ha il corpo `hidden lg:block` (già provato in Invitati); dopo il primo tocco vale lo stato scelto. Più avanti e Fatti partono chiusi ovunque.
- **Indice dei mesi** (da 1280 px): conta le righe disegnate; il pulsante apre il gruppo, lo porta in vista e ci mette il focus. Non cambia l'attività scelta.
- **Scritture.** Restano in `PercorsoScreen`, sempre montato: cambiare attività non perde l'esito. `catch` su tutte; coda dei conflitti, ognuno col titolo; un messaggio per attività. Nuovo `app/percorso/error.tsx`.
- **`?compito=`.** Il foglio si disegna solo dopo l'idratazione e solo sotto 1024 px; sul computer la stessa richiesta chiama `choose` e l'indirizzo si riscrive subito con `replaceState`.
- **Anteprima di una data:** stessa colonna, senza comandi (non disegnati, non solo nascosti). Avvisi e strisce a tutta larghezza sopra le colonne.

### 3. Data e location: una cornice, due indirizzi
- Nuovo gruppo `app/scelte/(decisioni)/`: `layout.tsx` legge l'elenco e rende `DecisionsShell`; `page.tsx` e `[key]/{page,not-found}.tsx` si spostano lì. `scelte/{loading,error}.tsx` restano e coprono anche il layout. Come `budget/(soldi)/`.
- **`/scelte`:** le due schede sono sempre nell'HTML. La location, sul computer, arriva in un `<Suspense>` montato solo con `useSteadyWide`: il telefono non la aspetta e un suo errore resta nella colonna, con "Riprova".
- **`/scelte/[key]`:** il dettaglio è sempre nell'HTML (la nota si può scrivere prima dell'idratazione, come oggi); le schede si montano solo sul computer. Titolo breve con la domanda sotto (D5): `h1` sul telefono, `h2` sul computer, come `CategorySlot`.
- Schede `<Link scroll={!wide}>`. Il segmento in comune non mostra lo scheletro: la scheda toccata segnala l'attesa con `useLinkStatus`.
- **Dati freschi.** Un layout non si rilegge navigando (Next, `layout.md`, Caveats): `router.refresh()` a ogni cambio d'indirizzo. Dopo un'azione la rotta corrente si ridisegna, layout compreso; T3 lo prova anche con i `revalidatePath` scritti senza il gruppo (stessa forma già in uso per `/budget/[id]`).
- **Scritture.** Il dettaglio è rimontato a ogni scelta (`key`): esiti, conflitti e bozze delle note stanno quindi in `DecisionsShell`, che non si smonta.
- **Opzioni affiancate:** `grid-rows-subgrid` nella griglia di D §4; stessa forma per le date (`DateScenarioList` con `className`). Colonna senza scorrimento interno: è il contenuto principale e contiene la tabella del confronto. Lo Storico cambia posto con la griglia, non è disegnato due volte.
- `DecisionListItem` guadagna campi **facoltativi** (comune, data, chi e quando ha scelto): `HubCards` non cambia.

### 4. Regali e Costi
- **Regali:** nessuna colonna di dettaglio, perché nessuna riga ne apre uno. Restano i due pannelli montati, col CSS di oggi; numeri, interruttore e anteprima si spostano con la griglia. "Mostrali" accende il filtro e porta il focus al titolo Ricevuti. Scritture con `try/catch/finally`; l'interruttore segue i dati nuovi quando non sta salvando.
- **Costi** (`/budget/costi`, confronto e stima): solo aspetto e disposizione (D §6).

### 5. Opzioni e Guida
- **Opzioni.** Nuovo `app/altro/layout.tsx`, **senza letture** (non può fallire): su `/altro` rende solo la pagina, altrove aggiunge `SideIndex` in `SideColumn`. Con `?obbligatorio=1` niente indice. `loading.tsx` sta sotto il layout, quindi l'indice resta fermo durante il caricamento. Moduli e azioni non cambiano.
- **Guida.** L'indice entra nel layout che c'è già. `/guida`: sul telefono l'indice; sul computer Panoramica, montata solo lì al posto dell'indice, così il documento ha sempre un solo `h1`. Contenuto sempre da `docs/functional`.

### Contratti
T1 li scrive per primi; dopo, si cambiano solo passando dall'architetto.
```ts
// src/components/use-column-item.ts
export interface ColumnItem<T> { current: T | null; settling: boolean; choose: (id: string) => void; pin: (id: string) => void }
export function useColumnItem<T extends { id: string }>(p: {
  live: readonly T[]; order: readonly T[];     // order = come disegnato, gruppi chiusi compresi
  filter: unknown;                             // cambia identità solo quando l'utente filtra
  active?: boolean;                            // false = lascia il fissato (linguette)
}): ColumnItem<T>;
// src/components/use-steady-wide.ts, src/components/use-hydrated.ts: firme di oggi
// src/components/lost-write.ts
export function readAgain(refresh: () => void): void;                    // subito, o al ritorno della rete
export function attempt<T>(run: () => Promise<T>): Promise<T | "lost">;  // un rifiuto diventa "lost"
export const lostMessage: (what: string) => string; // "Non so se {what} è stata salvata. Controlla."
// src/components/Segmented.tsx
export function Segmented<V extends string>(p: { label: string; value: V; onChange: (v: V) => void;
  options: readonly { value: V; label: string; testId?: string }[]; className?: string }): ReactNode;
// src/components/SideIndex.tsx: href = link (aria-current="page"), onSelect = pulsante
export interface IndexEntry { id: string; label: string; count?: number; late?: boolean; href?: string }
export function SideIndex(p: { label: string; groups: readonly { title?: string; entries: readonly IndexEntry[] }[];
  current: string | null; onSelect?: (id: string) => void }): ReactNode;
// src/components/OptionRow.tsx
export function OptionRow(p: { href: string; icon: ReactNode; title: string; detail?: ReactNode; extra?: ReactNode }): ReactNode;
// tim/TaskDetail.tsx: TaskSheet e TaskPanel; readOnly = anteprima
export interface TaskDetailProps { task: TaskRowView; readOnly: boolean; busy: boolean;
  onToggle?: () => void; onEdit: () => void; onDelete: () => void; onReviewed: () => void }
// tim/view.ts: groups = { inRitardo, adesso, mesi: { key: "2027-02"; title: string; rows }[], piuAvanti, fatti }
// dec/DecisionsShell.tsx, contesto per il dettaglio
export interface DecisionsContext {
  run: (what: string, write: () => Promise<VersionedResult>) => Promise<boolean>; // messaggi e conflitti stanno nella cornice
  draft: (key: string) => string; setDraft: (key: string, text: string) => void;
}
```

## Alternative scartate
| Opzione | Pro | Perché no |
|---|---|---|
| `/scelte` rimanda a `/scelte/location` sul computer | una sola pagina col dettaglio | il server non conosce la larghezza: salto dopo il caricamento e "Indietro" bloccato |
| Il layout legge tutte e due le scelte | cambio immediato | telefono più lento, due letture pesanti per vederne una |
| `?compito=` nell'indirizzo a ogni scelta | attività condivisibile | ogni clic rilegge la pagina e sporca la cronologia |
| Cambiare `group-tasks.ts` | meno codice in `view.ts` | è la regola del dominio, con i suoi test; qui cambia solo come si mostra |
| Copiare `use-column-person` in Percorso | non si tocca Invitati | due copie di una logica che ha già richiesto più correzioni |

## Rischi
| Rischio | Prob. | Impatto | Contromisura |
|---|---|---|---|
| Una scrittura finisce sull'attività sbagliata o si perde cambiando riga | media | alto | scritture e conflitti nel componente sempre montato; prove con risposta lenta, rete assente e conflitto dopo il cambio |
| Spostare la logica della colonna rompe Persone | bassa | alto | test di Persone invariati e verdi nel primo commit |
| T10 e T11 toccano invio degli inviti e pagine pubbliche | bassa | alto | solo classi: nessuna modifica a stato, azioni o testi; i test di quelle pagine **non cambiano** |
| Dati vecchi nel layout di Data e location | media | medio | `refresh`; prova con modifica dell'altro partner |
| `h1`/`h2`, indici e colonne dopo l'idratazione: salto | media | medio | spazio riservato, CLS misurato (AC3) |
| Tre persone nello stesso worktree | media | medio | file disgiunti; `git commit -- <percorsi>`, mai `git add -A` né `stash`; test del browser uno alla volta (database unico) |
| Test indeboliti per farli passare | media | alto | tabella sotto; ogni modifica spiegata nel commit |

## Passi
| Passo | Attività | Che cosa si vede alla fine |
|---|---|---|
| S1 | T1 | tutto identico a oggi |
| S2 | T2, T3, T5 | Percorso, Data e location e Regali nuove, su telefono e computer |
| S3 | T4, T6, T7, poi T10 (e T11) | Costi, Opzioni, Guida e i riquadri rimasti: niente di vecchio |
| S4 | T8, T9 | prove complete, misure, documenti, foto da confrontare coi disegni |

## Attività
Massimo tre agenti insieme. I test accanto al codice seguono il codice.

| # | Attività | Chi | File di proprietà | Dopo | AC |
|---|---|---|---|---|---|
| T1 | Pezzi comuni e contratti (**primo commit**, sblocca tutti) | developer A | `src/components/{use-column-item,use-steady-wide,use-hydrated,lost-write,Segmented,SideColumn,SideIndex,OptionRow}*`; `src/components/ui/tabs.tsx`; `src/features/guests/{use-column-person.ts,use-set-response.tsx}`; `src/features/budget/{MoneyShell,CategorySlot,use-steady-wide}*` | – | 2, 3, 7 |
| T2 | Percorso | developer A | `tim/**`, `app/percorso/**` | T1 | 1-5, 7, 10, 11 |
| T3 | Data e location: cornice e rotte, poi aspetto | developer B | `dec/**`, `app/scelte/**`, `src/components/{DateScenarioList.tsx,presentational.test.tsx}`, `tests/integration/decisions.data.test.ts` | T1 | 1, 3, 6, 7, 10, 11 |
| T4 | Costi: stima, confronto, `/budget/costi` | developer B | `src/features/{location-costs,other-costs}/**`, `app/budget/costi/**` | T3 | 1, 9-11 |
| T5 | Regali e anteprima | developer C | `gif/**`, `app/regali/**` | T1 | 1, 3, 7, 8, 10, 11 |
| T6 | Opzioni e sottopagine | developer C | `app/altro/**`, `src/features/{settings,appearance,invitations,notifications,email-service,email-texts}/**`, `src/features/auth/AccountForms.tsx`, `src/components/ThemeGallery*` | T5 | 1, 3, 9-11 |
| T7 | Guida | developer A | `src/features/guide/**`, `app/guida/**` | T2 | 1, 3, 9-11 |
| T10 | Riquadri rimasti (D §9), solo aspetto | developer B | `src/features/invites/{couple,save-the-date}/**`, `src/features/rsvp/*.tsx`, `src/components/{ConflictDialog,ServiceDownPage}.tsx`, `src/components/ui/{dialog,alert-dialog,drawer}.tsx` | T4 | 10 |
| T11 | Primi passi e pagine degli invitati, solo aspetto (**se dite sì**); per ultimo, dopo T2-T7 e T10, via la regola di `globals.css` | developer A | `src/features/onboarding/**`, `src/app/onboarding/**`, `src/features/rsvp/public/**`, `src/app/globals.css` | T7, T10 | 10 |
| T8 | Test del browser: aggiornamento, `e2e/nuova-grafica-3.spec.ts`, prova completa finale | qa-engineer | `e2e/**` | T2-T7, T10, T11 (aiuti in `e2e/support` appena si libera un posto) | tutti |
| T9 | Documenti (sotto) | technical-writer | `docs/**` | T2-T7 | 1, 9 |

Se la risposta su T11 è no, le sue pagine usano ancora `.bg-card.border.rounded-lg`: la regola resta solo per loro, e l'AC10 vale per le pagine dell'app.
Non si toccano senza passare dall'architetto: le firme di `tim/{PanelContent.tsx,copy.ts}` e `dec/form-bits.tsx` (importati da molte altre pagine), `auth/form-parts.tsx`, `src/domain/**`. Se serve un file altrui, lo si chiede a chi lo possiede.

## Piano dei test
Solo database locale con dati inventati; nessuna prova scrive in produzione.

| Livello | Che cosa | AC | Chi |
|---|---|---|---|
| Unità | `view.ts`: ogni attività in un solo gruppo; scadute raccolte una volta; mesi a cavallo d'anno; 30/31/90/91; stessi numeri di Home. `useColumnItem`: scelta, fissata, filtro, eliminata, in arrivo, lista vuota. `buildListItems` coi campi nuovi e senza | 2, 4, 6 | T1-T3 |
| Componenti | `matchMedia` finto: colonna e indici assenti se stretto. Per ogni scrittura di Percorso, Data e location, Regali: rifiuto della rete, errore, conflitto dopo aver cambiato soggetto, due conflitti di fila, pulsanti di nuovo attivi. `VisibilitySwitch` con dato nuovo. Codice obbligatorio senza indice | 2, 3, 5, 7-9 | T2, T3, T5, T6 |
| Integrazione | `loadDecisionList` con autore, data e comune | 6 | T3 |
| Browser | `nuova-grafica-3.spec.ts`: nove larghezze; A1-A10 pieno e quasi vuoto; tastiera e focus; CLS; console; id doppi; un `h1`; axe chiaro e scuro; `?compito=` su telefono e computer; modifica dell'altro partner visibile cambiando scelta; stili dell'inventario assenti in tutte le rotte | 1-12 | T8 |

Le prove leggono la pagina **dopo** l'idratazione (`owned`, `tapOwned` in `e2e/support/hydration.ts`).

**Test esistenti che cambiano e come tengono il significato**

| Test | Perché si rompe | Come resta uguale |
|---|---|---|
| `percorso:79`; `PercorsoScreen.test:94,121`; `view.test:41-70` | "In ritardo" non è più neutro ed è sempre aperto | restano: data vera, nessuna attività nascosta; nuovo: compare una volta sola. `data-testid="group-da-recuperare"` **resta** |
| `percorso:42` | `prossimi-3-mesi` diventa un gruppo per mese, chiuso sul telefono | stesse soglie: 31 e 90 giorni nel gruppo del loro mese, 30 in Adesso, 91 in Più avanti |
| `percorso:229,266,371,430`; `a11y:167`; `cross-browser:96`; `save-the-date:149,405` | sul computer la riga non apre il foglio | aiuto unico `openTask(page, titolo)`: foglio sul telefono, colonna sul computer. Le verifiche dopo non cambiano |
| `nuova-grafica:391,555,598` | `?compito=` sul computer sceglie nella colonna | id sconosciuto o eliminato: pagina normale, nessuna voce in più nella cronologia; ricaricando e tornando indietro il foglio non ricompare |
| `scelte`, `location-costs:426`, `other-costs:491`, `degraded` | titolo breve, `h2` sul computer, opzioni in colonne | la domanda resta visibile; stesse verifiche dentro la regione della scelta; `#option-<id>` **resta** |
| `early-typing.mobile:102` | il modulo cambia padre | invariato: la nota è nell'HTML del server sul telefono |
| `regali.desktop:52`; `nuova-grafica:688`; `a11y:923` | un numero grande e tre piccoli, a sinistra da 1280 | stessi quattro valori, allineati; Lista e Ricevuti sulla stessa riga; linguette solo sotto 1024 |
| `altro:21,52,111,137`; `altro/page.test:82-105` | gruppi e ordine; indice di lato | stesse voci, tutte raggiungibili, nell'ordine nuovo |
| `guida:55,98,112,134,226,292` | indice di lato; `/guida` sul computer mostra Panoramica | ordine del README, un link per pagina, un solo `h1`, focus sul titolo, bersagli ≥ 44 px |

**Durante il lavoro si lanciano solo:** T1 `invitati.desktop`, `budget`, `nuova-grafica-2`; T2 `percorso`, `nuova-grafica`; T3 `scelte`, `early-typing.mobile`; T4 `location-costs`, `other-costs`; T5 `regali.*`; T6 `altro`, `testi-email.mobile`, `themes`; T7 `guida`, `guida.nav`; T10 `inviti.*`, `rsvp.*`, `save-the-date`; T11 `onboarding`, `rsvp.*`. T8 anche `a11y`, `layout`, `partner`, `cross-browser`, `degraded`, `home`, `email-app`, `email-off`. La suite intera una volta sola, alla fine.

## Documentazione
| Tipo | Dove | Che cosa |
|---|---|---|
| Funzionale (è anche la Guida nell'app) | `docs/functional/{percorso,scelte,lista-nozze,opzioni,temi-e-aspetto,budget}.md` | dove si trovano le funzioni; "In ritardo"; i gruppi di Opzioni |
| Tecnica | `docs/technical/architettura.md` | pezzi comuni, cornice di Data e location, colonna di Percorso, indici |
| ADR | nota in `docs/adr/0016-…` | dove vale (Percorso), variante di Data e location, perché Regali non ha colonna. Nessun ADR nuovo |

## Rilascio
- PR con etichetta `e2e-full` → anteprima Vercel → sì esplicito → merge = produzione. Nessuna migrazione, nessun interruttore.
- Ritorno indietro: Instant Rollback di Vercel, poi `git revert`. Nessun dato da ripristinare.
- Dopo il rilascio, **solo lettura**: le cinque pagine, Costi e due sottopagine di Opzioni a 390 e 1440 px; stessi numeri in Home e Percorso; nessun errore nei log.

## Scostamenti dal design
| # | Design | Piano | Motivo |
|---|---|---|---|
| 1 | D §3: dopo "Fatto" la colonna passa al compito successivo | resta sull'attività, col pulsante "Riapri" | un secondo clic segnerebbe un'altra attività; stessa regola di Persone (FEAT-2026-031, scostamento 7) |
| 2 | D4: `/scelte` apre la prima decisione ancora aperta | sempre la location, come G §15 | scelta la data, la colonna passerebbe da sola alla location |
| 3 | D §3: filtro che nasconde il compito → il primo dei visibili | vale quando l'utente cambia filtro, non dopo una sua scrittura | come sopra |
| 4 | D §7: `Tabs` per Come il dispositivo · Chiaro · Scuro; D §3: linguette Miei · Tutti | `Segmented`, stesso aspetto | sono scelte, non pannelli: con le linguette le frecce cambierebbero il valore |
| 5 | G, disegno: "€ 145 a persona, affitto compreso" | stima di oggi (D §4) | il dato non esiste |
| 6 | D §9 mette i pezzi rimasti in un solo elenco | T10 (app) e T11 (primi passi e invitati) | T11 aspetta la risposta alla domanda 2 |

## Decisioni, modifiche ed esito
In `log.md`.
