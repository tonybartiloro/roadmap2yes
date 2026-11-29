# FEAT-2026-006 — F2: obiezioni del product owner

Riassunto: 0 blocking, 2 should, 3 note. Il piano copre AC1-AC16, BR1-BR8 e D1-D16; nulla di fuori scope a livello di prodotto (T13 è manutenzione del rilascio, PO-5). Le obiezioni riguardano due casi limite del collegamento al Budget e tre casi da rendere espliciti nei test.

**PO-1 (should) — "Porta nel Budget" e l'avviso non devono valere con un totale senza senso.**
Evidenza: `budget-link.ts` → `canBring(estimate)` controlla solo `total ≤ 1e11`, ed `estimateChanged` controlla solo `planned` e `≤ 1e11` (plan.md, Dominio puro). Con lo stato `empty` il totale è 0, quindi si porterebbe "€ 0" per una location con "Costi da inserire": brief AC10 dice "con un totale" e AC7 "mai € 0". Con lo stato `unavailable` (conteggi `null`) la parte a persona manca: il Budget riceverebbe un previsto falso, oppure l'avviso "La stima è cambiata" comparirebbe a chi non vede gli invitati. Lo stesso vale con `writesReady = false` (schema vecchio).
Proposta: `canBring` falso con gli stati `empty` e `unavailable` e con `writesReady = false`, mostrando il motivo (il testo lo decide il design); `estimateChanged` falso con `empty` e `unavailable`. `incomplete` e `no_people` restano permessi, con la conferma che lo dice (AC10). Test unit con questi casi in `budget-link`.

**PO-2 (should) — La categoria predefinita (BR8) non deve far rinascere "Location" né cambiare il Budget oltre la voce confermata.**
Evidenza: in `bringToBudget` il piano fa "`seedDefaultCategories` se manca". BR8: categoria con chiave `location` *se non eliminata*, altrimenti la prima della lista; BR6: il Budget non cambia senza conferma. Se la coppia ha eliminato "Location", il seed non deve ricrearla. E se non ha mai aperto il Budget, il seed crea 11 categorie come effetto collaterale della conferma.
Proposta: la conferma di AC10 sceglie tra le categorie vive già caricate (BR8). Il seed si fa solo se non esiste nessuna categoria, cioè con il comportamento pigro che il Budget ha già alla prima apertura, e mai per una categoria predefinita eliminata. pgTAP o integrazione: con "Location" eliminata la voce va nella prima categoria viva e nessuna categoria viene ricreata.

**PO-3 (note) — AC3: "Cambia" dentro il foglio aperto.**
Il brief chiede che "Per quante persone?" si apra dal foglio senza perdere i valori inseriti. T9 monta `EstimateSummary`, ma il test plan non lo verifica. Proposta: un caso nei test dei componenti di T9 (valori del foglio conservati, totale ricalcolato dopo il cambio) e un passo nell'e2e di T11.

**PO-4 (note) — AC10 e AC11: due conferme da provare.**
Il test plan cita la conferma con categoria e promemoria, ma non due dettagli del brief:
- la conferma di AC10 mostra "per N persone" e "Incompleta" quando lo è;
- "Aggiorna il previsto" scrive solo dopo una conferma che mostra i due importi (AC11, BR6).

Proposta: aggiungerli ai casi dei componenti (T10) e all'e2e (T11).

**PO-5 (note) — T13 è fuori dal brief, ma va bene.**
La correzione dei passaggi "con approvazione" in `ambienti-e-rilascio.md` e del commento in `migrate.yml` non è un requisito della feature. È documentazione del rilascio, senza effetti sul prodotto: la accetto nel perimetro, purché resti solo testo.

## Risposte dell'architetto (2026-11-29)
- **PO-1 accettata.** `canBring` vale con `complete`, `incomplete`, `no_people`, `writesReady` e `total ≤ 1e11`, e restituisce il motivo. `estimateChanged` vale solo con `complete` e `incomplete`.
- **PO-2 accettata.** Si sceglie tra le categorie vive; il seed parte solo se non esiste nessuna categoria e non ricrea mai una predefinita eliminata. Test in pgTAP e integrazione.
- **PO-3 accettata** (componente di T9, e2e di T11).
- **PO-4 accettata** (componenti di T10, e2e di T11).
- **PO-5:** resta solo testo (P10).
