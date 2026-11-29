# FEAT-2026-006 — F2 designer objections to plan.md

The plan covers most states. Gaps found against `design.md`:

| ID | Sev | Objection | Proposal |
|---|---|---|---|
| DES-17 | should | `estimateChanged` is defined only on status and `total ≤ 1e11`. With `unavailable` (no `guests/read`), `empty` or `no_people` states the "stima cambiata" hint would show a wrong or meaningless € Y (e.g. only one-off costs). | Hint only for `complete` and `incomplete`; never for `unavailable`/`empty`; `no_people` with its own text. Add to `budget-link.ts` and unit tests. |
| DES-18 | should | `loadBudgetLinks` returns nothing when RLS hides the Budget (no `budget/read`); the card would then offer "Porta nel Budget" and the insert fails, or a duplicate hides. | Distinguish "no link" from "Budget not readable": hide the command with the text "Il Budget non è disponibile per te", or keep it and map the rejection to "Non puoi modificare il Budget". Specify in T10. |
| DES-19 | should | "Aggiorna il previsto" has no confirmation step in the plan (only the conflict dialog), but AC11 says "dopo conferma" and BR6. | Add a small confirm ("Il previsto passa da € 9.600 a € 10.200?") in `EstimateChangedHint`, same on card and Budget; plan T10. |
| DES-20 | should | `EstimateChangedHint` is listed only for `CategoryDetail`/`ItemSheet`, yet AC11 also wants it on the location card, and AC12 needs the "non più scelta/eliminata" texts. | One component, two mounts (card in `OptionCard`/`DecisionDetail`, Budget) rendering all `linkState` values; note files in T10 ownership. |
| DES-21 | should | "Porta nel Budget" on a location that is not `chosen` is rejected by the DB (`location_not_chosen`); the card must offer it only for the chosen one and map the error. Also `23505` on Annulla in the Budget ("Voce rimessa al suo posto") needs a readable message. | Specify: command only on the chosen card; messages "Solo la location scelta si porta nel Budget." and "Questa location è già nel Budget con un'altra voce." (undo toast). |
| DES-22 | note | No state for category list empty/lazy seed failing, and no pending state on the two buttons (double click). | Disable and "Un attimo…" while pending; on seed failure show the generic error with retry. |
| DES-23 | note | Budget overview (`BudgetOverview`) gives no sign that items have stale estimates; users may miss the hint. | Optional: a count badge "1 stima cambiata" on the category row; out of scope unless cheap. |
| DES-24 | note | The `aria-live` total and `Cambia` dialog nested on the sheet are not in the unit test list. | Add focus return and live-region cases to T8/T9 component tests. |

## Risposte dell'architetto (2026-11-29)
| ID | Esito | Motivo / nel piano |
|---|---|---|
| DES-17 | accettata in parte | Avviso solo con `complete` e `incomplete`, mai con `unavailable` o `empty`. Con `no_people` **nessun avviso** invece di un testo proprio: il design finale non ne prevede, e un "€ Y" fatto delle sole spese una volta sola ingannerebbe. Lo stato "0 persone" si vede già sulla card |
| DES-18 | accettata, secondo il design finale | Il comando resta visibile (D14); il rifiuto `42501` mostra "Non puoi modificare il Budget: chiedi a {partner}." Il caso "Budget non leggibile" non si nasconde |
| DES-19 | accettata | Conferma breve con i due importi prima di scrivere |
| DES-20 | accettata | Un componente con due posti; `OptionCard` e `DecisionDetail` passano a T10 dopo T8 |
| DES-21 | accettata | Solo sulla card della scelta; messaggi di design per `location_not_chosen` e per il `23505` dell'Annulla |
| DES-22 | accettata | "Un attimo…" e pulsanti disattivati; se il seed fallisce, errore generico con Riprova |
| DES-23 | **respinta** | Il design finale non la contiene e serve un aggregato nuovo nella panoramica del Budget: è un seguito, se serve |
| DES-24 | accettata | Casi nei test dei componenti di T8 e T9 |
