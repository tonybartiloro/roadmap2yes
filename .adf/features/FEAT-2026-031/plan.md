# FEAT-2026-031 — Invitati e Soldi nella nuova grafica: piano

| Requisiti | Design | Taglia | Stato |
|---|---|---|---|
| design approvato di FEAT-2026-029 (`.adf/state/nuova-grafica/design.md`) e `log.md` | `design.md` (citato come "D §n") | L | bozza, 2026-12-24 |

Percorsi: `gst/` = `src/features/guests/`, `bud/` = `src/features/budget/`, `dom/` = `src/domain/`. "Computer" = da 1024 px, "telefono" = sotto.

## Punti critici
| Area | Che cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi, infrastruttura, dipendenze | nessuno | nessun costo | – |
| Dati e migrazioni | nessuna migrazione, nessuna scrittura al rilascio | aprire direttamente una categoria crea le categorie predefinite mancanti, come fa già `/budget` | – |
| **"Vi restano", anche in Home** | la spesa è la cifra più alta fra Costi stimati e quanto impegnato in Soldi (D §12, domanda 1) | in Home "liberi" può **scendere** al rilascio, solo se avete concordato o pagato più della stima. Una voce concordata che manca nei Costi stimati si vede solo quando il totale la supera | sì |
| **Presenza con un tocco** | sul computer Viene / Non viene / In attesa salva subito, senza "Salva" | un clic per sbaglio cambia una risposta vera: "Annulla" nel messaggio, conferma se si perdono le preferenze, avviso di conflitto | sì |
| **Gruppi chiusi sul telefono** | "Invia" e i nomi si vedono aprendo il gruppo (D §12, domanda 2) | un tocco in più | sì |
| Sicurezza e dati personali | nessun dato nuovo, stesse azioni e permessi. Soldi nasconde i comandi a chi non può scrivere (oggi li mostra e il server rifiuta) | – | sì |
| Resto del sistema | Home (riquadro e anello dei soldi); cornice della scheda Inviti più larga oltre ~1350 px | molti test del browser da aggiornare | sì |
| Operazioni irreversibili | nessuna. **Il merge pubblica in produzione**: serve un sì a parte | – | – |

## Criteri di accettazione
1. **Funzioni.** Ogni riga di D §7 e della tabella "Dove vanno le funzioni di oggi" (§15) si raggiunge a 390 e a 1280 px, anche da tastiera. Stessi indirizzi: `/invitati`, `?vista=sala`, `?scheda=…`, `/budget`, `/budget/[id]`, `/budget/costi`.
2. **Colonna di destra.** Sul computer una riga mostra persona, tavolo o categoria a destra; la riga scelta ha `aria-current="true"`, il focus resta lì, la colonna è una regione con nome e non è mai bianca. Sotto 1024 px si aprono i fogli e le pagine di oggi.
3. **Un solo contenuto.** Sotto 1024 px il contenuto della colonna non è nel documento; a ogni larghezza nessun `id` doppio, un solo `h1` visibile, nessun errore di idratazione, CLS ≤ 0,02 all'apertura.
4. **Persone.** Riepilogo, pastiglie, righe di gruppo e persona come D §3; a 390×844 senza avvisi la prima riga comincia entro 436 px.
5. **Presenza dalla colonna.** Salva, "Annulla" ripristina, conflitto ed errore non perdono nulla; sposi e sola lettura senza comando.
6. **Tavoli e Sala.** Come D §4; ogni tavolo si riconosce per nome anche a 320 px; cambio posto, trascinamento, Sposta, testimoni e stampa funzionano come oggi.
7. **Un solo conto.** Home e Soldi mostrano la stessa cifra nei casi: sotto, 95 %, 100 %, oltre, impegnato oltre la stima, parziale, senza location, senza budget. Mai un numero negativo, mai "100 %" quando si è oltre.
8. **Barra.** Pagato, da pagare, stimato e libero sommano al budget quando non si è oltre; "Pagato" e "Da pagare" sono le stesse cifre dei cinque valori.
9. **Soldi.** Avvisi, pagamenti, categorie e dettaglio come D §5; da `/budget/[id]` "Indietro" torna alla categoria o pagina di prima; categoria inesistente: messaggio di oggi; dopo un salvataggio tutte le colonne sono aggiornate.
10. **Allineamento.** Regole A1-A10 di D §10 misurate a 1024, 1280, 1440, 1680 e 1920 px, con dati pieni **e quasi vuoti**.
11. **Misure.** 320, 390, 768, 844×390, 1024, 1280, 1920: nessuno scorrimento laterale, nulla sotto la barra; axe senza errori, chiaro e scuro.
12. **Velocità.** 500 persone pronte in meno di 1 s, gruppo aperto in meno di 1 s, 100 righe alla volta.
13. **Stati.** Ogni riga di D §6, compresi sola lettura, database senza RSVP e link scaduti.

## Stato attuale
- `gst/GuestsScreen.tsx` (1570 righe) tiene tutto: calcoli 294-466, azioni 582-938, Persone 994-1147, Tavoli 1148-1174, Inviti 1175-1219, `SelectionBar` 1229-1292, fogli 1294-1567.
- Il foglio della persona è tutto un modulo (`GuestSheet.tsx`); la presenza si salva in `writeResponse` (540-571, con `expected`) e si annulla in 603-609. Nel foglio del tavolo i posti (`TableSheet.tsx:232-290`) sono già separati dal modulo (291-370).
- `GuestRow` è `memo` con funzioni stabili (`GuestList.tsx:38-51`); 100 righe alla volta, gruppi chiusi sopra 100 (`view.ts:32-33`).
- `useMediaQuery` (`src/features/timeline/use-media-query.ts`) vale `false` sul server e in idratazione; `RoomView.tsx` ne ha una copia privata (82-94).
- `/budget` e `/budget/[id]` leggono ciascuna i propri dati e si sostituiscono; `/budget/costi` è un segmento fisso sotto `/budget`. Le azioni chiamano `revalidatePath` (`bud/actions.ts:34-36`).

**Che cosa vogliono dire i numeri di oggi**

| Numero | Significato | Dove |
|---|---|---|
| Previsto | tutte le voci non annullate, **anche quelle concordate** | `dom/budget/totals.ts:71` |
| Concordato | solo voci concordate, al prezzo concordato (0 se manca) | `:57-59, 72` |
| Pagato | pagamenti fatti delle voci concordate | `:62-67, 73` |
| Da pagare | per categoria `max(0, concordato − pagato)`, poi somma | `:74, 116` |
| Stima (Home) | location scelta senza extra + altri costi contati; **ignora le voci di Soldi** | `dom/other-costs/grand-total.ts:62`, `home/box-data.ts:166-210` |
| "liberi" (Home) | budget − stima | `home/Rings.tsx:51-58` |

## Soluzione
### 1. Colonna di destra
- **Il posto lo riserva il CSS, il contenuto arriva solo sul computer.** `SideColumn` è una colonna della griglia `hidden lg:block`, con uno `Skeleton` finché `useWide()` è falso (server e idratazione). Così il telefono non ha mai la colonna nel documento, l'HTML del server è uguale per tutti e la pagina non salta.
- **Decide il tocco, non due versioni della riga.** `onOpen` legge `matchMedia(WIDE)` al momento del clic: sul computer sceglie, sul telefono apre il foglio di oggi. Resta una funzione stabile. La riga riceve solo `current: boolean`: cambiando scelta si ridisegnano due righe. Se la finestra si stringe, la colonna si smonta e la scelta resta.
- **Nessun modulo doppio.** `PersonPanel` è di sola lettura più Presenza; "Modifica" apre `GuestSheet` com'è. Il salvataggio della presenza esce da `GuestSheet` in `useSetResponse`, usato da entrambi. I posti escono da `TableSheet` in `TableSeats`, usato dal foglio (telefono) e da `TablePanel`; il modulo del tavolo resta solo nel foglio (`formOnly`).
- Chiudendo un foglio aperto dalla colonna, il focus torna al pulsante che l'ha aperto; se non c'è più, alla riga scelta.

### 2. Invitati a pezzi
`GuestsScreen` resta il guscio: stato, testata, linguette, scheda Inviti. Calcoli in `use-guests-model.ts`, fogli e conferme in `GuestsSheets.tsx`, tipi in `screen-types.ts`, più `PeoplePane.tsx` e `TablesPane.tsx`. T1 sposta soltanto: stesso aspetto, stessi test verdi. `useInvitesDraft` resta nel guscio (le bozze sopravvivono al cambio di linguetta).
- **Gruppi chiusi sul telefono senza salto:** il gruppo mai toccato ha il corpo `hidden md:block`; dopo il primo tocco vale lo stato scelto. Sopra 100 persone il corpo non si monta, come oggi.
- **Colonne della lista** secondo la larghezza della lista (`@container`, già in Tailwind 4), non dello schermo: `rowColumns` resta l'unica griglia per intestazione e righe.
- **Cerca:** `#guest-search` resta sempre nell'HTML; sotto 768 px è nascosto finché non si tocca la lente (`useEarlyInput` continua a valere).
- `data-wide` (1456 px) sul guscio, non sulle singole schede: cambiando linguetta la testata non si sposta. La scheda Inviti si allarga oltre ~1350 px, senza modifiche al suo codice; T3 la guarda a 1440 e 1920.

### 3. Soldi: una lettura, due pagine
- Nuovo gruppo `src/app/(app)/budget/(soldi)/`: `layout.tsx` fa la lettura unica (`loadBudget`, `loadCostsSummary`, permesso di scrittura); `page.tsx` rende `<CategorySlot id={null} />`; `[id]/page.tsx` controlla uuid ed esistenza, poi `<CategorySlot id />`; `[id]/not-found.tsx` si sposta con lei. `loading.tsx` ed `error.tsx` restano in `budget/` e coprono anche il layout; `costi/` resta fuori, invariata.
- `MoneyShell` (client, nel layout) mostra totale, pagamenti e categorie e mette `children` nella colonna della categoria; `CategorySlot` prende i dati dal contesto e disegna `CategoryDetail`. Una categoria inesistente fa comparire `not-found` nella colonna, da sola sul telefono.
- **La parte dell'indirizzo è sempre nell'HTML; l'altra si monta solo sul computer,** nello spazio riservato (stessa regola del punto 1). Titolo della categoria: `h1` sul telefono, `h2` sul computer.
- Righe `<Link scroll={false}>`: il layout non si rimonta, quindi scorrimento e focus restano. Nessun `loading.tsx` dentro `[id]`: la categoria di prima resta finché arriva la nuova.
- **Dati freschi.** Un layout non si rilegge navigando (documentazione di Next, `layout.md`, Caveats): `MoneyShell` chiama `router.refresh()` a ogni cambio d'indirizzo interno, così le modifiche dell'altro partner arrivano come oggi. Dopo un'azione Next ridisegna la rotta corrente nella stessa risposta (`server-actions.md`); T2 lo prova anche per il layout e, solo se serve, usa `revalidatePath("/budget", "layout")`.
- `/budget` sul computer sceglie la categoria con l'importo più alto **all'apertura** e la tiene finché esiste, anche se gli importi cambiano. L'indirizzo non cambia.

### 4. Un solo conto dei soldi
`dom/budget/outlook.ts`, funzione pura usata da Soldi e Home. `impegnato = pagato + da pagare` (cifre di `budgetTotals`, che contano già chi ha pagato più del concordato); `spesa = max(stima, impegnato)`.
- Barra: Pagato = `paid` · Concordato da pagare = `remaining` · Stimato = `spesa − impegnato` · Libero = `max(0, budget − spesa)`.
- Il massimo evita il doppio conteggio: una location concordata è sia nella stima sia nelle voci. **Oltre:** `spesa > budget`. **Vicino:** `spesa × 100 ≥ budget × 95` e non oltre. Centesimi interi.
- Senza stima completa con location non c'è "Vi restano" (testi in D §5); se il solo impegnato supera il budget vale comunque "Oltre".
- Home riceve l'impegnato dalle voci che legge già (`home/data.ts:214`), dentro `PaymentsData`: nessuna lettura in più. Se quella lettura fallisce, il riquadro mostra l'errore, non una cifra sbagliata.

### Contratti
T1 li scrive per primi; dopo, si cambiano solo passando dall'architetto.
```ts
// src/components/SideColumn.tsx
export const WIDE = "(min-width: 1024px)";
export function useWide(): boolean;            // useMediaQuery(WIDE), per il disegno
export const isWideNow: () => boolean;         // per i clic
export function SideColumn(p: { labelledBy: string; className?: string; children: ReactNode }): ReactNode;
export function Chip(p: { pressed: boolean; onPressedChange: (next: boolean) => void; children: ReactNode }): ReactNode; // Chip.tsx
// StackedBar: nuova prop facoltativa `legend?: ReactNode`; senza, la legenda di oggi
// gst/screen-types.ts (i tipi di oggi restano dove sono, qui si riesportano)
export type ScreenSheet = …;                   // Sheet_ di oggi + { kind: "table"; formOnly?: boolean } + { kind: "presence" }
export interface PeoplePaneProps {
  model: GuestsModel;                          // ritorno di useGuestsModel
  partners: PartnerNames; canWrite: boolean; rsvp?: RsvpProps;
  filters: GuestFilters; onFilters: (next: GuestFilters) => void; list: ListState;
  handlers: ListHandlers;                      // onOpen decide foglio o colonna
  personId: string | null; onPerson: (id: string | null) => void;
  person: GuestSheetRsvp | null;               // presenza e invito della persona scelta
  menu: readonly MenuAction[]; send: readonly SendChoice[];
  selection: ReactNode | null;                 // SelectionBar: in basso o nella colonna
  openSheet: (sheet: ScreenSheet) => void; askDelete: (guest: GuestView) => void;
}
export interface TablesPaneProps {
  tables: readonly TableView[]; guests: readonly GuestView[]; groups: readonly GroupView[];
  occupancies: ReadonlyMap<string, Occupancy>; canWrite: boolean; roomReady: boolean; actions: ReturnType<typeof useGuestActions>;
  vista: Vista; tableId: string | null; onTable: (id: string | null) => void;
  onOpen: (table: TableView) => void;          // foglio sul telefono, scelta sul computer
  onForm: (table: TableView | null) => void;   // null = Crea tavolo
  onDelete: (table: TableView) => void; onMove: (id: string) => void;
  focusRequest: MoveRequest | null; moveRequest: MoveRequest | null;
  onFocusHandled: () => void; onMoveHandled: () => void;
}
// gst/TableSeats.tsx (usato da TableSheet e TablePanel); onDone: il foglio si chiude, la colonna resta
export interface TableSeatsProps extends Pick<TablesPaneProps,
  "tables" | "guests" | "groups" | "actions" | "canWrite" | "onDelete"> {
  table: TableView; occupancy: Occupancy; onMove?: (id: string) => void; onDone: () => void;
}
// gst/use-set-response.tsx
export function useSetResponse(p: { onStale: () => void }): {
  save: (guest: GuestView, draft: ResponseDraft, expected: string | null) =>
    Promise<{ ok: true; outcome: SetResponseOutcome } | { ok: false; message: string | null }>; // null = conflitto, scelto di non salvare
  undo: (items: RestoreItem[], name: string) => Promise<void>; pending: boolean; dialog: ReactNode;
};
// dom/budget/outlook.ts
export type MoneyEstimate = { state: "ready"; cents: Cents } | { state: "partial" | "no_location" | "none" };
export function moneyEstimate(g: { state: GrandState; totalCents: Cents | null }): MoneyEstimate;
export interface MoneyOutlook {
  state: "no_budget" | "unknown" | "ok" | "near" | "over";
  budget: Cents | null; spent: Cents | null;   // null senza stima completa
  paid: Cents; toPay: Cents; estimated: Cents; free: Cents;
  over: Cents; percent: number | null; committedWins: boolean;
}
export function moneyOutlook(budget: Cents | null, totals: Pick<BudgetTotals, "paid" | "remaining">, estimate: MoneyEstimate): MoneyOutlook;
export function categoryAmount(items: readonly BudgetItem[], categoryId: string): Cents; // D §5
```

### Modifiche ai contratti (T1)
`TablesPaneProps.onVista`; `PeoplePaneProps.emptyExtra` (la pagina avvolge `PeoplePane` in `InviteListContext`; `selection` è `null` finché T3 non la sposta nella colonna); `TableSeatsProps`: `tables: GuestTable[]`, `occupancy` anche `null`, più `onStale` e `witnesses`.

### Modifiche ai contratti (T3)

`PeoplePaneProps.person` diventa `personRsvp(guest)` (la colonna sceglie la persona dall'ordine della lista); in piu `searchOpen` e `onCloseSearch`. `ScreenSheet` perde `presence`: il foglio "Presenze" del telefono vive in `PeoplePane`. `GuestSheetRsvp.invite` porta `choices` (i pulsanti di "Il suo invito") al posto di `onOpen`.

## Alternative scartate
| Opzione | Pro | Perché no |
|---|---|---|
| Moduli di oggi dentro la colonna, sempre modificabili | nessuna scheda nuova | il disegno approvato è di lettura; cambiando riga si perderebbero le modifiche |
| Disegnare foglio e colonna insieme e nasconderne uno col CSS | nessuna attesa | id e testi doppi, 500 righe più pesanti, doppia lettura |
| Soldi con due pagine che ridisegnano tutto | nessun layout | a ogni categoria si perdono focus e scorrimento e lampeggia lo scheletro |
| Conto voce per voce (concordato + stimato non collegato) | conta anche le voci scritte a mano | conterebbe due volte ciò che non è collegato e cambierebbe Home quasi sempre |

## Rischi
| Rischio | Prob. | Impatto | Contromisura |
|---|---|---|---|
| T1 cambia qualcosa spostando 1500 righe | media | alto | T1 da solo su `gst/`, test solo spostati, non cambiati; revisione prima di S2 |
| Dati vecchi nel layout di Soldi | media | medio | `refresh` (punto 3); le versioni bloccano comunque le scritture vecchie |
| `h1` → `h2` e colonna dopo l'idratazione: salto | bassa | medio | spazio riservato dal CSS, stesse misure di testo, CLS misurato (AC3) |
| Test indeboliti per farli passare | media | alto | elenco sotto; ogni modifica spiegata nel commit, il revisore confronta |

## Passi
| Passo | Attività | Che cosa si vede alla fine |
|---|---|---|
| S1 | T1, T2 (parte 1: conto, Home, rotte) | Invitati identica a oggi; Home col conto nuovo |
| S2 | T2 (parte 2: aspetto), T3, T4 | le tre pagine nuove, su telefono e computer |
| S3 | T5, T6 | prove complete, misure, documenti, foto da confrontare coi disegni |

## Attività
Massimo tre agenti insieme. I test accanto al codice seguono il codice.

| # | Attività | Chi | File di proprietà | Dopo | AC |
|---|---|---|---|---|---|
| T1 | Contratti e pezzi comuni (**primo commit**, sblocca T2), poi divisione di `GuestsScreen` senza cambiare l'aspetto; `TableSeats` e `useSetResponse` estratti; test dei tavoli (`components.test.tsx:759-1027`) spostati in `tables.test.tsx` | developer A | `src/components/{SideColumn,Chip,StackedBar}.tsx` e test, tutta `gst/` | – | 1, 3, 12 |
| T2 | `outlook.ts` con test; Home; rotte e `MoneyShell`; poi aspetto di Soldi, `canWrite`, stati | developer C | `dom/budget/**`, `bud/**`, `src/app/(app)/budget/**` (non `costi/`), `src/features/home/**`, `src/components/{BudgetBar.tsx,presentational.test.tsx}`, `tests/integration/{home.data,budget.data}.test.ts` | primo commit di T1 | 2, 3, 7-10, 13 |
| T3 | Persone: riepilogo, pastiglie, righe, `PersonPanel`, selezione nella colonna, foglio "Presenze", filtro "Inviti da mandare", testata | developer A | `gst/`: tutto ciò che non è di T4; `src/features/rsvp/{PresenceCard,DietSummary,DateNotice}.tsx` e i test `{components,presence,couple-tools}.test.tsx`; `src/features/invites/couple/SendMenu.tsx`; `src/app/(app)/invitati/**`; `dom/guests/**` | T1 | 1-5, 10, 12, 13 |
| T4 | Tavoli e Sala: griglia, `TablePanel`, elenco compatto, sigle, oltre capienza, disposizione | developer B | `gst/`: `Table*`, `TablesPane`, `Room*`, `MapTable`, `MoveBar`, `UnplacedList`, `TouchBanner`, `Seat*`, `ChangeSeatDialog`, `WitnessesSwitch`, `use-room-move`, `{tables,seats,room}.test.tsx` | T1 | 1-3, 6, 10, 13 |
| T5 | Test del browser: aggiornamento, `e2e/nuova-grafica-2.spec.ts`, prova completa finale | qa-engineer | `e2e/**` | T2, T3, T4 (aiuti in `e2e/support` già in S2) | tutti |
| T6 | Documenti (sotto) | technical-writer | `docs/**` | T2, T3, T4 | 1 |

La prova dei 500 si lancia già in T3; se la macchina è lenta decide la CI. `categoryIcon` (oggi in `home/Tiles.tsx`) va in `src/components/category-icon.tsx`, di T2. `BudgetBar` si cancella se nessuno lo usa più. Se T4 ha bisogno di `GuestsScreen` o `GuestsSheets`, lo chiede a T3.

## Piano dei test
| Livello | Che cosa | AC | Chi |
|---|---|---|---|
| Unità | `outlook`: 0; 94,99 / 95 / 100 / 100,01 %; impegnato sopra, uguale e sotto la stima; pagato più del concordato; stima parziale, senza location, assente; budget assente e 0; somma delle parti = budget. `categoryAmount`: annullate, concordata senza importo. `rowColumns` per larghezza della lista | 7, 8, 10 | T2, T3 |
| Componenti | con `matchMedia` finto: colonna assente se stretto, presente se largo; scelta iniziale, filtro, elimina e Annulla, selezione; presenza: salva, annulla, conflitto, errore, preferenze; `TableSeats` uguale in foglio e colonna; `MoneyShell`: categoria più alta tenuta, sola lettura | 2-6, 9, 13 | T2-T4 |
| Integrazione | `loadMoney` e Soldi danno la stessa `MoneyOutlook` sullo stesso matrimonio | 7 | T2 |
| Browser | `nuova-grafica-2.spec.ts`: sette larghezze; A1-A10 pieni e quasi vuoti; lista entro 436 px; tastiera; CLS; errori in console; id doppi; axe chiaro e scuro; sola lettura; Indietro fra categorie; modifica dell'altro partner visibile cambiando categoria | 1-3, 9-13 | T5 |

**Test esistenti che cambiano e come tengono il significato**

| Test | Perché si rompe | Come resta uguale |
|---|---|---|
| `invitati.desktop`, `rsvp.{couple,invitati,tools}`, `invitati.party`, `save-the-date`, `partner`, `a11y` | sul computer la riga non apre più il modulo; sul telefono i gruppi partono chiusi | aiuto unico `openPerson(page, nome)`: apre il gruppo se chiuso, tocca la riga, sul computer preme "Modifica". Le verifiche dopo non cambiano |
| `invitati.desktop.spec.ts:164` (500) e `:211` (1200) | testo del numero e disposizione | restano `guests-count` ("502 persone", filtrando "1 di 1202 persone"), `guest-list`, `guest-group h2 button`; limite di 1 s e 100 righe **invariati** |
| `invitati.desktop` 98-151 e `row-columns.test.ts` | colonne secondo la lista | a 768 px ancora 6 colonne; Nome almeno 8 rem; intestazione e righe con la stessa griglia |
| `invitati.{sala,sala.axe}.desktop` | il tavolo si apre nella colonna | aiuto `tablePanel(page)`; stesse verifiche su posti, spostamento e conflitti |
| `invitati.{mobile,tavoli.mobile,sala.mobile}`, `inviti.*.mobile` | pulsanti del gruppo dentro "Azioni", lente | si passa dal nuovo percorso; ogni azione resta provata |
| `early-typing.mobile.spec.ts:107` | sul telefono il campo è dietro la lente | stessa prova a 768 px, dove il campo si vede subito |
| `nuova-grafica` 216-239 e "Invitati: the buttons of a group…" | un solo pulsante più "Azioni" | restano allineamento ±1 px, altezze uguali, titolo leggibile |
| `budget`, `other-costs`, `location-costs`, `cache`, `degraded` | avanzamento in `BudgetBar`; pagamenti in due colonne | restano `budget-total`, `sum-*`, `budget-unassigned`, `category-*`, `item-*`, `payment-*`, cercati dentro la loro regione; `stacked-bar` al posto di `budget-bar` |
| `home/{boxes,box-data}.test`, `home.data.test` | `loadMoney` riceve l'impegnato | i casi di oggi (impegnato 0) danno gli **stessi numeri**; si aggiungono i nuovi |

**Durante il lavoro si lanciano solo:** T1 e T3 `invitati.{desktop,mobile,party,nav}`, `rsvp.{couple,invitati,tools}`; T4 `invitati.{tavoli.mobile,sala.mobile,sala.desktop,sala.axe.desktop}`; T2 `budget`, `other-costs`, `location-costs`, `home`. T5, prima della suite intera: anche `a11y`, `layout`, `nuova-grafica*`, `themes`, `partner`, `save-the-date`, `early-typing.mobile`, `cross-browser`, `inviti.*`. La suite intera una volta sola, alla fine.

## Documentazione
| Tipo | Dove | Che cosa |
|---|---|---|
| Funzionale (è anche la Guida nell'app) | `docs/functional/{invitati,budget,sala-e-posti,conferme-di-presenza,home-e-novita}.md` | dove si trovano le funzioni su telefono e computer; che cosa conta "Vi restano" |
| Tecnica | `docs/technical/architettura.md` | colonna di destra, layout di Soldi, conto unico |
| ADR | `docs/adr/0016-…` | colonna di destra montata solo sul computer: regola per la terza uscita |

## Rilascio
- PR con etichetta `e2e-full` → anteprima Vercel → sì esplicito → merge = produzione. Nessuna migrazione, nessun interruttore.
- Ritorno indietro: Instant Rollback di Vercel, poi `git revert`. Nessun dato da ripristinare.
- Dopo il rilascio, solo lettura: Invitati (tre linguette, Sala), Soldi, una categoria e Home a 390 e 1440 px; stessa cifra in Home e Soldi; nessun errore nei log.

## Scostamenti dal design
| # | `design.md` | Piano | Motivo |
|---|---|---|---|
| 1 | §5: barra con `min(P, C)` e `C − min(P, C)`; spesa `max(S, C)` | `paid`, `remaining`; spesa `max(S, paid + remaining)` | la legenda coincide con i cinque valori e chi ha pagato più del concordato è contato |
| 2 | §3: sopra 100 persone si apre il primo gruppo | i gruppi restano chiusi, la colonna mostra la prima persona | nessun salto dopo il caricamento; il test dei 500 resta com'è |
| 3 | §5 non dice quando la scelta di `/budget` cambia | fissata all'apertura | la colonna non cambia mentre si modifica una voce |
| 4 | non parla della larghezza della scheda Inviti | cornice unica a 1456 px | la testata non si sposta cambiando linguetta |
| 5 | §5: "costi non leggibili" come stima parziale | Soldi mostra solo il budget, senza frase; Home il suo errore di oggi | "manca ancora qualche dato" sarebbe falso |
| 6 | §5: "Non assegnato" solo se > 0 | scritto sempre, anche a € 0 | come oggi |
| 7 | §3: chi non è più nel filtro lascia la colonna alla prima persona | dopo un salvataggio dalla colonna la persona resta finché non se ne sceglie un'altra | il tocco successivo non deve scrivere su un'altra persona (REV3, deciso dal coordinatore) |
| 8 | §9: Presenza = gruppo di radio | tre pulsanti `aria-pressed` in un gruppo "Presenza di {nome}" | le frecce di un gruppo di radio scrivono senza conferma (REV3-4) |
| 9 | V1: prima riga entro 422 px | entro 436 px | il logo vero, uguale in tutte le pagine, è 14 px più alto di quello del disegno |

## Decisioni, modifiche ed esito
Decisioni e modifiche in `log.md`. Esito: in produzione dal 2026-12-25 (PR 48, b7c4a6df), nessuna migrazione, nessun errore dopo il rilascio.
