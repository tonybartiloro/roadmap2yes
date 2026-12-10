# FEAT-2026-011 — decision log

## F0 intake — 2026-12-09
- **Request.** Follow-up of FEAT-2026-010, which the developer asked to do here: the repo is public and about 75 older files (tests, e2e, fixtures and a few comments) still carry the couple's real first names. Replace them with fake names and widen the BR15 guard to the whole repository.
- **Size XS:** test data and comments only, no change in behaviour. The developer's explicit request, with what/where/how described in the proposal card, stands as the XS yes. Gates A and B are skipped for that reason.
- **Team:** coordinator and reviewer.
- **Housekeeping:** FEAT-2026-010 closed (`chore(adf): close FEAT-2026-010`): phase done, R-06 done, Outcome filled.

## Change
- **Fake pair Tito/Jolanda** (lowercase tito/jolanda; `jess` id → `jola`). It has the same initials, the same length and the same alphabetical order, so sorting, initials and truncation in tests do not move. The real surnames do not appear outside `.adf/`.
- **`src/lib/no-real-names.test.ts`:** the names scan now covers `src`, `tests`, `e2e`, `scripts`, `supabase`, `docs`, `.github`, `.env.example`, `README.md` and `package.json`.
  - The names still come only from `R2Y_REAL_NAMES` or `R2Y_REAL_NAMES_FILE`, outside the repo.
  - Checked both ways: it passes with the real names and fails with a name that is present.
- **Out of scope:**
  - `.adf/` (the method's history; `project.md` changes need approval).
  - The GitHub username in the ADRs.
  - `src/content/weak-codes.ts`: five deny-list entries combine the names. They are behaviour, so the developer decides.
- **Git history is not rewritten.**

## Review and tests — 2026-12-09
- **code-1 approved**, with REV-1 and REV-2 applied: the guard folds accents, catches compounds and scans the root files. With the real names it flags only `weak-codes.ts`, which the developer decides.
- **unit**: 2399 passed. **integration + acceptance** on the touched files: 124 passed.
- **e2e** on the 26 touched specs: 403 passed. `email-off` 5/5 passed when rerun on a fresh port; the first run hit a stale local server. REV-3 ("Titolo") showed no collision.
- **2026-12-09, decisione dello sviluppatore** ("sì, toglile"): via le 5 voci di `weak-codes.ts` che combinavano i nomi veri. La lista resta sopra 200 voci; con i nomi veri la guardia BR15 ora passa senza eccezioni.

## Outcome — 2026-12-10
- PR tonybartiloro/roadmap2yes#16, squash `b007790`, CI verde (e2e-full). Gate C dato dallo sviluppatore ("Sì, unisci").
- Produzione: deploy Vercel `dpl_2qqmx3bo6mM2CxZh9NYoCLeyLjM9` READY il 2026-12-09; `/` → 307 `/accesso`, `/accesso` 200 con le intestazioni di sicurezza, nessun errore nei log. Nessuna migrazione; staging non applicabile.
- Chiusa dalla F0 di FEAT-2026-012 (R-10).
