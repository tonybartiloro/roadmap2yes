# FEAT-2026-018 — Design (bozza F1)

Solo sottrazioni, nessun componente nuovo. Il resto segue il brief; qui solo cosa sparisce, cosa resta e i testi.

## Cosa sparisce e cosa resta
| Schermata | Sparisce | Resta (stesso ordine) |
|---|---|---|
| Opzioni (`altro/page.tsx`) | voce "Esportazione" e icona `Download` | Guida, Il tuo accesso, Profili, Impostazioni nozze, Invito al partner, Aspetto, Promemoria email, Info, Esci |
| `/altro/esporta` | pagina, loading, error | 404 (vedi sotto) |
| Home | l'intero `<p>` finale (etichetta ultimo export, promemoria, link "Esporta i dati"); lettura di `last_export_at` | tutto il resto, invariato |
| Invitati, menu Altro | "Importa", "Esporta CSV" | Seleziona / Fine selezione, Eliminati di recente (N), Crea link per tutti (N), Invia i link, Scadenza delle risposte |
| Invitati, Persone vuota | pulsante "Importa" | titolo "Ancora nessun invitato", pulsante "Aggiungi invitato" |
| Eliminati di recente | frase sulle esportazioni | gruppi e tavoli invariati |

## Copia
- Stato vuoto Persone: descrizione "Aggiungili uno alla volta." (era "Aggiungili uno a uno o incolla la tua lista.").
- Eliminati di recente > Persone: nessuna frase finale; `after` diventa opzionale, la descrizione della conferma è "Non si può annullare." (senza spazio finale).
- Nessun testo nuovo altrove.

## Stati
| Stato | Comportamento |
|---|---|
| `/altro/esporta` | redirect permanente a `/altro` (Opzioni) in `next.config.ts` (D2, proposta); nessuna pagina "non trovata" nuova |
| Menu Altro, sola lettura | 2 voci (Seleziona, Eliminati): resta un menu valido |
| Stato vuoto | un solo pulsante, centrato (`justify-center` già presente), area di tocco >= 44 px |

## Accessibilità e responsive
- Ordine del focus in Opzioni: vedi tabella; nessun separatore da togliere, sono link in una lista.
- Menu Altro: nessun separatore; `emptyExtra` rimane vuoto.
- 320 px: Opzioni e stato vuoto più corti, nessun overflow nuovo. Home: senza il paragrafo, niente spazio vuoto in fondo.

## Controlli visivi (F3)
1. Opzioni a 320 e 1280 px: 7 voci + Guida + Esci, Tab nell'ordine sopra.
2. Home con tutti e tre gli stati salvati di `last_export_at` (nessuno, vecchio, recente): identica, senza riga.
3. Invitati: menu aperto, vuoto, solo-lettura; stato vuoto con il solo "Aggiungi invitato".
4. Eliminati di recente: elemento e conferma "Elimina per sempre" senza testi sull'esportazione.
5. `/altro/esporta` mostra "non trovata" con modo di tornare.
6. Ricerca nell'interfaccia e nella Guida di "esporta", "importa", "CSV", "JSON", "copia di sicurezza": nessun risultato.
