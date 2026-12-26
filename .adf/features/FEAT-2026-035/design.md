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

| Dove        | Caricamento     | Vuoto                                           | Errore / limite                                                                                                                               | Riuscito                                                                | Permesso                                  |
| ----------- | --------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------- |
| Pagina QR   | scheletro       | "Ancora nessuna foto. La prima può essere tua." | BR12; codice vecchio: `LinkUnavailable`                                                                                                       | —                                                                       | "Da questo telefono non si può caricare." |
| Carico      | "Preparo…"      | —                                               | BR13; "Hai finito il tuo spazio"; "2 file non sono finiti: sceglili di nuovo"                                                                 | "Caricata"; "Già caricata"; con P1 "La vedranno dopo il sì degli sposi" | —                                         |
| Galleria    | quadrati grigi  | "Non hai ancora caricato niente."               | "Non si vede su questo dispositivo"; traffico gratuito del mese finito (AC10): immagine ferma, "Questo video per ora non si può guardare qui" | toast "Eliminata." / "Fatto: non la vede più nessuno."                  | —                                         |
| Scheda Foto | `Skeleton`      | "Le foto appariranno qui."                      | `ErrorState`; "Non c'è più"; "Non raggiungibile"; "Da eliminare"; "Nascosta" con "Rimettila" / "Elimina"                                      | toast                                                                   | sola lettura: resta "Scarica"             |
| Spazi       | "Sto provando…" | "Non collegato"                                 | passo fallito e cosa fare                                                                                                                     | "Collegato"                                                             | solo stato                                |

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

## Uscita 2: galleria, richieste, link personale

Completa le sezioni sopra; dove differisce vale questa. Solo componenti e colori che ci sono già.

**Regola di allineamento.** Icona, parola e numero sempre su **una riga**, icona a sinistra, `gap-2`, centrate. Mai uno sopra l'altro. Pulsanti affiancati della stessa altezza (48 px) e larghezza. Titolo e conteggio sulla stessa linea di base; il conteggio va a capo intero, a sinistra. Bordo sinistro unico per copertina, titoli, filtri e griglia.

### Pagina degli ospiti

Ordine: logo, copertina bassa, eventuale riquadro di stato, carico (solo se c'è qualcosa), galleria. Con la galleria spenta la pagina resta quella dell'uscita 1.

- **Larghezze.** Telefono: a tutta larghezza meno 16 px, 3 colonne, spazio 6 px. Da 640 px 4 colonne. Computer: colonna centrata di 1152 px, 6 colonne, spazio 8 px. Quadrati `rounded-md`, foto a riempire, nessun bordo.
- **Testata**: "Le foto di tutti", a destra "248 foto e 12 video"; sotto, `Segmented` "Tutte" · "Le mie". Sul computer testata e `Segmented` su una riga.
- **Giorni**: "Sabato 12 giugno" in `font-heading`, resta in alto scorrendo, fondo pieno del tema.
- **Riquadro**: pastiglia scura col nome in basso a sinistra (una riga, tagliata); video: pastiglia in alto a destra "▶ 0:18" su una riga. Le proprie: "Tu". Comparsa in dissolvenza di 150 ms, spenta con movimento ridotto. Al passaggio del mouse la foto si schiarisce appena, senza muoversi.
- **Pulsante fluttuante** (telefono): pillola in basso al centro, icona e "Aggiungi foto" su una riga; appare quando quello del carico esce dallo schermo; margine sotto l'ultima riga perché non copra nulla. Computer: resta nella copertina.
- **Carico finito**: una riga sola, "3 file arrivati. Grazie!", con X. Le file restano aperte solo se qualcosa non è arrivato.
- **Primo ingresso**: sotto "Ho capito, continua", pulsante leggero "Voglio solo guardare". In galleria "Aggiungi foto" riporta al nome.
- **Altre foto**: a pezzi di 120 scorrendo, più "Mostra altre". Tornando alla pagina dopo un minuto si rilegge da sola; "Aggiorna" accanto al conteggio (icona con nome per il lettore).

### Una foto o un video

Tutto schermo scuro (`#140b0e`), come "Le tue foto". Sopra: chiudi, "12 di 260", al centro. Foto intera, mai tagliata; la successiva è già caricata.

- **Telefono**: sotto, "Marta", poi "sabato 12 giugno, 21:42", poi due pulsanti uguali. **Computer**: una riga sola, a sinistra nome e ora, a destra i pulsanti (al massimo 1152 px).
- Altrui: "Salva" (solo foto), "Chiedi di toglierla". Proprie: "Salva", "Elimina". Video altrui: solo "Chiedi di toglierla".
- **Video**: fermo immagine e, al centro, pillola "▶ Guarda · 42 MB" su una riga. Poi "Preparo il video… 40%" con barra e "Ferma". Poi i comandi del telefono. Mai da solo.

### Link personale

- **Card** (dopo il programma, prima della lista nozze; stessa forma delle altre sezioni, titolo "Foto e video"): testo e un solo pulsante a tutta larghezza sul telefono, a misura sul computer. "Carica e guarda le foto della giornata." → "Apri foto e video". Con la galleria spenta: "Mandaci le foto della giornata." → "Carica le foto". Prima: "Potrai caricare dall'11 giugno." senza pulsante. Fermi: "Per ora non si può caricare." e, se la galleria è accesa, "Guarda le foto". Quando è aperta, in alto "Vai a foto e video" accanto al link della lista nozze.
- **Una persona**: "Ciao Marta", BR9, "Ho capito, continua". **Più persone**: "Chi sei?", scelte grandi (56 px, un nome per riga, cerchio a sinistra), poi BR9; senza scelta il pulsante è spento e dice "Prima dicci chi sei". Nelle informazioni: "Carichi come Marta" e "Cambia persona".

### Coppia

- **Filtri**: "Da decidere (3)" per primo, solo se ce ne sono; poi Tutte, Foto, Video, Persona.
- **Dettaglio**: riga di stato sopra i pulsanti. Pulsanti su griglia di due colonne uguali: "Rimettila" (o "Mostra") · "Elimina"; sotto "Scarica" · "Apri". Una foto visibile: "Scarica" · "Apri", "Nascondi" · "Elimina".
- **Selezione**: "Nascondi", "Mostra", "Elimina" su una riga; a 320 px senza icone.
- **Opzioni, card "Chi le vede"** (accanto ai Limiti): interruttore "Gli ospiti vedono le foto di tutti", con sotto "Fate prima una prova con i vostri telefoni."; scelta "Fino a quando" (30 giorni, 3 mesi, 6 mesi, 1 anno, ognuna con la data); interruttore "Prima le guardiamo noi"; solo con Drive, "Video salvati su Google Drive" con "Accendetelo se nella prova si vedono su iPhone e Android."; in fondo "Traffico del mese: 3,1 di 8 GB" con barra. Ogni interruttore a destra del suo testo, sulla prima riga.

### Stati e testi

| Dove                 | Quando                                       | Testo                                                                                                                                                                             |
| -------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Galleria             | carica                                       | quadrati grigi, stesso numero di colonne                                                                                                                                          |
| Galleria             | vuota                                        | "Ancora nessuna foto. La prima può essere tua." (chiusa: "Qui non è arrivata nessuna foto.")                                                                                      |
| Le mie               | vuota                                        | "Non hai ancora caricato niente."                                                                                                                                                 |
| Galleria             | rete assente                                 | "Non riesco a caricare le altre foto." "Riprova"                                                                                                                                  |
| Galleria             | raccolta chiusa                              | riquadro "La raccolta è chiusa", "Puoi guardare le foto fino al 12 settembre."                                                                                                    |
| Galleria             | in pausa per traffico                        | riquadro "Per ora le foto non si vedono", "Puoi continuare a mandare le tue."                                                                                                     |
| Propria foto         | attesa del sì                                | pastiglia "In attesa"; "Gli altri la vedranno dopo il sì degli sposi."                                                                                                            |
| Propria foto         | nascosta o segnalata                         | pastiglia "Solo tu"; "Gli altri non la vedono."                                                                                                                                   |
| Foto                 | traffico finito                              | quadrato grigio, "Per ora non si vede. Riprova domani."                                                                                                                           |
| Video                | traffico finito, troppo grande, Drive spento | "Questo video per ora non si può guardare qui."                                                                                                                                   |
| Foto o video         | formato non leggibile                        | "Non si vede su questo dispositivo."                                                                                                                                              |
| Chiedi di toglierla  | conferma                                     | "Chiedere di toglierla?" "La nascondiamo subito e avvisiamo gli sposi. Non serve dire chi sei né perché." "Annulla" · "Sì, chiedi di toglierla"                                   |
| Chiedi di toglierla  | fatto                                        | "Fatto: non la vede più nessuno." Oltre i limiti, o già rimessa: "Gli sposi lo sanno e decideranno loro."                                                                         |
| Coppia               | richiesta                                    | "Qualcuno ha chiesto di toglierla. Gli ospiti non la vedono." Di nuovo, dopo "Rimettila": "L'hanno chiesto di nuovo. Gli ospiti la vedono ancora." con "Va bene così" · "Elimina" |
| Coppia               | attesa                                       | "Aspetta il vostro sì." · nascosta da loro: "Nascosta agli ospiti."                                                                                                               |
| Coppia               | niente da decidere                           | "Avete deciso tutto."                                                                                                                                                             |
| Home                 | richieste                                    | "Hanno chiesto di togliere 2 foto" · "Decidete se rimetterle o eliminarle." "Guarda"                                                                                              |
| Home                 | in attesa                                    | "12 foto aspettano il vostro sì" "Guarda"                                                                                                                                         |
| Eliminati di recente | persona con foto                             | "Le sue 14 foto e video restano, senza il nome."                                                                                                                                  |
| Informazioni (BR9)   | prima riga                                   | "Le vedranno gli altri invitati, con il tuo nome, fino al 12 luglio. Gli sposi possono prolungare, al massimo fino a un anno dal matrimonio."                                     |

Dopo una richiesta o un'eliminazione il visore passa alla foto seguente, il fuoco resta sul visore e l'esito è annunciato. "la foto" / "il video" e i verbi concordano sempre.

### Controlli visivi in più

1. 320, 390, 1024, 1440, chiaro e scuro: bordi sinistri allineati; nessuna icona sopra parola o numero; niente tagliato a 320 anche col testo ingrandito.
2. Nome di 40 caratteri, foto molto alte e molto larghe, foto bianca sotto la pastiglia, una sola foto, 1.600 file: scorre liscia.
3. Visore da tastiera e da lettore di schermo; ritorno al riquadro di partenza.

## Uscita 3: Cloudflare, "Scarica tutto", cartoncino

Completa le sezioni sopra; dove differisce vale questa. Regola di allineamento, colori e componenti come nell'uscita 2.

- **Cloudflare** in "Dove stanno le foto": seconda riga, stessa forma. Offerta: "10 GB gratis in più. Chiede un metodo di pagamento." Guida come Backblaze; prima di tutto il riquadro: "Cloudflare chiede una carta o un altro metodo di pagamento anche per la parte gratuita. L'app si ferma a 9,5 GB, ma è un conto nostro: Cloudflare non ha un tetto di spesa. Se preferite di no, bastano Google Drive e Backblaze."
- **Scarica tutto** è una pagina (`/invitati/foto/scarica`), non un foglio: titolo, "Torna alle foto", una colonna di 720 px. Pulsante "Scarica tutto" nella riga dei filtri, a sinistra di "Seleziona" (telefono: solo icona, con nome). In alto sempre numero e peso: "260 file, 3,4 GB, compresi 4 nascosti". Avanzamento: barra a tutta larghezza; sotto, su una riga, "32 di 260 file" a sinistra e "restano 2,9 GB" a destra.
- **Parti zip**: elenco, una riga per parte: cerchio o spunta, "Parte 3 di 7", peso, a destra stato o "Riprova". Mai due righe per parte sul computer.
- **Cartoncino** (`/invitati/foto/cartoncino`), pulsante nella card QR sotto "Salva come immagine". Computer: a sinistra le scelte (320 px), a destra il foglio A4 intero su fondo tenue. Telefono: prima il foglio, poi le scelte, "Scarica il PDF" a tutta larghezza in fondo. Scelte: "4 piccoli" · "1 grande"; "Come l'invito del matrimonio" · "Come quello del party"; interruttore "Sfondo chiaro" con "Usa meno inchiostro."; Titolo (60), Riga (90), con quanti caratteri restano.
- **Sul cartoncino**, dall'alto, centrati: sigillo, nomi, titolo, codice su riquadro bianco, riga. L'ornamento sta negli angoli e non tocca testo, sigillo o riquadro. Testi lunghi: prima a capo, poi più piccoli, mai tagliati.

| Dove          | Quando                         | Testo                                                                                                                                                                 |
| ------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scarica tutto | inizio, cartella               | "Scegliete una cartella vuota, meglio nuova: ci mettiamo tutti i file, uno per uno." "Scegli la cartella"                                                             |
| Scarica tutto | inizio, zip                    | "Questo browser non può scrivere in una cartella: vi diamo 7 file zip da circa 500 MB. Con Chrome o Edge è più semplice." "Scarica le parti"                          |
| Scarica tutto | va avanti                      | "Tenete aperta questa pagina." "Ferma"                                                                                                                                |
| Scarica tutto | fermato, rete assente          | "Ne mancano 228. Scegliete la stessa cartella: ripartiamo da lì." "Riprendi"                                                                                          |
| Scarica tutto | disco pieno                    | "Sul disco non c'è più posto. Liberatelo, poi premete Riprendi."                                                                                                      |
| Scarica tutto | finito                         | "Fatto: 260 file, 3,4 GB." Con mancanti: "Fatto, tranne 3 file: sono nell'elenco file-mancanti.csv." "Riprova questi 3"                                               |
| Scarica tutto | limite di uno spazio           | "Lo spazio online per oggi non dà altri file. Riprovate domani: ripartiamo da qui."                                                                                   |
| Scarica tutto | telefono e tablet              | "Sono 3,4 GB: serve un computer." "Copia l'indirizzo della pagina" · "Scegli i file uno per uno"                                                                      |
| Scarica tutto | sola lettura                   | "Per scaricare tutto serve il permesso di modifica. I file si possono scaricare uno alla volta."                                                                      |
| Scarica tutto | spazio scollegato, niente file | "Altri 46 sono in uno spazio scollegato: ricollegatelo per averli." · "Non c'è ancora niente da scaricare."                                                           |
| Cartoncino    | testi proposti                 | "Il nostro matrimonio, visto da voi" (party: "La nostra festa, vista da voi") · "Inquadra il codice e mandaci le tue foto e i tuoi video." (solo foto: "le tue foto") |
| Cartoncino    | sotto il foglio                | "Stampate a dimensioni reali. Provatene uno col telefono prima di stamparli tutti. Se cambiate il codice, questi non funzionano più."                                 |
| Cartoncino    | senza QR                       | "Il QR nasce quando accendete la raccolta." "Apri le impostazioni"                                                                                                    |

**Accessibilità.** Avanzamento annunciato ogni 10 file e alla fine; spunte sempre con la parola ("Fatta", "Non riuscita"); il foglio ha un testo alternativo con titolo, riga e "codice QR"; il fuoco va all'esito quando finisce.

## Obiezioni al brief

| Id    | Gravità | Cosa                                                                       | Proposta (già applicata)           |
| ----- | ------- | -------------------------------------------------------------------------- | ---------------------------------- |
| DES-1 | major   | AC3 chiede "Ho capito" solo dal QR: dal link si caricherebbe senza BR9     | una volta anche dal link           |
| DES-2 | minor   | "Chiedi di toglierla" senza conferma: un tocco sbagliato nasconde una foto | una conferma, senza nome né motivo |
| DES-3 | minor   | "Ti restano" per ospite può promettere più del totale rimasto              | il minore dei due                  |

## Aperti

- "Personal mode" e l'invio a Drive dal browser sono da provare prima del Gate B (`feasibility.md` §8): se cambiano, cambiano questi passi.
