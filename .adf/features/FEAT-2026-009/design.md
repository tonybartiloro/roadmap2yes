# FEAT-2026-009 — Lista nozze: UX/UI design (FINALE, F2)

Riferimenti: `brief.md` (AC1-AC14, D1-D12), `plan.md`, `reviews/f1-designer.md`, `reviews/f2-designer.md`. Stile, componenti e tono come Invitati e Budget; solo token del tema (nessun colore fisso: chiaro, scuro e 12 temi).

## Barra: 7ª voce (misura, T1)
Misurato nel browser con i font reali dei temi (600, `tracking-tight`), larghezza del testo in px:
| Etichetta | 12 px (min-max sui temi) | 11 px |
|---|---|---|
| Percorso | 39,1 (Source Sans) - 51,3 (Work Sans); Inter 49,0 | 35,9-47,1 (Inter 44,9) |
| Opzioni | 36,0-43,4 | 33,0-39,8 |
| Regali, Invitati, Budget | 27,6-38,9 | 25-36 |
Con `flex-1` a 7 voci a 320 px ogni voce è 45,7 px (41,7 di testo): "Percorso" sfora in quasi tutti i temi anche a 11 px. Oggi, a 6 voci (49,3 px di testo), sfora già con Work Sans a 12 px.
**Regola (sostituisce `flex-1` e D8 a 11 px):** `li` con `flex-auto min-w-11` (cresce in base al contenuto, mai sotto 44 px); `px-0.5`; testo `text-[11px]` sotto 360 px, `text-xs` da 360 px; solo sotto `md`. Somma calcolata a 320 px, 11 px, caso peggiore (Work Sans): 44 + 51,1 + 44 x 5 = 315 px <= 320; Inter: 313 px. A 360 px, 12 px, Work Sans: 323 px <= 360. Nessuna etichetta a capo (`whitespace-nowrap`). Il rail da 768 px è una colonna: invariato. Verifica reale in F3 a 320 e 360 px, in almeno Work Sans e Inter. Icona `Gift`, etichetta "Regali", posizione tra "Invitati" e "Opzioni".

## Screens and flows
Route `/regali`, titolo "Lista nozze", link "Aiuto" alla Guida come le altre pagine.
1. **Intestazione e riepilogo:** 4 riquadri (AC9): "Lista", "Ricevuti", "Denaro ricevuto", "Da ringraziare". Mobile: griglia 2 x 2; da 1024 px: 4 in riga. "Da ringraziare" è un pulsante: apre "Ricevuti" con il filtro e sposta il focus sul titolo della scheda; annuncio "Mostro i regali da ringraziare: N".
2. **Layout:** sotto 1024 px schede "Lista" e "Ricevuti" (`role=tablist`, frecce, scheda attiva in grassetto + barra, come la barra di navigazione); da 1024 px due colonne (Lista 55%, Ricevuti 45%), senza schede, ciascuna con il suo titolo; le due colonne scorrono con la pagina.
3. **Voce nuova:** pulsante "Aggiungi un regalo" (in Lista, sempre in cima) -> foglio "Nuova voce": tipo (due scelte "Regalo" / "Quota", nessuna preselezionata), nome, link, prezzo o obiettivo, note. Salva -> la voce compare, il focus va sulla nuova riga, annuncio "Voce aggiunta".
4. **Promesso:** su un Regalo "Da regalare", "Segna promesso" apre un dialogo piccolo con "Da chi (facoltativo)" e "Segna promesso". "Togli promesso" è immediato, con toast e Annulla.
5. **Ricevuto:** "Segna ricevuto" su una voce (o "Segna un regalo ricevuto" in alto) -> foglio "Regalo ricevuto" (campi come AC6). Su una Quota il foglio si apre con la voce già scelta e l'importo in evidenza. Dopo il salvataggio: toast "Segnato come ricevuto" con "Vedi" (porta alla riga in "Ricevuti", focus sulla riga).
6. **Ringraziato:** "Segna ringraziato" è un tocco: salva oggi, toast "Ringraziato il {data}" con Annulla (8 s) e "Cambia data" (apre `ThankDateDialog`). Sulla riga già ringraziata: "Cambia data" e "Togli ringraziato" in un menu "Altre azioni".
7. **Eliminare:** voce senza ricevuti: subito, toast con Annulla. Con ricevuti: dialogo di conferma (focus sul pulsante sicuro). Ricevuto: subito, toast con Annulla. Dopo l'Annulla il focus torna alla riga ripristinata; dopo l'eliminazione va alla riga successiva (o al titolo della scheda se non ce n'è).
8. **Ricevuti:** elenco dal più recente (data, da chi, cosa, importo, stato ringraziamento), 20 righe e "Mostra altri 20"; filtro "Da ringraziare (N)" come interruttore (`aria-pressed`).
9. **Quota:** riga con "€ 1.200 raccolti di € 3.000" e barra; "Contributi (N)" apre un elenco (disclosure) con da chi, importo, data, e "Segna ricevuto" per aggiungerne.

## Copy (italiano)
| Luogo | Testo |
|---|---|
| Vuoto totale | "Qui tieni i regali che desiderate e quelli che arrivano: cosa è promesso, cosa è arrivato, da chi, e chi devi ancora ringraziare." Pulsanti "Aggiungi un regalo" e "Segna un regalo ricevuto" (solo scrittura) |
| Lista vuota, con ricevuti | "Non avete ancora scritto una lista. Aggiungi i regali che desiderate." |
| Ricevuti vuoto, con voci | "Quando arriva un regalo, segnalo qui." |
| Filtro vuoto | "Hai ringraziato tutti." + "Mostra tutti" |
| Sola lettura | nessun comando; nota "Puoi guardare la lista, ma non modificarla." |
| Riepilogo | "Lista: 4 voci · € 1.250", "2 senza prezzo"; senza voci "Lista: nessuna voce"; tutte senza prezzo "Lista: 4 voci · prezzi non indicati"; "Ricevuti: 7 (2 fuori lista)"; "Denaro ricevuto: € 950"; "Da ringraziare: 3" |
| Stati Regalo | "Da regalare", "Promesso" / "Promesso da {chi}", "Ricevuto da {chi}, il {data}" (con icona: gift, hourglass/check, check-circle) |
| Quota | "€ 1.200 raccolti di € 3.000 · 40%"; senza obiettivo "€ 1.200 raccolti"; raggiunto "Obiettivo raggiunto · € 3.400 di € 3.000"; zero "Nessun contributo ancora" |
| Ringraziamento | "Da ringraziare", "Ringraziato il {data}", "Segna ringraziato", "Togli ringraziato", "Cambia data" |
| Toast | "Voce eliminata", "Regalo ricevuto eliminato", "Promesso tolto", "Ringraziato il {data}"; azione "Annulla" |
| Conferma eliminazione voce | titolo "Eliminare «{nome}»?"; testo "I 3 regali ricevuti restano, come fuori lista." (singolare "Il regalo ricevuto resta, come fuori lista."); pulsanti "Elimina" / "Annulla" |
| Limiti | "Hai raggiunto il massimo di 200 voci." / "Hai raggiunto il massimo di 1.000 regali ricevuti." sotto il pulsante disabilitato (`aria-describedby`) |
| Esportazione | avviso già previsto (nomi e importi di terzi) |
| Campi: errori | nome "Scrivi il nome del regalo." (80); link "Scrivi un indirizzo che inizia con http:// o https://." ; importo "Scrivi un importo valido, come 95,50."; "Da chi" "Scrivi da chi arriva il regalo." (120); "Cosa" "Scrivi cosa avete ricevuto, per esempio «Busta»." ; voce "Scegli per quale voce, o «Fuori lista»."; data "Scrivi una data che non sia nel futuro."; tipo "Scegli se è un regalo o una quota." |
| Campi: troppo lunghi | nome voce (80) "Il nome può avere al massimo 80 caratteri."; "Da chi" e "Promesso da" (120) "Il nome può avere al massimo 120 caratteri."; "Cosa" (80) "Il testo può avere al massimo 80 caratteri."; note (500) "Le note possono avere al massimo 500 caratteri."; link (2000) "Il link può avere al massimo 2.000 caratteri." (il campo ha già `maxLength`, il messaggio serve a incolla e controllo del server) |
| Aiuto campi | tipo: "Un regalo è un oggetto; una quota raccoglie denaro, come il viaggio di nozze."; importo ricevuto: "Obbligatorio per una quota."; "Cosa": "Per esempio «Busta» o «Servizio di piatti»." |

### Errori del database (`mapGiftsError`)
| Codice | Dove | Messaggio |
|---|---|---|
| `item_deleted` | foglio Ricevuto, campo "Per quale voce" | "Questa voce non c'è più. Scegline un'altra o «Fuori lista»." (il modulo resta aperto, la scelta passa a vuoto) |
| `amount_required` | campo Importo | "Per una quota serve l'importo." |
| `item_already_received` | campo "Per quale voce" (e Annulla di una eliminazione) | "È già segnato come ricevuto. Per un secondo regalo uguale scegli «Fuori lista»." Su Annulla/ripristino: toast "Non posso ripristinarlo: la voce ha già un regalo ricevuto." |
| `kind_locked` | campo Tipo (foglio voce) | "Non puoi cambiare il tipo: ci sono già regali ricevuti per questa voce." (campo Tipo disattivato con questo testo già prima di salvare, se ci sono ricevuti) |
| `23514` su `thanked_on` | `ThankDateDialog` | "La data non può essere prima del giorno del regalo ({data})." |
| `limit_reached` | pulsante / foglio | testi "Limiti" |
| `42501` | toast | "Non hai il permesso di fare questa modifica." |
| `not_found` / voce o ricevuto eliminati | toast + ricarica | "Questo elemento non c'è più. Ho ricaricato la pagina." (testo di Invitati) |
| `not_migrated` | pagina | "La lista nozze non è ancora disponibile. Riprova tra qualche minuto." |
| errore generico | toast | testo generico di Invitati |

### Conflitto (`ConflictDialog`, `field-labels.ts`)
Titolo e pulsanti del dialogo esistente. Valori leggibili: tipo "Regalo"/"Quota"; prezzo/obiettivo "€ 95,50" o "nessuno"; "Promesso da Anna" / "Non promesso"; "Da chi", "Cosa", "Data", "Ringraziato il {data}" / "Da ringraziare"; collegamento "Voce: {nome}" / "Fuori lista"; note troncate a 80 caratteri con "…". Conflitto sul toggle ringraziato o promesso: stesso dialogo.

## States
| Parte | Caricamento | Vuoto | Errore | Successo | Permesso negato |
|---|---|---|---|---|---|
| Pagina | `loading.tsx`: titolo + 4 riquadri e 3 righe in scheletro | testo di "Vuoto totale" | `error.tsx` con "Riprova"; `not_migrated` come sopra | riepilogo | senza `gifts/read`: pannello "su invito" come Invitati |
| Lista | scheletro righe | "Lista vuota" | per campo nel foglio; toast per le azioni | toast + focus riga | senza `gifts/write`: nessun pulsante, nota sola lettura |
| Ricevuti | scheletro righe | "Ricevuti vuoto"; filtro "Hai ringraziato tutti" | come Lista | toast + focus | come Lista |
| Fogli e dialoghi | pulsante "Salvo…" disabilitato, `aria-busy` | — | errori per campo, focus sul primo; conflitto = dialogo | si chiude, focus alla riga | — |
| Barra | — | — | `fail-open` come Invitati | — | voce assente senza `gifts/read` |

## P8 (Quota con obiettivo 0)
Confermata: obiettivo 0 mostrato come nessun obiettivo ("€ X raccolti", senza barra né %), conta € 0 nel valore della lista e non va in "senza prezzo" (BR1: 0 è un valore). Nel foglio l'aiuto dice "Lascia vuoto se non c'è un obiettivo."

## Components
| Bisogno | Riuso | Nuovo? |
|---|---|---|
| Barra | `src/components/AppNav.tsx` (regola sopra) | no |
| Fogli/dialoghi, conflitto, toast Annulla, importi, errori per campo | `src/features/guests/*`, `src/features/budget/*`, `src/components/ConflictDialog.tsx`, `ui/sonner.tsx` | no |
| Schede | pattern di selettore di Invitati/Budget, se assente `ui/tabs` esistente | no |
| `FundProgress` | — | sì: barra `role="progressbar"` (`aria-valuenow`, `aria-valuetext` "40 per cento"), solo con obiettivo > 0 |
| `PromiseDialog` | dialogo esistente | sì, piccolo: manca nei file di T9 (vedi f2-designer) |

## Accessibility
- Stato sempre testo + icona; barra con testo "40%" accanto, mai solo colore; "Ricevuto" con icona di spunta.
- Schede con `role=tablist/tab/tabpanel`, frecce; da 1024 px titoli `h2` per colonna.
- Focus: aggiunta -> nuova riga; eliminazione -> riga successiva o titolo; Annulla -> riga ripristinata; riepilogo "Da ringraziare" -> titolo scheda; filtro con riga che sparisce -> riga successiva. Mai focus perso sul `body`.
- Live region educata per toast, filtro e conteggi; errori `aria-invalid` + `aria-describedby`, focus sul primo.
- Bersagli >= 44 x 44 px (anche "Segna ringraziato", menu "Altre azioni", link esterno con icona e testo "(si apre in una nuova scheda)" nascosto). Link: `rel="noopener noreferrer"`.
- Tema scuro e 12 temi: solo token (`bg-card`, `text-muted-foreground`, `text-primary`), axe nei 12 temi; barra con `bg-primary` su `bg-muted` e testo con contrasto >= 4,5.
- Importi `tabular-nums`, `break-words`, mai troncati; `prefers-reduced-motion`: nessuna animazione sulla barra.

## Responsive behaviour
- 320 px: una colonna, schede, riquadri 2 x 2, righe con azioni sotto il testo (azione principale sempre visibile, il resto in "Altre azioni"), fogli a tutta larghezza, nessuno scorrimento orizzontale. 360 px: come 320. 768-1023: schede, rail laterale a icone (80 px). >= 1024: due colonne, riquadri in riga, rail con etichette (224 px); contenuto utile ~ 1280 - 224 = 1056 px a 1280 px.

## Mockup (320 px, scheda "Ricevuti")
```
Lista nozze                    Aiuto
[Lista: 4 voci · € 1.250 ][Ricevuti: 7 (2 fuori)]
[Denaro ricevuto: € 950  ][Da ringraziare: 3 ]
 ( Lista )  [ Ricevuti ]
 [Da ringraziare (3)]  [+ Segna un regalo ricevuto]
 3 dic · Anna Rossi
   Servizio di piatti            Da ringraziare
   [Segna ringraziato]  [Altre azioni]
 1 dic · Zii di Marco · Busta · € 200
   Ringraziato il 4 dic
[Home][Percorso][Scelte][Budget][Invitati][Regali][Opzioni]
```

## Visual acceptance checks (F3)
- [ ] Barra a 7 voci a 320 e 360 px, almeno con Work Sans e Inter: etichette intere, nessun a capo, bersagli >= 44 px, nessuno scorrimento orizzontale.
- [ ] Stati vuoti e parziali (testi sopra) a 320 e 1280 px; sola lettura; limite 200/1.000 con motivo.
- [ ] Flusso voce -> promesso -> ricevuto -> ringraziato (un tocco, Annulla, Cambia data) -> riepilogo -> filtro, con focus corretto a ogni passo.
- [ ] Quota: senza obiettivo, obiettivo 0, sotto, a, oltre; contributi apribili.
- [ ] Ogni messaggio d'errore della tabella dei codici e il dialogo di conflitto con valori leggibili.
- [ ] Due colonne da 1024 px, schede sotto; axe, scuro e 12 temi senza importi troncati.
