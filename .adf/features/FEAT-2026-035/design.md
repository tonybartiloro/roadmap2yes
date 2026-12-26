# FEAT-2026-035 — Foto e video degli ospiti: design

Bozze (da approvare) in `scratchpad/f35/`, fuori dal repo: `ospiti-telefono-1…4`, `ospiti-computer-galleria`, `coppia-telefono-1,2`, `coppia-computer-1…7`, `controllo-320.png`; si rigenerano con `build.mjs`. Dati e scene finti, QR disegnato. Dove immagine e testo differiscono, vale il testo.

## Dove sta
- **Invitati → scheda `Foto`** (`/invitati?vista=foto`, quarta). Il permesso è quello di Invitati (brief), il menu del computer è pieno, quello del telefono ha "Altro"; due tocchi.
- **Impostazioni** in Opzioni → Matrimonio → "Foto degli ospiti" (`/altro/foto-ospiti`, AC1); anche dall'icona nella scheda Foto.
- **Home**: card "Foto degli ospiti" (quante, miniature, "Guarda le foto", "Mostra il QR") dal giorno prima a 30 giorni dopo; il giorno stesso accanto a "È oggi". Richiesta di rimozione: `NoticeRow` sempre (AC11).

## Ospiti
Logo in alto a sinistra, **copertina** con colori, ornamento e sigillo dello stile degli inviti (`tones.ts`), poi tema dell'app. L'ornamento non tocca mai testo o sigillo. Senza menu laterale: colonna centrata. Mai il nome di un servizio.

1. **Primo ingresso**: copertina, nome (2-40), "Prima di caricare" (BR9), "Ho capito, continua", poi la scelta dei file. Dopo: copertina piccola con (i) per rileggere e "Cambia nome".
2. **Carico** ("Le tue foto e i video", "1 di 3 arrivate"): una riga per file (miniatura, nome, peso, barra, stato, X), rifiuti con motivo (BR13), "Ti restano", "Aggiungi altre". "Guarda le foto di tutti" scorre, **non cambia pagina**: il carico continua.
3. **Galleria**: "Tutte" / "Le mie", gruppi per giorno, griglia quadrata (3 colonne, 6 dal computer), nome su pastiglia scura, "Aggiungi foto" fluttuante (computer: nella copertina).
4. **Una foto**: tutto schermo scuro, frecce e scorrimento, nome, giorno e ora. Altrui: "Salva" (solo foto), "Chiedi di toglierla". Propria: "Salva", "Elimina". Togliere chiede conferma.
5. **Link personale dopo il sì**: card "Foto e video" sotto le risposte, prima della Lista nozze, con link in alto come `GiftTopLink`: "Carichi come…" o "Chi sei?" (solo chi ha detto sì; senza scelta "Scegli" spento, "Dite prima chi siete"). La prima volta BR9 in un foglio con "Ho capito".
6. **Non aperta / chiusa**: copertina e un riquadro. **Ferma / senza spazio**: riquadro oro sopra la galleria, senza pulsanti di carico.

**Uscita 1**: niente foto altrui né card nel link: "Le tue foto" sotto il carico (AC9); card QR con "Salva come immagine" al posto del cartoncino (uscita 3).

## Coppia
- **Computer**: card stato (raccolta, conteggio, spazio, Ferma, Impostazioni) e card QR (cartoncino, copia, condividi, "Altro" con "Salva come immagine", "Fai una prova", "Cambia il codice"), avviso richieste, filtri con "Scarica tutto" e "Seleziona", griglia a 5 (nascosti per primi). `SideColumn`: file (il più recente se non scelto), "Scarica" · "Nascondi" · "Elimina", "Correggi il nome" (solo dal QR), "Blocca".
- **Telefono**: in colonna; "Il QR", il file e "Scarica tutto" in un `Sheet`.
- **Selezione**: spunte, "3 scelte", "Nascondi" / "Elimina" (telefono: barra sopra la navigazione; "Nascosta" diventa sola icona).
- **"Scarica tutto"** (uscita 3, AC14), solo con permesso di scrittura. Prima numero e peso, nascosti compresi. Chrome/Edge: scelta della cartella, "32 di 51 file", quanto manca, "Ferma", ripresa dai mancanti. Altri: parti zip numerate (500 MB, ipotesi fino alla prova), fatte con spunta, "Riprova" sulla sola fallita, consiglio Chrome/Edge. File illeggibili: elenco alla fine. Nomi `2027-06-12_18-40_Anna_0012.jpg`. Telefono: "usate un computer", "Copia l'indirizzo della pagina", file singoli.
- **Prima volta**: tre passi, "Collega Google Drive", anteprima ospite.
- **Impostazioni** (`OptionsFrame`, `SideIndex`): interruttore, Ferma, Prova (telefono: a tutta larghezza); limiti; "Elimina tutte le foto e i video" (parola da scrivere, BR18).
- **Dove stanno le foto**: un solo elenco numerato, uguale per foto e video: 1. Google Drive, 2. Cloudflare, 3. Backblaze (nelle bozze le righe Foto/Video sono superate). Si usa il primo collegato con posto; l'ordine non si cambia. Per spazio: stato, occupato, quanti file. Uscita 1: solo Drive e Backblaze.
- **Collega Google Drive**: (1) account: si collega solo quello che crea il progetto, detto subito; (2) progetto in "Personal mode" (scelta definitiva): tipo Web, indirizzo di ritorno, Drive attivo; (3) due codici mai rimostrati, codice di accesso, "Collega con Google"; (4) scrive, rilegge, cancella. Guida con immagini.
- **Collega Backblaze** (non disegnato, stessa forma): regione europea all'iscrizione (non si cambia); chiave principale usata una volta e non conservata. **Cloudflare** (uscita 3): prima di tutto "chiede un metodo di pagamento".
- **Cartoncino**: 4 su A4 o un A4; titolo proposto "Il nostro matrimonio, visto da voi", riga, "Scarica il PDF".

## Stati
| Dove | Caricamento | Vuoto | Errore / limite | Riuscito | Permesso |
|---|---|---|---|---|---|
| Pagina QR | scheletro | "Ancora nessuna foto. La prima può essere tua." | BR12; codice vecchio: `LinkUnavailable` | — | "Da questo telefono non si può caricare." |
| Carico | "Preparo…" | — | BR13; "Hai finito il tuo spazio"; "2 file non sono finiti: sceglili di nuovo" | "Caricata"; "Già caricata"; con P1 "La vedranno dopo il sì degli sposi" | — |
| Galleria | quadrati grigi | "Non hai ancora caricato niente." | "Non si vede su questo dispositivo"; traffico gratuito del mese finito (AC10): immagine ferma, "Questo video per ora non si può guardare qui" | toast "Eliminata." / "Fatto: non la vede più nessuno." | — |
| Scheda Foto | `Skeleton` | "Le foto appariranno qui." | `ErrorState`; "Non c'è più"; "Non raggiungibile"; "Da eliminare"; "Nascosta" con "Rimettila" / "Elimina" | toast | sola lettura: resta "Scarica" |
| Spazi | "Sto provando…" | "Non collegato" | passo fallito e cosa fare | "Collegato" | solo stato |

Prova (AC8): banda "È una prova: gli ospiti non la vedono". Data non scelta: "Potrai caricare quando gli sposi avranno scelto la data." Persona eliminata: "Un ospite". Scollega: "Ha 46 file: restano lì, ma spariscono dall'app finché non ricollegate lo stesso account."

## Componenti
- Riuso: `PageHeader`, `Tabs` di `GuestsScreen`, `SideColumn`, `Sheet`, `ConfirmDialog`, `Chip`, `Segmented`, `NoticeRow`, `EmptyState`, `ErrorState`, `Skeleton`, `ui/*`, `OptionPage`, `RsvpShell`, `Logo`, `LinkUnavailable`.
- Nuovi: griglia dei file (condivisa, a pezzi), visore, elenco del carico, copertina (da `cardTones`), card stato, card QR, riga spazio, finestra "Scarica tutto", `RsvpShell` largo per la galleria da computer.

## Accessibilità e adattamento
- Ogni foto è un pulsante "Foto di Marta, sabato 21:42"; in selezione una casella. Pastiglia scura al 68%: contrasto ≥ 4,5 anche su bianco.
- Visore, fogli e finestre: fuoco dentro, Esc, frecce, ritorno alla miniatura (dopo eliminazione, la successiva).
- `progress` con nome; `aria-live` per arrivata, rifiutata, rete persa e tornata, parti scaricate; stati sempre con testo. "Mostra altre" oltre allo scorrimento; niente autoplay.
- Comandi 44 px, `tabular-nums`, chiaro e scuro (copertina e cartoncino restano coi colori dell'invito, QR scuro su bianco).
- 320 px: copertina piccola senza sigillo; "Ferma" e coppie di campi a capo. 1024-1280: griglia a 4, card stato e QR in colonna.

## Controlli visivi di accettazione
1. 390 e 1440×900 come le bozze; logo in cima ovunque; niente tagliato a 320; chiaro, scuro, axe pulito.
2. Nessuna icona sopra parola e numero (salvo la navigazione); pesi, pulsanti e bordi delle card allineati.
3. Nomi leggibili su ogni foto; "Anna" e "Anna (2)".
4. Dal QR nome e "Ho capito" prima di tutto; nessun servizio in testi, errori, indirizzi, file degli ospiti.
5. Rete tolta a metà: aspetta e riparte; un file troppo grande non ferma gli altri.
6. Da Home a foto e QR in un tocco; "Scarica tutto" visibile nella scheda Foto.
7. Ogni stato della tabella, col fuoco dopo elimina e nascondi.

## Obiezioni al brief
| Id | Gravità | Cosa | Proposta (già applicata) |
|---|---|---|---|
| DES-1 | major | AC3 chiede "Ho capito" solo dal QR: dal link si caricherebbe senza BR9 | una volta anche dal link |
| DES-2 | minor | "Chiedi di toglierla" senza conferma: un tocco sbagliato nasconde una foto | una conferma, senza nome né motivo |
| DES-3 | minor | "Ti restano" per ospite può promettere più del totale rimasto | il minore dei due |

## Aperti
- "Personal mode" e l'invio a Drive dal browser sono da provare prima del Gate B (`feasibility.md` §8): se cambiano, cambiano questi passi.
