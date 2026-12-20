# FEAT-2026-017 — Design (F2): interruttore "Conta anche chi viene solo al party"

Brief: `brief.md` (AC1-AC12, D0-D6). Piano: `plan.md`. Obiezioni: `reviews/plan-designer.md` (DES-20..). Solo costi "A persona" della location; i Costi stimati del Budget non cambiano.

## Flusso
1. Il partner apre una location, foglio "Altri costi", sceglie il tipo "A persona" (o ce l'ha già).
2. Sotto Importo e Importo bambini vede l'interruttore **spento**; lo accende con tastiera o tocco.
3. "Mostra il calcolo" mostra a tutti (anche a chi legge) la riga con la parte party; il totale si aggiorna dal vivo.
4. Salva (toast come oggi). Scelte, Confronta 2, "Porta nel Budget" e "La stima della location è cambiata" seguono da soli.
5. Cambia tipo: l'interruttore torna spento, come l'importo bambini.

## Posizione e componenti
Riuso `Switch` (`src/components/ui/switch.tsx`) e il modello di "Contalo nel totale" in `CostsSection.tsx` (~488). Nessun componente nuovo, nessun colore nuovo.
Ordine nel costo "A persona": griglia Importo / Importo bambini; aiuto del tipo; **riga dell'interruttore (a sé, sopra "Contalo nel totale"/Elimina)**; riga "Contalo nel totale" + Elimina. Ordine DOM = visivo.
```
Costo 1: Confettata
 [Tipo: A persona v]
 Importo [ € 5 ]      Importo bambini [ € 3 ]
 Conta adulti e bambini, non i neonati. Conta chi viene a tutto;
 con l'interruttore anche chi viene solo al party.
 (o)  Conta anche chi viene solo al party
      Stesso importo, anche per i bambini. Neonati mai.
 (o)  Contalo nel totale                          [Elimina]
```
L'interruttore ha `min-h-11`, etichetta visibile cliccabile, aiuto in `aria-describedby`, nome accessibile per riga: `aria-label="Conta anche chi viene solo al party: {nome o "costo N"}"` (contiene il testo visibile).

## Testi
| Elemento | Testo |
|---|---|
| Etichetta | "Conta anche chi viene solo al party" |
| Aiuto sotto l'interruttore (sempre) | "Stesso importo, anche per i bambini. Neonati mai." |
| Aiuto del tipo "A persona" (solo con l'interruttore visibile) | "Conta adulti e bambini, non i neonati. Conta chi viene a tutto; con l'interruttore anche chi viene solo al party." Con l'interruttore nascosto (schema vecchio): testo di oggi |
| Aiuto gruppo "Prezzo party a persona" (con interruttore visibile, sempre) | "0 se il party non costa; vuoto se non lo so. I costi a persona che contano anche chi viene solo al party si sommano al prezzo party." |
| Suggerimento prezzo party vuoto, almeno un costo acceso **nel foglio (dal vivo)** | "Manca il prezzo party. Se è già tutto nei costi, scrivi 0." (altrimenti "Manca il prezzo party: senza, il totale è incompleto.") |
| Messaggio neutro di `cost_items_outdated` (arriva con R-17, T4, nessuna PR a parte) | "Questa location ha costi che questa pagina non conosce, quindi non è stata salvata. I costi sono al sicuro: ricarica la pagina e riprova." |

## Riga di calcolo e confronto
Parti party come le righe party esistenti ("Party · 30 adulti × € 40"); singolare con `plural()` ("1 adulto party × € 5").
- Spento, o 0 persone solo al party: riga di oggi.
- Acceso: "Confettata · 92 persone a tutto + 30 solo al party: 80 adulti × € 5 + 12 bambini × € 3 + 25 adulti party × € 5 + 5 bambini party × € 3 = € 576" (400 + 36 + 125 + 15).
- Le intestazioni contano **persone, neonati compresi**, come "a tutto" (P3); i neonati non hanno mai una parte di prezzo. Con 3 neonati a tutto e 2 al party: "95 persone a tutto + 32 solo al party: 80 adulti × € 5 + 12 bambini × € 3 + 25 adulti party × € 5 + 5 bambini party × € 3 = € 576" (stesso totale). Con soli neonati al party la riga resta quella di oggi (nessuna parte da pagare).
- Importo bambini vuoto: "… + 25 adulti party × € 5 + 5 bambini party × € 5 = …". Parti a 0 non mostrate.
- 0 a tutto: "Confettata · 0 persone a tutto + 30 solo al party: 25 adulti party × € 5 + 5 bambini party × € 3 = € 140" (125 + 15).
- Extra: "Fuochi · solo se lo vuoi · 92 persone a tutto + 30 solo al party: …".
- Confronta 2 e conflitto: "Confettata € 5 a persona (bambini € 3, anche solo al party)"; senza bambini "(anche solo al party)"; "(solo se lo vuoi)" in coda. **Nessuna riga "sì/no" a parte**: il dialogo ha un solo campo "costi" con riassunto, la parentesi è la lettura (DES-20 del piano).
- Testo a capo con `break-words`; il totale è l'ultimo elemento letto.

## Stati
| Stato | Comportamento |
|---|---|
| Nessuno solo al party / numero non disponibile | interruttore presente e usabile, aiuto invariato; riga, totali, stati come oggi; nessun avviso nuovo |
| Acceso, persone party > 0, prezzo party vuoto | "Incompleta: manca il prezzo party" come oggi + suggerimento con "scrivi 0" |
| Cambio tipo | interruttore spento e nascosto; nessun messaggio (come importo bambini; detto in Guida) |
| Schema vecchio | interruttore, frase del gruppo e aiuto nuovo nascosti; nessun messaggio |
| Sola lettura (senza `decisions/write`) | foglio come oggi, valori leggibili: l'interruttore non si modifica |
| Conflitto | dialogo esistente, la scelta si legge nella parentesi |
| Dopo ritorno alla versione precedente | costi accesi nascosti nella vecchia, salvataggio fermo; la vecchia versione mostra il suo testo (non neutro, accettato con D6); mai in silenzio |
| Salvataggio | toast come oggi, `role=status` |

## Accessibilità e responsive
Tab: Importo, Importo bambini, interruttore (Spazio), "Contalo nel totale", Elimina. Focus visibile del componente. Stato in testo (acceso/spento letto dallo screen reader come `switch`), mai solo colore; contrasto `text-muted-foreground` come gli altri aiuti. A 320 px una colonna, etichetta e aiuto a capo, riga di calcolo a capo, nessuno scorrimento orizzontale; bersaglio 44 px.

## Controlli visivi di accettazione (F3)
1. Interruttore spento di default su costo nuovo e su costi esistenti; accendi/spegni da tastiera; nome distinto per costo.
2. Righe: acceso con persone party (€ 576), con importo bambini vuoto, 0 a tutto (€ 140), extra, spento e 0 party = oggi.
3. Cambio tipo: interruttore torna spento.
4. Aiuti: del tipo, sotto l'interruttore, del gruppo party; suggerimento "scrivi 0" appare e sparisce dal vivo.
5. Scelte, Costi a confronto, Confronta 2 (una parentesi), dialogo di conflitto, "Porta nel Budget", "La stima della location è cambiata".
6. Schema vecchio: nessun interruttore né frase nuova. Sola lettura: non modificabile.
7. 320 px senza scorrimento orizzontale; axe pulito; 12 temi una volta (F4).
