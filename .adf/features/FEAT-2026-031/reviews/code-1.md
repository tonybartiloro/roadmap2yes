# FEAT-2026-031: code review, round 1 (part 1: Soldi and the money count)

Verdict: changes requested
Scope reviewed: 3c3efec, 49e323b, 318bb76, 40b2424, 2b2196f, ee059c7, 45ed664, a9702fd, df1f839, f84af8b (`5338b47..HEAD` on budget, home, components, integration tests). Guests not reviewed (part 2). Unit tests of `domain/budget`, `features/budget`, `features/home`, `components`: 348 green; `tsc` clean. No browser.

`B/` = `src/features/budget/`, `R/` = `src/app/(app)/budget/(soldi)/`.

| ID | Severity | Evidence | Finding / failure scenario | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|
| REV-1 | blocking | `B/CategoriesCard.tsx:84`, `B/UpcomingCard.tsx:103` | `scroll={false}` also below 1024. Phone, `/budget` scrolled to the categories or payments, tap one: the overview is replaced by the category page but the scroll stays (Next `link.md`: no scroll handling), so it opens halfway down, title and "Indietro" out of view. Playwright scrolls by itself, so no test sees it. | `scroll={!useWide()}`. Browser test at 390: after the tap the `h1` is in the viewport. | | |
| REV-2 | should | `B/TotalCard.tsx:147-151`, `B/BudgetOverview.tsx:194` | The sentence says "Avete concordato" with `paid + toPay`. Agreed 10.000, paid 12.000, estimate 10.000: "Avete concordato € 12.000, più dei Costi stimati" while "Concordato" in the same card says € 10.000; over budget, "Il concordato supera". The figure is right (plan, deviation 1), the words are not. | When `paid + toPay > totals.agreed` say "Tra pagato e da pagare sono € X" (and the same subject in the notice). Test with an overpaid item. | | |
| REV-3 | should | `B/CategoryDetail.tsx:405`, `:61`; `B/BudgetOverview.tsx:47` | Read-only hides "Aggiorna il previsto" only with CSS (`[&_button]:hidden`): the button and its write dialog stay mounted, and no test can check it in jsdom. `canWrite` defaults to `true`, so a new caller that forgets it shows the commands. | Pass `canWrite` to the two hints and do not render the button; make `canWrite` required. Test on `/budget/[id]` read-only with a stale linked item. | | |
| REV-4 | should | `R/layout.tsx:19`, `B/server.ts:10` | Nothing tests that who may not write does not seed the default categories, nor `canWriteBudget` returning false (no wedding, RPC error). A later `seedMissing: true` would give read-only users the error page, as before, with all tests green. | Unit test of `canWriteBudget`; test of the layout (or e2e read-only) that asserts `seedMissing` follows it. | | |
| REV-5 | should | `B/CategoryDetail.tsx:461-468` | Visual: in the payment rows the trash icon ends about 14 px before the right edge of the amounts (44 px button, 16 px icon). | `-mr-3.5` on the buttons' container, on phone and computer. | | |
| REV-6 | should | `B/UpcomingCard.tsx:52,80-81,160` | Visual: at 1024 the card is as tall as the total and `lg:flex-1` + `justify-center` spread the rows with uneven gaps. | Drop `lg:flex-1` and `justify-center`: rows start at the top; the footer line may take `mt-auto`. | | |
| REV-7 | nit | `B/CategoryDetail.tsx:147,176` | Computer: after deleting a category (mostly from `/budget`) the column changes and the focus is lost on `body`. | Focus the "Categorie" heading (or the newly chosen row). | | |
| REV-8 | nit | `B/MoneyShell.tsx:87-95`, `B/CategorySlot.tsx:23` | Crossing 1024 with a sheet open (tablet rotation) unmounts it and loses what was typed: the column's sheets on `/budget`, the total/category sheets on `/budget/[id]`. | Keep what is mounted while a sheet is open, or accept and record it. | | |
| REV-9 | nit | `R/[id]/page.tsx` | Phone: with no `loading.tsx` in `[id]` and the layout already shown, a tap on a row gives no sign until the server answers (before: skeleton). | `useLinkStatus` on the row, below 1024. | | |
| REV-10 | nit | `B/TotalCard.tsx:180-187` | "Non assegnato € 0" is written; design §5 says only if > 0. | Render only when > 0, or record the deviation. | | |
| REV-11 | nit | `B/UpcomingCard.tsx:71` | "voce · categoria" is truncated; `title` does not exist on touch, so a long item name is lost on a phone (before it wrapped). | Wrap instead of `truncate`. | | |
| REV-12 | nit | `src/domain/budget/bars.ts`; `B/CategoryDetail.tsx:331-337`; `:348` | `barModel` is now used only by its test. With Assegnato 0 the phone line starts with " · oltre di". In the column "Voci" is an `h2` beside the category's `h2`. | Delete `barModel`; join only the filled parts; `h3` when `wide`. | | |

## Checked, no finding
Integer cents, `max(estimate, paid + remaining)`, no negative figure, 95/100/over limits, legend adding up, partial/no location/unreadable costs; Home and Soldi share `moneyOutlook` and with nothing committed Home's numbers are the old ones; refresh on address change cannot loop (layout caveat in Next `layout.md`); actions unchanged (RLS still decides); `error.tsx`, `loading.tsx` and `not-found` still cover the moved routes; `/budget/costi` untouched; every command of the old two screens is still there.

## AC coverage
AC7 ✅ (`outlook.test`, `boxes.test`, `home.data`) · AC8 ✅ (`soldi.test`, `outlook.test`) · AC9 ❌ on phone (REV-1) · AC2, AC3, AC10, AC11 need the browser (T5) · read-only (AC13) partial (REV-3, REV-4).

## Questions for the developer
- The category column is not sticky (the plan's `SideColumn` is not used here): with a long list, can a low row leave a short category above the fold? To check in the browser.
