# FEAT-2026-018 — Design (F2, finale)

Solo sottrazioni, nessun componente nuovo, nessun testo nuovo oltre a quelli sotto. Il resto segue il brief (AC1-AC6, D2, D3, D5).

## Cosa sparisce e cosa resta
| Schermata | Sparisce | Resta (stesso ordine) |
|---|---|---|
| Opzioni (`src/app/(app)/altro/page.tsx`) | voce "Esportazione" e icona `Download` | Guida, Il tuo accesso, Profili, Impostazioni nozze, Invito al partner, Aspetto, Promemoria email, Info, Esci (9 voci) |
| `/altro/esporta` | pagina, loading, error | niente: indirizzo sconosciuto (404), nessun redirect (D2, Gate B) |
| Home | l'intero `<p>` finale (ultimo export, promemoria, link "Esporta i dati"); lettura di `last_export_at` | tutto il resto, invariato |
| Invitati, menu Altro | "Importa", "Esporta CSV" | Seleziona / Fine selezione, Eliminati di recente (N), Crea link per tutti (N), Invia i link, Scadenza delle risposte |
| Invitati, Persone vuota | pulsante "Importa" | titolo "Ancora nessun invitato", pulsante "Aggiungi invitato" |
| Eliminati di recente | frase "Spariscono anche dalle esportazioni." | gruppi e tavoli invariati |

## Copia (unici cambi)
- Stato vuoto Persone: descrizione "Aggiungili uno alla volta." (prima "Aggiungili uno a uno o incolla la tua lista."). Stesso titolo.
- Eliminati di recente > Persone: nessuna frase finale, nessuna sostituta (D5). Conferma "Elimina per sempre": descrizione esatta "Non si può annullare." (nessuno spazio finale).

## Stati
| Stato | Comportamento |
|---|---|
| `/altro/esporta` da loggato | come ogni indirizzo sconosciuto di oggi: 404 con la pagina predefinita di Next (in inglese, senza barra; non c'è un `not-found.tsx` di radice). Accettato al Gate B: la funzione non è mai stata usata |
| `/altro/esporta` da non loggato | il normale invio al login (`/accesso`, `guards.ts:120-123`), come ogni pagina privata; nessun trattamento speciale |
| Home, qualunque `last_export_at` (nessuno, vecchio, recente) | identica, senza riga |
| Menu Altro con scrittura / con risposte / sola lettura | voci come in tabella; in sola lettura restano 2 voci (Seleziona, Eliminati), menu valido, senza separatori orfani |
| Persone vuota (zero invitati, o solo i due sposi) | titolo, "Aggiungili uno alla volta.", un solo pulsante "Aggiungi invitato" |
| Eliminati di recente, Persone / gruppi / tavoli | Persone senza nota; gruppi e tavoli come prima |
| Caricamento / errore / permessi | invariati (nessuna schermata nuova) |

## Componenti
Tutti esistenti: lista Opzioni, menu Altro (`menuActions`, `emptyExtra` restano, vuoto), stato vuoto e `RecentlyDeleted` (`after` opzionale) in `src/features/guests/`. Nessun nuovo.

## Accessibilità e responsive
- Opzioni: Tab segue l'ordine della tabella; sono link in lista, nessun separatore da togliere.
- Menu Altro: apertura da tastiera, frecce e Esc come prima; nessun separatore.
- Stato vuoto: un solo pulsante centrato, area di tocco >= 44 px, nome accessibile "Aggiungi invitato".
- Conferma "Elimina per sempre": descrizione letta dal dialogo senza frase vuota.
- 320 px: Opzioni e stato vuoto più corti, nessun overflow. Home: senza il paragrafo, nessuno spazio vuoto in fondo a 320, 768 e 1280 px.

## Wireframe stato vuoto Persone
```
   Ancora nessun invitato
   Aggiungili uno alla volta.
      [ Aggiungi invitato ]
```

## Controlli visivi (F3), in chiaro e in scuro dove indicato
1. Opzioni a 320 e 1280 px (chiaro e scuro): 9 voci nell'ordine di AC1, Tab nello stesso ordine, nessun buco.
2. `/altro/esporta`: nessun controllo visivo (404 predefinita di Next, D2); lo verifica solo l'e2e.
3. Home a 320, 768 e 1280 px (chiaro e scuro), con `last_export_at` nessuno, vecchio e recente: identica, senza riga, senza spazio vuoto finale.
4. Invitati, menu Altro aperto (scrittura, risposte, sola lettura): voci e ordine di AC4, tastiera ok.
5. Invitati, Persone vuota (zero invitati e solo sposi): testo "Aggiungili uno alla volta." e un solo pulsante, a 320 e 1280 px (chiaro e scuro).
6. Eliminati di recente: elemento Persone senza nota; conferma "Elimina per sempre" con "Non si può annullare." senza spazio finale; gruppi e tavoli invariati.
7. Ricerca nell'interfaccia e nella Guida di "esporta", "importa", "CSV", "JSON", "copia di sicurezza": nessun risultato (e nessun falso positivo su "importo"/"importi").
