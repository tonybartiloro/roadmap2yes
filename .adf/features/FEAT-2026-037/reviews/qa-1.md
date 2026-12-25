# FEAT-2026-037 — qa review, round 1

Verdict: approved
Scope reviewed: T7, produzione locale di `19e3f212` (build non vecchia).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| QA-1 | should | `e2e/inviti.couple.mobile.spec.ts:138` | Il test esistente falliva: contava 6 blocchi in Inviti, con il riquadro del programma sono 7. | La suite in CI sarebbe rossa. | Corretto nel test (7 blocchi e titolo del nuovo); il riquadro è aggiunto anche all'allineamento in `nuova-grafica.spec.ts`. | corretto da QA | ✅ |
| QA-2 | note | `src/content/milestones/it.ts:417` | Il consiglio del passo dice "Condividilo con fornitori e testimoni", ma la pagina lo mostra solo agli invitati. | La coppia può credere che arrivi anche ai fornitori. | Cambiare la frase, o lasciarla se si intende a voce. | | ❌ |
| QA-3 | note | `e2e/percorso.spec.ts:266` (computer) | Test instabile, già segnato `[QA-4 OPEN]` nel file: fallito 1 volta su 4 (`openTask`, riga non ancora pronta), poi passato 3 volte di fila. | Un test instabile è un difetto e può fermare la CI. | Cercare la causa in un giro a parte; non viene dal programma per quanto visto. | | ❌ |

## AC coverage

E2E di questo giro (M = `programma.mobile`, D = `programma.desktop`):

- AC1 ✅ M "from Inviti", M "from the step of the Percorso" (aggiunta); modifica, eliminazione e "Annulla" nei test di componente e integrazione (non rieseguiti)
- AC2 ✅ M, D, pgTAP e unit del piano (non rieseguiti) · AC3 ✅ M, D
- AC4 ✅ D (stesso disegno dell'anteprima e dell'invitato, 1 e 40 momenti) · AC5, AC6, AC7 ✅ M
- AC8 ✅ `degraded.spec` "without the programme's tables"
- AC9 ✅ D (misure entro 1 px, 1024/1440/1680, chiaro e scuro), M (320 px, senza JavaScript), `a11y.spec` "programme of the day" (chiaro e scuro)

Guardate a occhio a 320, 390, 1024, 1280, 1680 px, chiaro e scuro, scheletro compreso: nessun difetto di allineamento.

## Esecuzioni

- Nuovi: telefono 3/3, computer 2/2, a11y 2/2, schema vecchio 1/1 (l'intero `degraded` 28/28 prima della correzione di un selettore del nuovo caso).
- Esistenti, telefono: 100/101 (QA-1), poi il test corretto passa. Computer: 52/53 (QA-3), poi 3/3 sul fallito. `nuova-grafica` "Inviti" 1/1.
- Non eseguiti: `inviti.old-schema` (3 file, chiedono un reset del database, vietato sul database condiviso; restano alla CI); vitest e pgTAP (fuori da T7).
- Nessuna instabilità nei test nuovi. Gli errori iniziali erano nei miei test (animazione dell'invito, elementi duplicati durante lo streaming).
