# FEAT-2026-036 — QA, round 1

Verdict: pass, with one minor layout finding
Scope: T6 on the production build of `871b7b4b`, local database, invented data.

## Runs
| What | Result |
|---|---|
| `percorso.auto.spec.ts`, phone and computer (new) | 10/10 (8 in one run; the read-only test, added after, run alone on both) |
| `save-the-date.spec.ts`, phone and computer | 30/30 |
| `a11y.spec.ts`: app screens, task sheet, under the header, 320 px / 200 %, keyboard, motion, field names | 15 passed, 1 skipped (keyboard is computer only) |
| lint, typecheck, prettier | pass (no new lint warning) |

Not run here: unit, integration, pgTAP, the rest of the e2e suite (home, percorso, scelte, partner, layout, home.time: green on the previous commit, as told by the coordinator); themes other than the default; WebKit; staging.

## AC coverage
| AC | | Proof in `percorso.auto.spec.ts` |
|---|---|---|
| AC1 | ✅ | "choose date and location…" (one piece missing stays open); "'Annulla' is not a reopening…" |
| AC2 | ✅ | row, detail, link, no "Fatto il": "choose date and location…", "12 closed tasks…" |
| AC3 | ✅ | "Riapri", checkbox, reload, partner; "Annulla" is not a reopening |
| AC4 | ✅ | a "Previsto" item opens it, its removal closes it |
| AC5 | ✅ | notice until read, back only for a new task, per device; database side by pgTAP |
| AC6 | ✅ | Home count and row; date page and Percorso groups by integration |
| AC7 | ✅ | integration only (`cron.job.test.ts`) |
| AC8 | ✅ | "who may only read…" (role lent to `planner` with `support/reader.ts`); other wedding by pgTAP |
| AC9 | ✅ | 320, 360, 390, 1024, 1280, 1680 px, light and dark: no sideways scroll, one vertical for checkbox, title, reason and initials, notice and Home row as wide as the cards, axe clean; without the function by integration |

## Findings
| ID | Severity | Finding | Reproduction | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|
| QA-1 | minor | The reason in **Fatti** can leave one word alone on its second line: "rito" (320), "nozze" and "lista" (1024, 1280). Design, "Riga in Fatti", means not to have a lone word | All 12 facts true, "Vedi quali", widths 320 / 1024 / 1280 | `text-pretty` on `task-auto-reason` (`TaskRow.tsx`); check again by eye | | |
| QA-2 | info (not from this feature) | A read-only member who taps the box is refused by the database, but sees the conflict dialog ("Tito ha modificato questo elemento…"), not a refusal. No real role is read-only today | "who may only read…" | Later, in `versionedUpdate` | | |
| QA-3 | info (not from this feature) | The initials of "Entrambi" are "TJ" or "JT" from one load to another: `wedding_partners` is read with no order (`timeline/queries.ts`) | Reload Percorso across weddings | Order by `slot` | | |

No flaky test seen. No defect in closing, reopening, notices or permissions.
