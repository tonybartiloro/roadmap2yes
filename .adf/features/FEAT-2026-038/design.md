# FEAT-2026-038 — Suggerimenti per i tavoli: design

Solo componenti che esistono già. Testi con il "voi", come nelle ultime uscite. Nomi d'esempio inventati.

## Ingresso
- Pulsante **Proponi i posti** (`Button` outline, icona `Sparkles` a sinistra della parola, sulla stessa riga) subito dopo **Crea tavolo**: in Elenco e nella barra della Sala, prima di Stampa. Stessa altezza e stessa linea di base; sul telefono la riga va a capo, mai a scorrimento.
- Sola lettura o Sala non pronta: il pulsante non c'è.

## Anteprima
| | Telefono | Computer (da 1024 px) |
|---|---|---|
| Contenitore | `SheetContent` dal basso, `max-h-[92dvh]` | stesso, centrato, largo 960 px |
| Corpo | una colonna: tavoli, poi "Restano fuori" | tavoli a sinistra in due colonne; a destra 280 px "Restano fuori" e "Tavoli non usati". Senza nulla a destra i tavoli prendono tutta la larghezza |
| Piede | fisso, bordo sopra | fisso; conto a sinistra, pulsanti a destra |

- **Titolo** "Proposta per i tavoli". **Sotto** "Chi ha già un tavolo resta dov'è. Finché non confermate non cambia niente."
- **Card del tavolo** (stile di `TableCard`: `bg-card shadow-card rounded-lg p-4`):
  - testata su una riga: casella, nome del tavolo in grassetto, a destra "7 / 8 posti" (`tabular-nums`), che segue le caselle; sotto la barra di `TableCard`;
  - per ogni gruppo un'etichetta piccola e attenuata ("Famiglia Prova", "Senza gruppo"), poi una riga da 44 px a persona: casella, nome, a destra attenuato "bambino", "neonato", "in attesa" (con entrambi "bambino · in attesa");
  - in fondo, senza caselle: "Già qui: Marta Neri, Luca Verdi" (oltre 6 nomi: "e altri 3").
- Le caselle di testata e persone stanno sulla stessa verticale, e così i testi a destra. Nomi lunghi a capo, mai tagliati.
- Casella del tavolo: accesa se almeno una persona è accesa; spenta le toglie tutte, riaccesa le rimette. Una persona tolta resta al suo posto, attenuata e non barrata.
- **Note** nella card, icona `Info` e testo sulla stessa riga: "Amici del mare è diviso fra Tavolo 2 e Tavolo 5: sono 12, il tavolo più grande ne tiene 8." · "Marta, dello stesso gruppo, è già al Tavolo 1."

**Restano fuori** — "Restano fuori 5 persone", poi una voce per gruppo o persona:
| Motivo | Testo |
|---|---|
| Nessun tavolo abbastanza libero | "Famiglia Prova, 4 persone: nessun tavolo ha 4 posti liberi insieme." |
| Gruppo grande, posti insufficienti | "Amici del mare, 12 persone: anche dividendoli, i posti non bastano." |
| Senza gruppo, tutto pieno | "Anna Bianchi: non ci sono altri posti liberi." |
| Bambino senza adulti | "Luca Verdi, bambino: a tavola non c'è un adulto del suo gruppo. Scegliete voi il posto." |
| Testimone, interruttore acceso | "Marta Neri, testimone: il suo posto è al Tavolo degli sposi." |

Se mancano posti: "Servono altri 5 posti: aggiungete un tavolo o alzate una capienza." e il pulsante outline **Crea tavolo** (chiude l'anteprima e apre il modulo di oggi).

**Tavoli non usati** — una riga per motivo: "Già pieni: Tavolo 1, Tavolo 3." · "Senza capienza: Tavolo 4. Scrivetela per usarlo." · "Il Tavolo degli sposi lo decidete voi."

**Piede** — conto (`aria-live="polite"`) "10 persone su 12, in 3 tavoli"; **Fai sedere 10 persone** (primario) e **Chiudi** (outline). Con zero accese il primario è disattivato e il conto dice "Nessuno scelto". Durante il salvataggio "Un attimo…", caselle ferme.

## Stati
| Stato | Cosa si vede |
|---|---|
| Nessuno da far sedere | "Sono già tutti a tavola." |
| Nessun tavolo utilizzabile | "Non c'è un tavolo con posti liberi." + "Restano fuori" e "Tavoli non usati" + **Crea tavolo** |
| Tutti fuori per altri motivi | "Non ho una proposta da farvi." + "Restano fuori" |
| Risposte non lette | "Non riesco a leggere le risposte degli invitati, quindi non so chi ha detto no. Ricaricate la pagina." |
| Accettata | foglio chiuso, toast "10 persone a tavola." con **Annulla** (`UNDO_TOAST_MS`) |
| Annullata | "Annullato: 10 persone di nuovo senza tavolo." oppure "Annullato per 9 persone. Una nel frattempo è cambiata e resta com'è." (più di una: "2 nel frattempo sono cambiate e restano come sono.") |
| Cambiato nel frattempo | il foglio resta; in cima avviso (`role="status"`, `bg-gold-soft`) "Nel frattempo qualcosa è cambiato: non ho salvato niente e ho rifatto la proposta. Controllatela." Chi era spento resta spento; focus sull'avviso |
| Errore di rete | foglio aperto, scelte intatte, messaggio di oggi nel piede |
| Database non ancora aggiornato | "Questa funzione non è ancora pronta. Riprova tra qualche minuto." |

## Accessibilità
Focus all'apertura sul titolo, alla chiusura sul pulsante. Nomi completi: casella del tavolo "Tavolo 2, 4 persone proposte", casella della persona "Anna Bianchi al Tavolo 2". Ogni card è un `section` con il nome del tavolo (`h3`). Nessuna informazione solo a colore.

## Controlli visivi di accettazione
1. 390 e 1440 px: caselle, nomi e testi a destra allineati fra testata e righe e fra card della stessa fila.
2. 320 px: niente di lato, piede sempre visibile, pulsanti per intero.
3. Nessuna icona sopra parola e numero.
4. 1 tavolo e 20 tavoli, 1 persona e 150: la prima card non resta stirata, il corpo scorre e il piede no.
5. Chiaro e scuro, axe pulito.
