# FEAT-2026-036 — Compiti che si completano da soli: design

Solo componenti esistenti (`TaskRow`, `TaskDetail`, `Alert`, `NoticeRow`, `Button`): nessuno stile, colore o icona nuova. Il compito chiuso dall'app è un compito fatto: stessa casella, stesso titolo barrato, stesso gruppo **Fatti**. Cambia solo la frase.

## Dove compare
| Punto | Telefono | Computer |
|---|---|---|
| Riga in **Fatti** | seconda riga: "Fatto: <motivo>", al posto di scadenza e categoria | uguale |
| Dettaglio | foglio dal basso | colonna a destra |
| Avviso in Percorso | sotto la testata, con gli altri avvisi | uguale, a tutta larghezza sopra le colonne |
| Avviso in Home | riga a tutta larghezza, subito prima delle novità | uguale |

## Riga in Fatti
- Seconda riga: una sola frase, nello stesso `text-muted-foreground text-sm` e sulla stessa verticale del titolo. Va a capo come testo; niente icona e niente categoria accanto, così non resta una parola sola sotto.
- I compiti chiusi dall'app sono in cima a **Fatti**, poi gli altri nell'ordine di oggi.
- La casella è spuntata; toccarla riapre. Etichetta letta: "Riapri: Scegliere il catering", come oggi.

## Dettaglio
Dall'alto: la riga della scadenza e il titolo, come oggi. Poi:
1. **Riquadro del motivo**, primo del corpo, con la forma del consiglio (`bg-muted rounded-md p-3 text-base`): "Fatto: avete scelto la data e la location." Sotto, nello stesso riquadro, `text-sm text-muted-foreground`: "Lo ha segnato l'app. Se lo riaprite, non si chiuderà più da solo."
2. Il collegamento alla pagina, `Button` outline allineato a sinistra. Se il compito ha già **Vai a Invitati**, resta quello: mai due pulsanti uguali.
3. Chi, Categoria, Promemoria, consiglio, note: come oggi. Manca "Fatto il".
4. **Riapri**, **Modifica**, **Elimina**: come oggi.

In anteprima di uno scenario il motivo si legge e i pulsanti che scrivono non ci sono, come oggi.

## Testi
| Compito | Motivo, dopo "Fatto: " | Collegamento |
|---|---|---|
| Scegliere il rito | avete scelto il rito | Vai a Impostazioni nozze → `/altro/impostazioni` |
| Scegliere data e location | avete scelto la data e la location | Vai a Data e location → `/scelte` |
| Fissare il budget iniziale | avete scritto il budget | Vai a Soldi → `/budget` |
| Confermare la location e versare la caparra | la location è concordata e la caparra è pagata | Vai a Soldi → `/budget` |
| Fare la lista preliminare degli invitati | tutte le persone in lista hanno l'invito | Vai a Invitati (già presente) |
| Spedire le partecipazioni | avete mandato l'invito a tutte le persone in lista | Vai a Invitati → `/invitati` |
| Raccogliere le conferme degli invitati | hanno risposto tutte le persone in lista | Vai a Invitati (già presente) |
| Organizzare i tavoli | chi viene ha già un tavolo | Vai a Invitati → `/invitati` |
| Aprire la lista nozze | gli invitati vedono la vostra lista nozze | Vai a Regali → `/regali` |
| Scegliere il catering | avete un accordo per il catering | Vai a Fornitori → `/budget/fornitori` |
| Scegliere musica e intrattenimento | avete un accordo per la musica | Vai a Fornitori |
| Scegliere fiori e allestimento | avete un accordo per i fiori e l'allestimento | Vai a Fornitori |
| Scegliere le fedi | avete un accordo per le fedi | Vai a Fornitori |

Nell'elenco la frase non ha il punto finale; nel dettaglio sì. I nomi di fornitori, invitati e location non compaiono mai: chi ha solo il Percorso non deve leggerli.

Consiglio della tappa "Scegliere data e location": l'ultima frase, "Spunta questa tappa solo allora.", diventa "Quando le avete scelte tutte e due, la tappa si chiude da sola."

## Avviso
Compare finché su quel dispositivo non si tocca uno dei due pulsanti; torna solo per compiti nuovi.

- **Percorso** (`Alert` come "Data riaperta", icona `Info`): "**3 compiti risultano già fatti.** Lo dicono le altre pagine dell'app. Se non è così, riapriteli: non si chiuderanno più da soli." Pulsanti **Vedi quali** (outline; apre **Fatti** e ci porta) e **Ho capito** (ghost). Sul telefono i due pulsanti sono uno sotto l'altro a tutta larghezza, dal `sm` in fila: come nell'avviso della data riaperta.
- **Home** (`NoticeRow`, icona `ListChecks`): titolo "3 compiti si sono chiusi da soli", dettaglio "Nel Percorso trovate quali e perché", porta a `/percorso`. Sparisce quando l'avviso è stato letto in Percorso. Non c'è il giorno del matrimonio e dopo.
- Uno solo: "1 compito risulta già fatto. … riapritelo: non si chiuderà più da solo." e "1 compito si è chiuso da solo", "Nel Percorso trovate quale e perché".

## Stati
| Stato | Cosa si vede |
|---|---|
| Chiuso dall'app | come sopra |
| Riaperto | torna nel suo gruppo, con la scadenza; per chi usa un lettore di schermo "«…» riaperto." come oggi; nessun avviso a comparsa |
| Il fatto non è più vero | da fare, come se non fosse mai stato chiuso; nessun messaggio |
| Segnato a mano | come oggi, con "Fatto il" |
| Riapertura non riuscita, conflitto | messaggio e dialogo di oggi |
| Solo lettura | motivo e collegamento; la riapertura è rifiutata con il messaggio di oggi |
| Lettura non riuscita | errore di oggi della pagina o del riquadro, con **Riprova** |

## Controlli di allineamento
Righe di **Fatti** con motivo lungo e corto a 320, 360, 1024, 1280 e 1680 px: casella, titolo e frase sulle stesse verticali delle righe normali, iniziali di chi se ne occupa a destra, sempre centrate. Avviso e `NoticeRow` larghi come le schede vicine.
