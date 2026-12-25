# FEAT-2026-034 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-25
- Request: R-20, chosen by the developer; "Fai qui" (same session).
- Size: M. One new table, one link column, two pages, one sheet; the money model stays as it is.
- Team: coordinator writes the brief; `adf:architect` and `adf:designer` challenge it; then developers, reviewer, QA.
- Found: deposits, balances, due dates and "Segna pagato" already exist in Soldi, in code and in the Guida. A payment without a date, or on an item not agreed, is in no list.
- The way to the first payment is four steps long, so the goal is one sheet.

## F1 — 2026-12-25
- Architect: 4 blocking, 9 should, 7 minor (`reviews/brief-architect.md`). All accepted and in the brief. The main ones: a deleted supplier is really erased (ADR-0002); its name never goes in the item, which the log copies; what happens when the item is already in Soldi; the category belongs to the item.
- Two releases: pages first, reminder emails after. In one PR it would be size L.
- Existing defect found: the Monday email lists payments of cancelled items. Fixed here (AC10).
- Designer: `design.md` draft and mock-ups with invented data. DES-1 and DES-2 are in the brief (D6, AC7), DES-3 is D7, DES-4 (own icon for more categories) goes in the plan. The coordinator corrected the pictures: empty space in the total card, supplier name first in the next payments, a selected category on the phone.
- Gate A: the developer saw the mock-ups and the seven answers and wrote "Confermo".

## F2 — 2026-12-25
- Architect: `plan.md`, two releases; ten tasks for the first, one additive migration.
- QA: 3 blocking, 5 should, 2 minor (`reviews/plan-qa.md`), all accepted. The worst: a save that answered "already saved" and wrote nothing.
- Designer: `design.md` final; the states missing from the plan are now in its tasks.
- Coordinator: with no price, the supplier stays linked to the estimate as "Previsto" (AC5), so the same cost is not offered twice.
- Gate B: the developer read the critical points and wrote "Approvo". It covers building, invented-data tests and the PR, not the merge.

## F3 — 2026-12-25
- Built in ten tasks. Security review: approved, 4 minor, all fixed (`reviews/code-1.md`).
- Code review: 1 blocking (replacing a supplier with a new one was always refused), 5 should, 5 minor; all closed in two rounds (`reviews/code-2.md`). `save_supplier` got `from_supplier_id` for it (plan → Change log).
- Coordinator's visual check on the real pages: alignment fixed at every width (`reviews/qa-1.md`). Pagamenti rows are one line from 1280 px instead of 1024.
- QA: approved.

## F4 — 2026-12-25
- Guida, promemoria, data model, security, release checklist and a dated note in ADR-0002 updated.

## F5 — 2026-12-25
- PR 51 opened with the `e2e-full` label. Merge only with the explicit yes of the developer: it deploys production and starts the migration.
- First CI run: everything green but 4 cases of `budget.actions.test.ts`, whose list of refreshed pages did not have Fornitori and Pagamenti. Product right, test updated. Locally only `suppliers` and `budget.data` had been run: the action tests of a touched area must run too.
- Second CI run: one unit test of the invitation sheet failed by a race in the test itself (a failure told before the video had started). Reproduced 6 times in 1500 under load, none after the fix; the app was right.
- 2026-12-25: the developer said "Ti dico già che puoi metterla online": merge PR 51 once every check is green.

## Release 1 live — 2026-12-25
- PR 51 merged (a22f6560) after the developer's explicit yes ("Ti dico già che puoi metterla online") and every check green; one mobile test (invitation preview) had failed on a slow runner, where the app rightly keeps the still card: that part was run again and passed, and the test now accepts the fallback at the start too.
- Migration `20261227100000` applied by `migrate.yml`; production rows and marks identical before and after; Fornitori, Pagamenti and Soldi opened (look only), no errors.

## Release 2 (AC13) — 2026-12-25
- E1, E2: payments in the daily reminder, same email and switch as the tasks. Default text loses "dal compito"; saved texts untouched. Subject without amounts. The email keeps talking to one person, as the others do.
- E3: words of the switch and Guida. No migration.

## Closed — 2026-12-25
Both releases online: PR 51 (suppliers and payments) and PR 52 (reminder emails). Production READY, no runtime errors after the merge.
