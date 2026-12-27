# ADR-0019 — Pagina del matrimonio: mappa disegnata e salvata, foto nel database

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-27 | architect (proposta); sviluppatore (piano; ricerca dell'indirizzo attivata dopo aver letto le condizioni, `log.md`, 2026-12-27) | FEAT-2026-039 (`.adf/features/FEAT-2026-039/plan-pagina.md`) | — (cambia la scadenza di ADR-0003 §6) |

## Context
- La pagina del link personale mostra il luogo con una mappa, una foto in alto e una nella storia.
- L'ospite non deve essere tracciato: la pagina non carica niente da terzi e il suo link non deve uscire.
- Solo servizi gratuiti, e le loro regole d'uso vanno rispettate.

## Decision
1. **Dati della mappa dai tasselli vettoriali della OpenStreetMap Foundation**, non da Overpass. Li legge il server quando la coppia salva il punto.
2. **Si salva un disegno compatto**, non immagini né indirizzi di tasselli. La pagina dell'ospite lo disegna da sé: nessuna richiesta a servizi di mappe dal suo telefono.
3. **Ricerca dell'indirizzo con Nominatim, solo al tocco di Cerca**: una richiesta al secondo per tutta l'app (limite nel database), risultati conservati, citazione di OpenStreetMap, nessun dato personale. In alternativa la coppia incolla un link di Google Maps o le coordinate, letti dall'app senza chiamare Google.
4. **Si spegne senza cambiare codice**: `MAP_GEOCODER_URL=off` (ricerca) e `MAP_TILES_URL=off` (disegno). Attivi di base in produzione, spenti nei test.
5. **Le foto stanno nel database** (`wedding_page_images`, `bytea`), in due misure rimpicciolite nel browser e senza metadati. Il server le serve sotto il link dell'ospite.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Overpass | dati già filtrati | il server principale sconsiglia l'uso dai siti e chiede un contatto pubblico; quello alternativo ha risposto 504 alla prova |
| Mappa incorporata di un fornitore | nessun disegno nostro | il telefono dell'ospite contatta terzi; chiavi e condizioni del fornitore |
| Foto nello spazio collegato per le foto degli ospiti | database più leggero | la pagina dipenderebbe da un servizio che la coppia può non avere collegato |

## Consequences
- **Positive.** La pagina dell'ospite non parla con terzi; un servizio di mappe fermo non la rompe.
- **Negative.** Il disegno non si aggiorna da solo se le strade cambiano; le foto occupano spazio nel database (al massimo due per matrimonio, 600 e 250 KB ciascuna).
- **Più difficile.** I servizi OSMF possono essere tolti senza preavviso: restano le coordinate incollate, e indirizzo e pulsanti di navigazione senza mappa.

## Compliance
`src/features/page/map/services.test.ts` (chiamate in uscita, limiti, spegnimento), `supabase/tests/` (`map_take`, lettura solo per `service_role`), `tests/acceptance/` (pagina dell'ospite e percorsi delle foto).
