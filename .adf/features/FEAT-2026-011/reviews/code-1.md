# FEAT-2026-011 — code review, round 1

Verdict: approved (no blocking, no should-fix; 3 notes, none required before merge)
Scope reviewed: `git diff 4cdd2ee..ad0e445` outside `.adf/` (76 files: tests, e2e, fixtures, 6 production comments, `.env.example`, the guard). XS change: no brief/AC, so the checks are the four the coordinator listed.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | note | `src/lib/no-real-names.test.ts:75` | The match is `\bname\b` with flags `iu`. It is whole-word only and not accent-insensitive. The manual sweep found and fixed tokens the guard cannot see: `xx-TonyRossi-77`, `zz1tonyrossizz`, `Jessica2027xyz`, `tonyxk29qw7`, and the accented variant in `access-code.test.ts`. The same blind spot is why the five names-combining entries in `weak-codes.ts` do not trip it. | The guard gives less protection than the one-off sweep did. A future `JolandaRossi` or an accented form of a real name would pass it. | Not required. Either state "whole words only, no accents, no compounds" in the header comment, or fold both sides (`normalize("NFD")` and strip `\p{M}`) and drop `\b` for names of 4+ characters once the `weak-codes.ts` decision is taken. | | ❌ |
| REV-2 | note | `src/lib/no-real-names.test.ts:41-53` | Not scanned: root configs (`eslint.config.mjs`, `next.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `vercel.json`, `.gitleaks.toml`), `AGENTS.md`, `package-lock.json` and `tests/lint-fixtures/**/*.fixture`. The current tree has no hits there (checked with grep), so this is only future-proofing. | The log says "whole repository", but the guard covers the listed directories plus three root files. | Add `.fixture` and the root `*.ts/*.mjs/*.toml` files, or word the log and the header as "app, tests, e2e, scripts, supabase, docs, .github". | | ❌ |
| REV-3 | note | `e2e/themes.spec.ts:213`, `e2e/anteprima.spec.ts:194`, `e2e/scelte.spec.ts:147`, `e2e/home.spec.ts:197` | The fake name "Tito" is a case-insensitive substring of the Italian word "Titolo", which is a UI label. Playwright `name:` and `toContainText` are substring and case-insensitive. The old name had no such overlap. | Risk of a strict-mode violation. More probably, an assertion that can pass on "Titolo" and no longer proves the name is shown. I found no concrete collision: the labels are on other widgets, and the radio at `themes.spec.ts:213` is a non-"Titolo" radio. | Wait for the e2e run. Optionally add `exact: true` to `themes.spec.ts:213`, and use a regex with `\bTito\b` on the three `toContainText` calls. | | ❌ |

## Findings by check

1. **Meaning kept: OK.** `Tony→Tito` and `Jessica→Jolanda` are case-preserving. Every fixture and its expectation moved together: `news.test.ts` (ids `jess→jola`, strings "Jolanda ha …"), `access-code.test.ts` and the email/limiter/bootstrap tests. Spot-checked:
   - The "name in the code" cases still hit `personal`, because `fold` strips accents: "Jólanda" and "nome-Jolanda-9" fold to the same string, so the accent test is preserved.
   - `tito-rossi-4821`: the new tokens are not in `WEAK_CODES_SET` (grep: no `tito`, `jolanda` or `jola` there), so `personal` is not turned into `weak_code`.
   - `Jolanda2027xyz` and `titoxk29qw7` still contain the first name.
   - The `jolanda.page` and `jolanda.new` identifiers are consistent.
   - Italian grammar is unchanged: both new names end in the same vowel and the same gender as the old ones. "Di Jolanda", "scelto da Tito" and "Nota di Tito" are fine.
   - Initials (T, J), length (4 and 7) and the relative order of the pair are preserved. The order against third names (for example "Tito" vs "Tommaso") can differ from before; the passing tests show no fixture depends on it.
   - A final grep outside `.adf/` and `.claude/worktrees/` finds only the declared leftovers (the GitHub username in four ADR header rows and the `weak-codes.ts` entries). `.claude/worktrees/*` is untracked and holds old copies; it is outside the repo and the guard.
2. **Production sources: OK, comments only.** Verified line by line in `GuestRow.tsx` (a JSDoc line and a `//` line), `display-name.ts`, `timeline/view.ts`, `timeline/copy.ts`, `versioned-update.ts` and `news/types.ts`. Each diff is one example inside a comment. No runtime or user-visible string changed. The one non-test, non-comment file is `.env.example` (`tony@` becomes `tito@`). Nothing reads it as a fixture: no reference to the old value is left in `ci.yml`, `vitest.config.ts` or `playwright.config.ts`.
3. **Widened guard: correct.**
   - Skip list `node_modules`, `.next`, `test-results`, `playwright-report` and `coverage` is sensible. `.adf/` is excluded by omission, since it is not in the root list. Extensions cover the repo's text types.
   - The walk runs at import time even when the scan is skipped: about 900 `statSync` calls plus a recursive `readdirSync`, a few tens of ms. The names scan builds the regex per file and name: cheap.
   - The `it.runIf(names.length > 0)` gate is unchanged, so with no env the scan stays skipped and the structural checks run. Without the names there is no false-positive path.
   - `repoFiles.length > 500` guards against a vacuous run. The tree has about 900 matching files, so the margin is wide.
   - Untracked local files under the scanned dirs (for example scratch in `e2e/` or `supabase/.temp`) would be scanned too. This can only cause a local false positive, and only with the env set. `statSync` follows symlinks, so a cycle would recurse. Neither is a real problem here.
   - The ad hoc `\bname\b` weakness is REV-1.
4. **Hygiene.** This file contains neither real name. The commit message and the log use only the fake pair.

## AC coverage
No AC (XS). Intake goals: fake names in tests, e2e, fixtures and comments ✅; guard widened ✅ (REV-1 and REV-2 are limits, not defects); no behaviour change ✅.

## Questions for the developer
- Is the substring overlap "Tito"/"Titolo" in REV-3 acceptable if the e2e run is green? If it fails or becomes flaky there, `Tito` should be replaced by another four-letter name starting with T (for example "Teo"; the length would change).
- Is the compound and accent blind spot (REV-1) intended? If so, say it in the header comment.

## Risposte del coordinatore
- **REV-1, accettato.** La guardia ora:
  - ignora accenti e maiuscole;
  - cerca ogni nome all'inizio di una parola, quindi trova anche i composti (`NomeCognome`, `nome2027`, `zz1nome`);
  - prima di cercare toglie il nome utente del proprietario su GitHub (da `GITHUB_REPOSITORY_OWNER` o dal remote `origin`).

  Prove: con i nomi veri segnala solo `src/content/weak-codes.ts`, su cui decide lo sviluppatore. Con una variante accentata del nome finto segnala `access-code.test.ts`.
- **REV-2, accettato.** Ora si leggono anche i file della radice (config, README, AGENTS.md, `.env.example`, `.gitleaks.toml`) e i `.fixture`. Resta fuori `package-lock.json`.
- **REV-3:** lo decide la corsa e2e sui 26 spec toccati.
